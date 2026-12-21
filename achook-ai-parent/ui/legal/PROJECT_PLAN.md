# Legal AI Chat and Orchestrator

## Target layout

- `achook-ai-parent/ui/legal/` — user-facing legal AI chat and document upload/search UI.
- `achook-ai-parent/ui/legal/chatbot/orchestrator/` — Python service that runs LangGraph workflows, calls LLMs, and brokers approved MCP tools.

The workspace currently has no repository checkout. These paths mirror the requested locations in `pkumar42/achook`; changes here will need to be copied into or made from a local checkout before they can be pushed.

## Product scope

The UI provides two workflows:

1. **Ask a question:** chat with an LLM; optionally ground answers in documents indexed for the user's matter, with source citations.
2. **Add documents:** upload PDF or plain-text files, index their content in Azure AI Search, and show indexing status and errors.

The orchestrator owns chat and ingestion coordination. It exposes APIs to the UI, invokes LangGraph workflows, uses LangChain model/retriever integrations, and makes calls only to explicitly configured MCP tools. Authentication is intentionally deferred in this prototype.

## Proposed Azure architecture

```text
Browser
  -> UI hosting (Azure Static Web Apps or Azure App Service)
  -> API/orchestrator (Azure Container Apps)
       -> Azure OpenAI (chat and embeddings)
       -> Azure AI Search (vector + hybrid search index)
       -> Azure Blob Storage (original uploaded files)
       -> approved MCP servers

Azure Entra ID -> UI/API authentication
Azure Key Vault -> secrets
Application Insights + Azure Monitor -> telemetry
```

For uploads, the API validates file type and size, stores the original in Blob Storage, and enqueues an indexing job. A separate worker extracts text, chunks it, generates embeddings, and writes chunk metadata and vectors to Azure AI Search.

## Stack choices by layer

| Layer | Option A (recommended) | Option B | Notes |
|---|---|---|---|
| UI | React + TypeScript + Vite | Next.js + TypeScript | Vite fits a client-side chat UI; Next.js is useful if server rendering or server routes are needed. |
| UI hosting | Azure Static Web Apps | Azure App Service | Static Web Apps is a low-ops fit for a SPA; App Service can host a combined web application. |
| API/orchestrator | Python + FastAPI + LangGraph + LangChain | TypeScript + Node.js + LangGraph.js/LangChain.js | Python is the recommended LangGraph/LangChain harness. |
| Model endpoint | Azure OpenAI | Azure AI Foundry model endpoint | Use managed identity where supported; keep deployment/model names configurable. |
| Vector index | Azure AI Search (vector + hybrid) | Azure Database for PostgreSQL with `pgvector` | Azure AI Search best matches the requested managed vector-index/search service and supports hybrid retrieval. |
| Source-file storage | Azure Blob Storage | Store files only in the application database | Blob Storage is preferred for PDFs and lifecycle policies. |
| PDF/text extraction | PyMuPDF + plain-text parser | Azure AI Document Intelligence | Document Intelligence is helpful for scanned PDFs/layout; add it if OCR is required. |
| Background indexing | Azure Storage Queue + Container Apps worker | Synchronous API indexing | Queue-backed processing is more reliable for larger files and retries. |
| Identity | Microsoft Entra ID | Application-managed accounts | Entra ID is the recommended production choice for an Azure-hosted business app. |
| LangGraph state/checkpoints | Azure Database for PostgreSQL | Azure Cosmos DB | Choose durable checkpointing only if conversations must resume across service restarts; otherwise begin with in-memory state for local development. |

### Recommended baseline

**Selected:** React + TypeScript + Vite, Azure Static Web Apps, Python/FastAPI with LangGraph, LangChain, and an initially empty MCP tool allowlist, Azure OpenAI, Azure AI Search, Blob Storage, PyMuPDF for digitally generated PDFs, queue-backed indexing, and Azure Database for PostgreSQL checkpoints. Uploads are limited to 5 MiB; scanned-PDF OCR is not required for this prototype. Documents are grouped by matter ID. Authentication is deferred, so matter IDs are a search filter—not an authorization boundary.

## Delivery plan

1. **Provision Azure resources**
   - Define chat, upload, indexing-status, and search response schemas.
   - Define the Azure AI Search index fields, document/chunk identifiers, ACL metadata, and deletion behavior.
   - Provision development resources with infrastructure as code and managed identity.
2. **Harden and verify the orchestrator**
   - Verify FastAPI routes, LangGraph conversation history, and PostgreSQL checkpoint behavior.
   - Validate Azure OpenAI, Azure AI Search hybrid retrieval, citations, input validation, and failure handling.
   - Add MCP server-specific timeouts and operational controls before enabling any tool.
3. **Harden and verify document ingestion**
   - Exercise PDF/TXT uploads, Blob persistence, extraction/chunking, embeddings, and indexing.
   - Verify job status, retries, permanent failures, duplicate uploads, deletion, and partial failures.
4. **Polish and verify the UI**
   - Validate chat, source filenames, document upload, and indexing status on desktop and mobile layouts.
   - Review loading, empty, error, and retry states for accessibility.
5. **Secure and deploy**
   - Add Entra ID authentication/authorization, managed identity, Key Vault references, network restrictions as appropriate, and telemetry.
   - Deploy UI and API/worker to the selected Azure services; configure CI/CD and environment-specific settings.
6. **Verify**
   - Test chat with and without indexed sources, upload/index/search for PDF and TXT, authorization boundaries, failure/retry behavior, and a production build.

## Initial acceptance criteria

- Users can ask a question and receive a useful response; grounded answers include source references.
- Users can upload supported PDF and TXT files and see indexing progress, success, or actionable failure.
- Indexed content can be retrieved through vector/hybrid search and filtered by matter; production acceptance additionally requires server-validated user/matter authorization.
- LLM and MCP calls are server-side; secrets are never exposed to the browser.
- UI, API, and indexing worker deploy to Azure with health/diagnostic telemetry and configuration separated by environment.

## Remaining work and constraints

- The selected-stack scaffold is in place; Azure resources, infrastructure-as-code, CI/CD, and live Azure validation have not been provisioned.
- The MCP adapter is present but no server or tool is active until an explicit allowlist and server configuration are provided.
- Add Entra ID and server-side matter authorization before storing or processing confidential/legal data.
- Configure model deployment names, endpoint, credentials, Azure Search vector dimensions, storage, and PostgreSQL before running the services.
