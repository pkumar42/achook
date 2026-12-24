import re

from app.documents import extract_text, split_text


class MockServices:
    def __init__(self) -> None:
        self._documents: dict[str, list[dict[str, str]]] = {}
        self._jobs: dict[str, dict[str, str]] = {}

    def index_document(
        self, matter_id: str, job_id: str, file_name: str, content: bytes
    ) -> dict[str, str]:
        chunks = split_text(extract_text(file_name, content))
        self._documents.setdefault(matter_id, []).extend(
            {"file_name": file_name, "content": chunk} for chunk in chunks
        )
        status = {
            "job_id": job_id,
            "status": "completed",
            "message": f"Mock-indexed {len(chunks)} text chunk(s) in memory.",
        }
        self._jobs[job_id] = status
        return status

    def answer(self, matter_id: str, question: str) -> dict:
        terms = set(re.findall(r"[a-z0-9]+", question.lower()))
        ranked = sorted(
            (
                (sum(term in item["content"].lower() for term in terms), item)
                for item in self._documents.get(matter_id, [])
            ),
            key=lambda result: result[0],
            reverse=True,
        )
        matches = [item for score, item in ranked if score > 0][:4]
        sources = list(dict.fromkeys(item["file_name"] for item in matches))
        if matches:
            excerpts = "\n\n".join(
                f"[{item['file_name']}] {item['content']}" for item in matches
            )
            answer = f"MOCK RESPONSE — no LLM or Azure service was called.\n\nRelevant excerpts:\n{excerpts}"
        else:
            answer = (
                "MOCK RESPONSE — no LLM or Azure service was called. "
                "No matching text is indexed for this matter."
            )
        return {"answer": answer, "sources": [{"file_name": name} for name in sources]}

    def get_job_status(self, job_id: str) -> dict[str, str] | None:
        return self._jobs.get(job_id)
