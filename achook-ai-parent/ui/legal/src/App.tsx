import { FormEvent, useRef, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";
const MOCK_MODE = import.meta.env.VITE_MOCK_SERVICES === "true";

const starterPrompts = [
  "Summarize the key obligations in this matter",
  "What are the important dates and deadlines?",
  "Find language related to termination rights",
];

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
  const messageInput = useRef<HTMLTextAreaElement>(null);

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

  function choosePrompt(prompt: string) {
    setQuestion(prompt);
    messageInput.current?.focus();
  }

  return (
    <div className="app-shell" id="top">
      <aside className="sidebar">
        <a className="brand" href="#top" aria-label="Counsel workspace home">
          <span className="brand-mark" aria-hidden="true">c.</span>
          <span className="brand-name">counsel<span>LEGAL WORKSPACE</span></span>
        </a>

        <nav className="workspace-nav" aria-label="Workspace navigation">
          <p className="nav-label">WORKSPACE</p>
          <a className="nav-link active" href="#assistant">
            <span className="nav-icon" aria-hidden="true">✳</span>
            <span>AI assistant</span>
            <span className="nav-indicator" aria-hidden="true" />
          </a>
          <a className="nav-link" href="#documents">
            <span className="nav-icon document-icon" aria-hidden="true">▤</span>
            <span>Matter documents</span>
          </a>
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <span className="note-mark" aria-hidden="true">✳</span>
            <p>Considered answers.<br />Grounded in your work.</p>
          </div>
          <div className="profile-card">
            <span className="profile-avatar">LW</span>
            <span className="profile-copy">Legal workspace<span>Preview account</span></span>
            <span className="profile-menu" aria-hidden="true">···</span>
          </div>
        </div>
      </aside>

      <main className="main-shell">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><span className="breadcrumb-slash">/</span> Matter intelligence</div>
          <div className="topbar-actions">
            <span className={`connection-pill${MOCK_MODE ? " mock" : ""}`}>
              <span className="connection-dot" />
              {MOCK_MODE ? "Preview environment" : "Workspace ready"}
            </span>
            <span className="topbar-avatar" aria-label="Legal workspace">LW</span>
          </div>
        </header>

        <div className="page-content">
          <section className="page-intro">
            <div className="intro-copy">
              <p className="eyebrow">YOUR MATTER WORKSPACE</p>
              <h1>Legal work, <em>in context.</em></h1>
              <p className="intro-description">Research a matter, explore its documents, and move forward with clarity.</p>
            </div>
            <label className="matter-picker" htmlFor="matter">
              <span className="matter-picker-label">ACTIVE MATTER</span>
              <span className="matter-input-wrap">
                <span className="matter-symbol" aria-hidden="true">§</span>
                <input
                  id="matter"
                  value={matterId}
                  onChange={(event) => {
                    setMessages([]);
                    setUploadNotice("");
                    setMatterId(event.target.value);
                  }}
                  placeholder="Enter a matter ID"
                  autoComplete="off"
                />
                <span className="matter-chevron" aria-hidden="true">⌄</span>
              </span>
            </label>
          </section>

          {error && <div className="error-banner" role="alert">{error}</div>}

          <div className="workspace-grid">
            <section className="chat-card panel" id="assistant">
              <div className="chat-heading">
                <div className="assistant-avatar" aria-hidden="true">✳</div>
                <div className="chat-heading-copy">
                  <h2>Matter assistant</h2>
                  <p>Your research partner, grounded in your matter</p>
                </div>
                <span className="status-label"><span className="connection-dot" /> Ready</span>
              </div>

              <div className="conversation" aria-live="polite">
                {messages.length === 0 ? (
                  <div className="empty-state">
                    <div className="welcome-art" aria-hidden="true">
                      <span className="welcome-orbit orbit-one" />
                      <span className="welcome-orbit orbit-two" />
                      <span className="welcome-star">✳</span>
                    </div>
                    <p className="welcome-kicker">A CLEARER WAY FORWARD</p>
                    <h3>What are we working on?</h3>
                    <p className="welcome-copy">Ask a question about this matter. Your assistant can draw on the documents you add here.</p>
                    <div className="prompt-list" aria-label="Suggested questions">
                      {starterPrompts.map((prompt) => (
                        <button className="prompt-chip" key={prompt} type="button" onClick={() => choosePrompt(prompt)}>
                          <span aria-hidden="true">↗</span>{prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : messages.map((message, index) => (
                  <article className={`message ${message.role}`} key={`${message.role}-${index}`}>
                    <span className="message-label">{message.role === "user" ? "You" : "Matter assistant"}</span>
                    <p>{message.content}</p>
                    {!!message.sources?.length && (
                      <div className="sources">
                        <span className="sources-label">Sources</span>
                        {message.sources.map((source, sourceIndex) => (
                          <span className="source-chip" key={`${source.file_name}-${sourceIndex}`}>
                            <span aria-hidden="true">▤</span>{source.file_name}
                          </span>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
                {busy && <div className="thinking" role="status"><span className="thinking-dot" /> Reviewing your question…</div>}
              </div>

              <form className="chat-form" onSubmit={askQuestion}>
                <textarea
                  ref={messageInput}
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  placeholder={matterId.trim() ? "Ask a question about this matter…" : "Add a matter ID to begin"}
                  rows={2}
                  required
                  disabled={!matterId.trim() || busy}
                />
                <div className="composer-footer">
                  <span className="composer-hint"><span aria-hidden="true">✳</span> Responses may need your review</span>
                  <button className="send-button" type="submit" disabled={!matterId.trim() || !question.trim() || busy}>
                    {busy ? "Working…" : "Ask"}
                    <span className="send-icon" aria-hidden="true">↗</span>
                  </button>
                </div>
              </form>
            </section>

            <aside className="details-column">
              <section className="documents-card panel" id="documents">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">MATTER LIBRARY</p>
                    <h2>Documents</h2>
                  </div>
                  <span className="library-icon" aria-hidden="true">▤</span>
                </div>
                <p className="section-description">Bring the important details into focus. Add source files to make them searchable in this matter.</p>

                <form className="upload-form" onSubmit={uploadDocument}>
                  <label
                    className={`drop-zone${upload ? " has-file" : ""}`}
                    htmlFor="document"
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      const file = event.dataTransfer.files[0];
                      if (file) setUpload(file);
                    }}
                  >
                    <span className="upload-symbol" aria-hidden="true">{upload ? "▤" : "↑"}</span>
                    <strong>{upload?.name ?? "Choose a document"}</strong>
                    <span className="drop-copy">{upload ? "Ready to add to this matter" : "or drag and drop it here"}</span>
                    <span className="file-format">PDF or TXT <span>·</span> Up to 5 MB</span>
                    <input
                      id="document"
                      ref={fileInput}
                      type="file"
                      accept=".pdf,.txt,application/pdf,text/plain"
                      onChange={(event) => setUpload(event.target.files?.[0] ?? null)}
                    />
                  </label>
                  <button className="upload-button" type="submit" disabled={!matterId.trim() || !upload || uploadBusy}>
                    {uploadBusy ? "Adding document…" : "Add to matter"}
                    {!uploadBusy && <span aria-hidden="true">↗</span>}
                  </button>
                </form>
                {uploadNotice && <p className="upload-notice" role="status">{uploadNotice}</p>}

                <div className="library-divider" />
                <div className="library-footnote">
                  <span className="footnote-icon" aria-hidden="true">i</span>
                  <p>{MOCK_MODE
                    ? "Preview mode stores uploaded documents in memory. Files are cleared when the API restarts."
                    : "Documents are indexed in the background. Scanned-PDF OCR is not configured."}</p>
                </div>
              </section>

              <section className="trust-card">
                <span className="trust-icon" aria-hidden="true">⌑</span>
                <div>
                  <h3>Thoughtful by design</h3>
                  <p>AI can assist with legal work, but important conclusions should always be checked against the source.</p>
                </div>
              </section>
            </aside>
          </div>

          <footer className="page-footer">
            <span>Private work deserves careful attention.</span>
            <span className="footer-disclaimer">AI-generated responses may be incomplete. Verify important information against source documents.</span>
          </footer>
        </div>
      </main>
    </div>
  );
}
