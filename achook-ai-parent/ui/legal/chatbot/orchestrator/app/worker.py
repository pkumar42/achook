import json
import logging
import time
import asyncio

from langchain_openai import AzureOpenAIEmbeddings
from azure.core.exceptions import ResourceExistsError

from app.azure_search import ensure_index, index_chunks
from app.config import get_settings
from app.documents import extract_text, split_text
from app.storage import download_upload, queue_client, save_job_status

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)
MAX_ATTEMPTS = 5


def process_job(job: dict[str, str]) -> None:
    settings = get_settings()
    job_id = job["job_id"]
    matter_id = job["matter_id"]
    file_name = job["file_name"]
    save_job_status(job_id, "processing", "Extracting and indexing document text.")
    content = download_upload(job["blob_name"])
    text = extract_text(file_name, content)
    chunks = split_text(text)
    embeddings = AzureOpenAIEmbeddings(
        azure_deployment=settings.azure_openai_embedding_deployment,
        azure_endpoint=settings.azure_openai_endpoint,
        api_key=settings.azure_openai_api_key,
        api_version=settings.azure_openai_api_version,
    )
    vectors = embeddings.embed_documents(chunks)
    asyncio.run(index_chunks(matter_id, job_id, file_name, chunks, vectors))
    save_job_status(job_id, "completed", f"Indexed {len(chunks)} text chunk(s).")


def run_worker() -> None:
    queue = queue_client()
    try:
        queue.create_queue()
    except ResourceExistsError:
        pass

    asyncio.run(ensure_index())
    logger.info("Document indexing worker started.")
    while True:
        received = list(queue.receive_messages(messages_per_page=1, visibility_timeout=300))
        if not received:
            time.sleep(2)
            continue
        message = received[0]
        try:
            job = json.loads(message.content)
            process_job(job)
            queue.delete_message(message.id, message.pop_receipt)
        except Exception:
            logger.exception("Document indexing attempt failed")
            dequeue_count = getattr(message, "dequeue_count", 1)
            try:
                job = json.loads(message.content)
                if dequeue_count >= MAX_ATTEMPTS:
                    save_job_status(job["job_id"], "failed", "Indexing failed after multiple attempts.")
                    queue.delete_message(message.id, message.pop_receipt)
                else:
                    queue.update_message(message, visibility_timeout=60)
            except Exception:
                logger.exception("Could not update failed indexing job state")


if __name__ == "__main__":
    run_worker()
