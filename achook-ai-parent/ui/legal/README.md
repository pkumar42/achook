# Legal AI Chat UI

React + TypeScript + Vite client for legal-matter question answering and PDF/TXT upload to Azure AI Search.

## Local development

Requires Node.js 20+ and npm:

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

The local `.env.local` points the UI at `http://127.0.0.1:8000` and enables the mock-mode badge. Mock behavior is controlled by `USE_MOCK_SERVICES=true` in the orchestrator's `.env`; it uses in-memory text matching and indexing, not Azure or an LLM. Uploaded test documents disappear when the API restarts. Set `VITE_API_URL` if the API runs elsewhere. Build with `npm run build`.

## Azure Static Web Apps

Deploy this folder as the app location and `dist` as the output location. Configure `VITE_API_URL` as a build-time environment variable and allow the deployed UI origin in the orchestrator's `CORS_ORIGINS`.

The UI has chat with matter-scoped search, source filenames, document upload, and background indexing status. Scanned-PDF OCR is not configured.

**Prototype security:** sign-in is deferred. Matter IDs are user-entered labels, not access control; do not use this UI with confidential or production legal data until Entra ID authentication and matter-level authorization are added.

See [`PROJECT_PLAN.md`](PROJECT_PLAN.md) and [`../../backend/orchestrator/readme.md`](../../backend/orchestrator/readme.md).
