import logging
import re
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from langchain_core.messages import HumanMessage
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from app.azure_search import ensure_index
from app.config import get_settings
from app.documents import validate_filename
from app.graph import build_graph
from app.mcp import load_mcp_tools
from app.mock_services import MockServices
from app.storage import enqueue_indexing, get_job_status, save_job_status, save_upload

logger = logging.getLogger(__name__)
settings = get_settings()


@asynccontextmanager
async def lifespan(application: FastAPI):
    if settings.use_mock_services:
        application.state.mock_services = MockServices()
        logger.warning("Mock services enabled; documents and indexing state are in memory only.")
        yield
        return
    await ensure_index()
    tools = await load_mcp_tools()
    if not settings.langgraph_postgres_uri:
        if not settings.disable_graph_checkpoints:
            raise RuntimeError(
                "LANGGRAPH_POSTGRES_URI is required. Set DISABLE_GRAPH_CHECKPOINTS=true only for local prototypes."
            )
        logger.warning("LANGGRAPH_POSTGRES_URI is empty; conversation checkpoints are disabled.")
        application.state.chat_graph = build_graph(tools=tools)
        yield
        return
    async with AsyncPostgresSaver.from_conn_string(settings.langgraph_postgres_uri) as checkpointer:
        await checkpointer.setup()
        application.state.chat_graph = build_graph(checkpointer=checkpointer, tools=tools)
        yield


app = FastAPI(title="Legal AI Orchestrator", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


class ChatRequest(BaseModel):
    matter_id: str = Field(min_length=1, max_length=80, pattern=r"^[A-Za-z0-9._-]+$")
    message: str = Field(min_length=1, max_length=8000)
    thread_id: str = Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9._:-]+$")


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/chat")
async def chat(request: ChatRequest) -> dict:
    if not request.message.strip():
        raise HTTPException(status_code=422, detail="A non-empty message is required.")
    if settings.use_mock_services:
        return app.state.mock_services.answer(request.matter_id, request.message.strip())
    try:
        result = await app.state.chat_graph.ainvoke(
            {
                "matter_id": request.matter_id,
                "question": request.message.strip(),
                "messages": [HumanMessage(content=request.message.strip())],
            },
            config={
                "configurable": {
                    "thread_id": f"{request.matter_id}:{request.thread_id}",
                }
            },
        )
        return {"answer": result["answer"], "sources": result.get("sources", [])}
    except Exception as error:
        logger.exception("Chat request failed")
        raise HTTPException(status_code=502, detail="The assistant could not complete this request.") from error


@app.post("/api/documents", status_code=202)
async def upload_document(
    matter_id: str = Form(..., min_length=1, max_length=80, pattern=r"^[A-Za-z0-9._-]+$"),
    file: UploadFile = File(...),
) -> dict[str, str]:
    try:
        filename = validate_filename(file.filename or "")
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    content = await file.read(settings.max_upload_bytes + 1)
    if not content:
        raise HTTPException(status_code=400, detail="The uploaded document is empty.")
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"Documents must be no larger than {settings.max_upload_bytes // (1024 * 1024)} MB.",
        )

    job_id = str(uuid.uuid4())
    if settings.use_mock_services:
        try:
            result = app.state.mock_services.index_document(
                matter_id, job_id, filename, content
            )
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error
        return {"job_id": job_id, **result}

    blob_name = f"matters/{matter_id}/{job_id}-{filename}"
    job = {
        "job_id": job_id,
        "matter_id": matter_id,
        "blob_name": blob_name,
        "file_name": filename,
    }
    try:
        await run_in_threadpool(save_upload, blob_name, filename, content)
        await run_in_threadpool(save_job_status, job_id, "queued", "Waiting for indexing.")
        await run_in_threadpool(enqueue_indexing, job)
    except Exception as error:
        logger.exception("Document upload could not be queued")
        try:
            await run_in_threadpool(save_job_status, job_id, "failed", "The document could not be queued for indexing.")
        except Exception:
            logger.exception("Could not save failed upload status")
        raise HTTPException(status_code=503, detail="The document could not be stored for indexing.") from error
    return {"job_id": job_id, "status": "queued", "message": "Document accepted for indexing."}


@app.get("/api/documents/{job_id}")
async def document_status(job_id: str) -> dict:
    if not re.fullmatch(r"[a-f0-9-]{36}", job_id):
        raise HTTPException(status_code=404, detail="Indexing job not found.")
    if settings.use_mock_services:
        status = app.state.mock_services.get_job_status(job_id)
        if status is None:
            raise HTTPException(status_code=404, detail="Indexing job not found.")
        return status
    try:
        status = await run_in_threadpool(get_job_status, job_id)
    except Exception as error:
        logger.exception("Could not read document indexing status")
        raise HTTPException(status_code=503, detail="Indexing status is temporarily unavailable.") from error
    if status is None:
        raise HTTPException(status_code=404, detail="Indexing job not found.")
    return status
