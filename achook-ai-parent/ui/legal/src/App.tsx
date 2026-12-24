import { FormEvent, useRef, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";
const MOCK_MODE = import.meta.env.VITE_MOCK_SERVICES === "true";

const starterPrompts = [
  "Summarize the key obligations in this matter",
  "What are the important dates and deadlines?",
  "Find language related to termination rights",
  "Draft a concise client update email about this matter",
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

type ActivityItem = {
  label: string;
  detail: string;
  time: string;
};

function getActivityTime(): string {
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date());
}

function AmicusMark({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path
        d="M9.5 15c5.4-2.1 10.3-.7 14.5 4.1 4.2-4.8 9.1-6.2 14.5-4.1v19.1c-5.7-1.7-10.5-.2-14.5 4.4-4-4.6-8.8-6.1-14.5-4.4V15Z"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path d="M24 19.3v18.4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M24 6.5v5.2m-2.6-2.6h5.2" stroke="#c4a86a" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export default function App() {
  const [matterId, setMatterId] = useState("");
  const [question, setQuestion] = useState("");
  const [globalSearch, setGlobalSearch] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [questionsAsked, setQuestionsAsked] = useState(0);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [documentsAdded, setDocumentsAdded] = useState(0);
  const [activeNav, setActiveNav] = useState("work");
  const [upload, setUpload] = useState<File | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadNotice, setUploadNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  const matterInput = useRef<HTMLInputElement>(null);

  function scrollToSection(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function recordActivity(label: string, detail: string) {
    setActivity((current) => [{ label, detail, time: getActivityTime() }, ...current].slice(0, 5));
  }

  function openAssistant(prompt?: string) {
    if (prompt) setQuestion(prompt);
    setActiveNav(prompt?.toLowerCase().includes("draft") ? "drafts" : "search");
    scrollToSection("assistant");
    if (matterId.trim()) messageInput.current?.focus();
    else matterInput.current?.focus();
  }

  async function askQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim();
    const matter = matterId.trim();
    if (!text || !matter || busy) return;

    setError("");
    setQuestion("");
    setMessages((current) => [...current, { role: "user", content: text }]);
    setQuestionsAsked((count) => count + 1);
    recordActivity("Asked Amicus", `${matter} · ${text}`);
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
      setDocumentsAdded((count) => count + 1);
      recordActivity("Added a document", `${matterId.trim()} · ${upload.name}`);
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

  function searchMatter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = globalSearch.trim();
    if (!text) return;
    setGlobalSearch("");
    openAssistant(text);
  }

  function openDocuments() {
    setActiveNav("matters");
    scrollToSection("documents");
    if (matterId.trim()) fileInput.current?.click();
    else matterInput.current?.focus();
  }

  return (
    <div className="app-shell" id="top">
      <aside className="sidebar">
        <div className="brand-section">
          <a className="brand" href="#top" aria-label="Amicus legal assistant home">
            <span className="brand-mark"><AmicusMark className="brand-mark-art" /></span>
            <span className="brand-name">amicus<span>LEGAL WORKSPACE</span></span>
          </a>
          <div className="sidebar-note">
            <p>For every matter,<br />a sharper next move.</p>
          </div>
        </div>

        <nav className="workspace-nav" aria-label="Workspace navigation">
          <p className="nav-label">YOUR WORK</p>
          <a
            className={`nav-link${activeNav === "work" ? " active" : ""}`}
            href="#work"
            aria-current={activeNav === "work" ? "page" : undefined}
            onClick={() => setActiveNav("work")}
          >
            <span className="nav-icon" aria-hidden="true">▦</span>
            <span>My work</span>
          </a>
          <a
            className={`nav-link${activeNav === "matters" ? " active" : ""}`}
            href="#matter-details"
            aria-current={activeNav === "matters" ? "page" : undefined}
            onClick={() => setActiveNav("matters")}
          >
            <span className="nav-icon matter-nav-icon" aria-hidden="true">§</span>
            <span>Matters</span>
            <span className="nav-count">{matterId.trim() ? "01" : "00"}</span>
          </a>
          <button
            className={`nav-link nav-action${activeNav === "search" ? " active" : ""}`}
            type="button"
            aria-label="Search this matter with Amicus"
            onClick={() => openAssistant()}
          >
            <span className="nav-icon" aria-hidden="true">⌕</span>
            <span>Search</span>
          </button>
          <button
            className={`nav-link nav-action${activeNav === "drafts" ? " active" : ""}`}
            type="button"
            aria-label="Start a client email draft"
            onClick={() => openAssistant("Draft a concise client update email about this matter")}
          >
            <span className="nav-icon draft-nav-icon" aria-hidden="true">▤</span>
            <span>Drafts</span>
            <span className="nav-count">{messages.some((message) => message.role === "user" && message.content.toLowerCase().includes("draft")) ? "01" : "00"}</span>
          </button>
          <a
            className={`nav-link${activeNav === "activity" ? " active" : ""}`}
            href="#activity"
            aria-current={activeNav === "activity" ? "page" : undefined}
            onClick={() => setActiveNav("activity")}
          >
            <span className="nav-icon" aria-hidden="true">◷</span>
            <span>Activity</span>
          </a>
        </nav>

        <div className="sidebar-bottom">
          <div className="profile-card">
            <span className="profile-avatar">AM</span>
            <span className="profile-copy">Amicus<span>Preview account</span></span>
            <span className="profile-menu" aria-hidden="true">···</span>
          </div>
        </div>
      </aside>

      <main className="main-shell">
        <header className="topbar">
          <form className="global-search" onSubmit={searchMatter}>
            <span className="global-search-icon" aria-hidden="true">⌕</span>
            <input
              aria-label="Ask Amicus about this matter"
              value={globalSearch}
              onChange={(event) => setGlobalSearch(event.target.value)}
              placeholder="Ask Amicus about this matter…"
            />
            <span className="search-shortcut" aria-hidden="true">↵</span>
          </form>
          <div className="topbar-actions">
            <span className={`connection-pill${MOCK_MODE ? " mock" : ""}`}>
              <span className="connection-dot" />
              {MOCK_MODE ? "Preview environment" : "Workspace ready"}
            </span>
            <span className="topbar-avatar" aria-label="Amicus">AM</span>
          </div>
        </header>

        <div className="page-content">
          <section className="page-intro" id="work">
            <div className="intro-copy">
              <p className="eyebrow">MY WORK · AMICUS WORKSPACE</p>
              <h1>Your docket, <em>at a glance.</em></h1>
              <p className="intro-description">A clear view of your matter, questions, and documents.</p>
            </div>
            <label className="matter-picker" htmlFor="active-matter" id="matter-details">
              <span className="matter-picker-label">ACTIVE MATTER</span>
              <span className="matter-input-wrap">
                <span className="matter-symbol" aria-hidden="true">§</span>
                <input
                  ref={matterInput}
                  id="active-matter"
                  value={matterId}
                  onChange={(event) => {
                    setMessages([]);
                    setUploadNotice("");
                    setMatterId(event.target.value);
                  }}
                  placeholder="Enter a matter ID"
                  autoComplete="off"
                />
              </span>
            </label>
          </section>

          {error && <div className="error-banner" role="alert">{error}</div>}

          <section className="dashboard-metrics" aria-label="Current matter overview">
            <article className="dashboard-metric">
              <span className="metric-icon">§</span>
              <div><span className="metric-label">Active matter</span><strong className="metric-value">{matterId.trim() ? "01" : "00"}</strong></div>
              <span className="metric-detail">{matterId.trim() ? "Selected" : "Choose a matter"}</span>
            </article>
            <article className="dashboard-metric">
              <span className="metric-icon metric-icon-amber">◷</span>
              <div><span className="metric-label">Questions asked</span><strong className="metric-value">{String(questionsAsked).padStart(2, "0")}</strong></div>
              <span className="metric-detail">This session</span>
            </article>
            <article className="dashboard-metric">
              <span className="metric-icon metric-icon-lavender">▤</span>
              <div><span className="metric-label">Documents added</span><strong className="metric-value">{String(documentsAdded).padStart(2, "0")}</strong></div>
              <span className="metric-detail">This session</span>
            </article>
          </section>

          <section className="dashboard-grid" aria-label="Work overview">
            <div className="dashboard-stack">
              <section className="dashboard-panel">
                <header className="dashboard-panel-head">
                  <h2>Today’s priorities</h2>
                  <span className="panel-caption">A simple place to pick up work</span>
                </header>
                <div className="priority-list">
                  <article className="priority-row">
                    <span className="priority-icon">§</span>
                    <div className="priority-copy">
                      <strong>{matterId.trim() ? "Active matter selected" : "Choose an active matter"}</strong>
                      <span>{matterId.trim() ? matterId : "Add a matter ID to ground your work"}</span>
                    </div>
                    <button className="priority-action" type="button" onClick={() => matterInput.current?.focus()}>
                      {matterId.trim() ? "Change" : "Select"}
                    </button>
                  </article>
                  <article className="priority-row">
                    <span className="priority-icon priority-icon-amber">▤</span>
                    <div className="priority-copy">
                      <strong>{documentsAdded ? "Source documents added" : "Add source documents"}</strong>
                      <span>{documentsAdded ? `${documentsAdded} document${documentsAdded === 1 ? "" : "s"} added this session` : "Give Amicus matter context to work from"}</span>
                    </div>
                    <button className="priority-action" type="button" onClick={openDocuments}>Add</button>
                  </article>
                  <article className="priority-row">
                    <span className="priority-icon priority-icon-lavender">✳</span>
                    <div className="priority-copy">
                      <strong>{questionsAsked ? "Continue your research" : "Ask a matter question"}</strong>
                      <span>{questionsAsked ? `${questionsAsked} question${questionsAsked === 1 ? "" : "s"} asked this session` : "Explore obligations, dates, or key language"}</span>
                    </div>
                    <button className="priority-action" type="button" onClick={() => openAssistant()}>Ask</button>
                  </article>
                </div>
              </section>

              <section className="dashboard-panel" id="activity">
                <header className="dashboard-panel-head">
                  <h2>Recent activity</h2>
                  <span className="panel-caption">This session</span>
                </header>
                {activity.length ? (
                  <div className="activity-list">
                    {activity.map((item, index) => (
                      <article className="activity-row" key={`${item.label}-${index}`}>
                        <span className="activity-dot" />
                        <div className="activity-copy"><strong>{item.label}</strong><span>{item.detail}</span></div>
                        <time>{item.time}</time>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="activity-empty">Your questions and document activity will appear here.</p>
                )}
              </section>
            </div>

            <aside className="dashboard-stack">
              <section className="dashboard-panel quick-panel">
                <header className="dashboard-panel-head"><h2>Quick actions</h2></header>
                <div className="quick-action-list">
                  <button className="quick-action" type="button" onClick={() => openAssistant()}>
                    <span className="quick-action-icon">✳</span>
                    <span><strong>Ask Amicus</strong><small>Get answers from matter documents</small></span>
                  </button>
                  <button className="quick-action" type="button" onClick={() => openAssistant("Find a clause, fact, or precedent in this matter")}>
                    <span className="quick-action-icon quick-action-icon-lavender">▤</span>
                    <span><strong>Search this matter</strong><small>Find an answer with Amicus</small></span>
                  </button>
                  <button className="quick-action" type="button" onClick={() => openAssistant("Draft a concise client update email about this matter")}>
                    <span className="quick-action-icon quick-action-icon-amber">✎</span>
                    <span><strong>Start a draft</strong><small>Create an email or work product</small></span>
                  </button>
                </div>
                <div className="amicus-nudge">
                  <div className="amicus-nudge-title"><span>✳</span> A note from Amicus</div>
                  <p>{matterId.trim()
                    ? "Your matter is ready. Ask a question or add source documents to get started."
                    : "Choose a matter first, then ask questions grounded in its source documents."}</p>
                </div>
              </section>
            </aside>
          </section>

          <div className="workspace-grid">
            <section className="chat-card panel" id="assistant">
              <div className="chat-heading">
                <div className="assistant-avatar"><AmicusMark className="assistant-mark-art" /></div>
                <div className="chat-heading-copy">
                  <h2>Amicus</h2>
                  <p>Your legal work, grounded in the matter</p>
                </div>
                <span className="status-label"><span className="connection-dot" /> Ready</span>
              </div>

              <div className="conversation" aria-live="polite">
                {messages.length === 0 ? (
                  <div className="empty-state">
                    <div className="welcome-art" aria-hidden="true">
                      <span className="welcome-orbit orbit-one" />
                      <span className="welcome-orbit orbit-two" />
                      <span className="welcome-star"><AmicusMark className="welcome-mark-art" /></span>
                    </div>
                    <p className="welcome-kicker">YOUR FRIEND OF THE MATTER</p>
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
                    <span className="message-label">{message.role === "user" ? "You" : "Amicus"}</span>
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
