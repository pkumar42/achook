import { FormEvent, useRef, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";
const MOCK_MODE = import.meta.env.VITE_MOCK_SERVICES === "true";

function getThreadId(matterId: string): string {
  const key = `legal-ai-thread:${matterId}`;
  let threadId = sessionStorage.getItem(key);
  if (!threadId) {
    threadId = crypto.randomUUID();
    sessionStorage.setItem(key, threadId);
  }
  return threadId;
}

type Message = {
  role: "user" | "assistant";
  content: string;
  sources?: { file_name: string }[];
};

type UploadResult = {
  job_id: string;
  status: string;
  message: string;
};

export default function App() {
  const [matterId, setMatterId] = useState("");
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [upload, setUpload] = useState<File | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadNotice, setUploadNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  async function askQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim();
    const matter = matterId.trim();
    if (!text || !matter || busy) return;

    setError("");
    setQuestion("");
    setMessages((current) => [...current, { role: "user", content: text }]);
    setBusy(true);
    try {
      const response = await fetch(`${API_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matter_id: matter, message: text, thread_id: getThreadId(matter) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? "The assistant could not answer.");
      setMessages((current) => [
        ...current,
        { role: "assistant", content: data.answer, sources: data.sources ?? [] },
      ]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The assistant could not answer.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!upload || !matterId.trim() || uploadBusy) return;

    setError("");
    setUploadNotice("Uploading document…");
    setUploadBusy(true);
    const body = new FormData();
    body.append("matter_id", matterId.trim());
    body.append("file", upload);
    try {
      const response = await fetch(`${API_URL}/api/documents`, { method: "POST", body });
      const data: UploadResult & { detail?: string } = await response.json();
      if (!response.ok) throw new Error(data.detail ?? "The document could not be uploaded.");
      setUploadNotice(`${data.message} (job ${data.job_id})`);
      setUpload(null);
      if (fileInput.current) fileInput.current.value = "";
      void pollJob(data.job_id);
    } catch (reason) {
      setUploadNotice("");
      setError(reason instanceof Error ? reason.message : "The document could not be uploaded.");
    } finally {
      setUploadBusy(false);
    }
  }

  async function pollJob(jobId: string) {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 2000));
      try {
        const response = await fetch(`${API_URL}/api/documents/${jobId}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail ?? "Could not read indexing status.");
        if (data.status === "completed" || data.status === "failed") {
          setUploadNotice(`Indexing ${data.status}: ${data.message}`);
          return;
        }
        setUploadNotice(`Indexing document: ${data.status}…`);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not read indexing status.");
        return;
      }
    }
    setUploadNotice("Indexing is still in progress. You can continue using chat.");
  }

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand-mark" aria-hidden="true">L</div>
        <div>
          <p className="eyebrow">LEGAL WORKSPACE</p>
          <h1>AI Assistant</h1>
        </div>
        <span className="prototype-badge">
          {MOCK_MODE ? "MOCK MODE · no sign-in" : "Prototype · no sign-in"}
        </span>
      </header>

      <section className="context-card">
        <label htmlFor="matter">Matter ID</label>
        <input
          id="matter"
          value={matterId}
          onChange={(event) => {
            setMessages([]);
            setUploadNotice("");
            setMatterId(event.target.value);
          }}
          placeholder="e.g. matter-2026-001"
          autoComplete="off"
        />
        <p>Documents and search are grouped by this matter. Sign-in and authorization are not enabled in this prototype.</p>
      </section>

      {error && <div className="error-banner" role="alert">{error}</div>}

      <div className="workspace">
        <section className="chat-panel panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">ASK A QUESTION</p>
              <h2>Chat with your matter</h2>
            </div>
            <span className="status-dot">Ready</span>
          </div>
          <div className="conversation" aria-live="polite">
            {messages.length === 0 ? (
              <div className="empty-state">
                <div className="sparkle" aria-hidden="true">✦</div>
                <h3>What would you like to know?</h3>
                <p>Ask a question. Answers can use documents indexed for this matter.</p>
              </div>
            ) : messages.map((message, index) => (
              <article className={`message ${message.role}`} key={`${message.role}-${index}`}>
                <span className="message-label">{message.role === "user" ? "You" : "Assistant"}</span>
                <p>{message.content}</p>
                {!!message.sources?.length && (
                  <div className="sources">
                    <span>Sources</span>
                    {message.sources.map((source, sourceIndex) => (
                      <span className="source-chip" key={`${source.file_name}-${sourceIndex}`}>
                        {source.file_name}
                      </span>
                    ))}
                  </div>
                )}
              </article>
            ))}
            {busy && <div className="thinking" role="status">Thinking…</div>}
          </div>
          <form className="chat-form" onSubmit={askQuestion}>
            <textarea
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Ask a question about this matter…"
              rows={2}
              required
              disabled={!matterId.trim() || busy}
            />
            <button type="submit" disabled={!matterId.trim() || !question.trim() || busy}>
              {busy ? "Sending…" : "Send"}
            </button>
          </form>
        </section>

        <aside className="upload-panel panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">KNOWLEDGE BASE</p>
              <h2>Add documents</h2>
            </div>
            <div className="upload-icon" aria-hidden="true">↑</div>
          </div>
          <p className="panel-copy">Upload a PDF or text file to make its contents searchable in this matter.</p>
          <form onSubmit={uploadDocument}>
            <label className="drop-zone" htmlFor="document">
              <span className="upload-symbol" aria-hidden="true">＋</span>
              <strong>{upload?.name ?? "Choose a document"}</strong>
              <span>PDF or TXT · up to 5 MB</span>
              <input
                id="document"
                ref={fileInput}
                type="file"
                accept=".pdf,.txt,application/pdf,text/plain"
                onChange={(event) => setUpload(event.target.files?.[0] ?? null)}
              />
            </label>
            <button className="secondary-button" type="submit" disabled={!matterId.trim() || !upload || uploadBusy}>
              {uploadBusy ? "Uploading…" : "Upload and index"}
            </button>
          </form>
          {uploadNotice && <p className="upload-notice" role="status">{uploadNotice}</p>}
          <div className="privacy-note">
            <span aria-hidden="true">i</span>
            <p>
              {MOCK_MODE
                ? "Mock mode indexes text in memory and resets when the API restarts. Scanned-PDF OCR is not enabled."
                : "Indexing runs in the background. Only digitally generated PDFs are supported; scanned-PDF OCR is not configured."}
            </p>
          </div>
        </aside>
      </div>
      <footer>AI-generated responses may be incomplete. Verify important information against the source documents.</footer>
    </main>
  );
}
