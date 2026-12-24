# Legal AI Orchestrator

Python/FastAPI service for the legal chat UI, with LangGraph chat and MCP workflows, Azure OpenAI, Azure AI Search, Blob Storage, Queue Storage, and PostgreSQL conversation checkpoints.

## Important prototype limitation

Authentication is intentionally deferred. `matter_id` filters search results and separates checkpoint threads, but it is supplied by the browser and is **not authorization**. Do not deploy this version with confidential or production legal documents until Microsoft Entra ID authentication and server-side matter access checks are implemented. The indexing job status endpoint also has no user authorization.

## Local development

Requires Python 3.11+. From this directory:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e ".[dev]"
Copy-Item .env.example .env
```

The workspace includes a local `.env` with `USE_MOCK_SERVICES=true`; it uses reserved `.invalid` endpoints and does not call Azure. Mock chat uses lexical matching and clearly labels its output; uploads are indexed in memory and are lost when the API restarts. No worker, Azure credentials, or PostgreSQL service is needed in this mode.

Run the API and worker in separate terminals:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

From `achook-ai-parent/ui/legal`, run `npm run dev`. The checked-in `.env.local` points the UI at the local API and displays the mock-mode badge.

To switch to Azure, set `USE_MOCK_SERVICES=false`, configure real Azure OpenAI/Search/Storage endpoints and credentials, set `LANGGRAPH_POSTGRES_URI`, and disable `DISABLE_GRAPH_CHECKPOINTS`. Use `az login` for local managed identity development or supply keys locally. Then run the API and `python -m app.worker` in separate terminals.

## API

- `GET /api/health` — process liveness.
- `POST /api/chat` — JSON `{ "matter_id": "...", "thread_id": "...", "message": "..." }`; returns an answer and source filenames.
- `POST /api/documents` — multipart fields `matter_id` and `file`; accepts PDF/TXT up to 5 MiB and returns a queue job ID.
- `GET /api/documents/{job_id}` — reads indexing status.

The worker extracts text from PDFs with PyMuPDF and from UTF-8 TXT files, chunks it, generates Azure OpenAI embeddings, and writes chunk vectors to an Azure AI Search index. Scanned-PDF OCR is not enabled. The API and worker ensure the index exists at startup; the Search identity therefore needs permission to create an index as well as upload/query documents.

## MCP tools

No MCP tools are enabled by default. To enable tools, put the server definitions in `MCP_SERVERS_JSON` and explicitly list tool names in `MCP_TOOL_ALLOWLIST` (comma-separated). For example:

```text
MCP_SERVERS_JSON={"internal-tools":{"transport":"streamable_http","url":"https://mcp.example.net/mcp"}}
MCP_TOOL_ALLOWLIST=lookup_matter
```

Keep tokens/headers out of committed configuration; inject credentials using Container Apps secrets backed by Key Vault. Only connect to trusted MCP servers and grant the smallest tool allowlist needed. Tool outputs are treated as untrusted model context.

## Azure deployment

- Host this service as an Azure Container App. The same image runs the API by default; configure a second Container App from the image with command `python -m app.worker` for queue processing.
- Configure Blob Storage and Queue Storage account URLs, Azure AI Search, Azure OpenAI deployments, PostgreSQL URI, and allowed CORS origins through Container Apps secrets/environment variables.
- Assign managed identities Azure AI Search data/index permissions and Storage Blob/Queue data permissions. Keep the Azure OpenAI API key in Key Vault/Container Apps secrets.
- Host the Vite UI in Azure Static Web Apps and set `VITE_API_URL` to the deployed API URL. Configure API CORS to that exact origin.
- Add Entra ID auth and matter-level authorization before any production/legal-data deployment.

See [`../../ui/legal/PROJECT_PLAN.md`](../../ui/legal/PROJECT_PLAN.md) for the architecture and delivery plan.
