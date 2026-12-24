from pathlib import PurePath

import pymupdf


def validate_filename(filename: str) -> str:
    safe_name = PurePath(filename.replace("\\", "/")).name
    if not safe_name or PurePath(safe_name).suffix.lower() not in {".pdf", ".txt"}:
        raise ValueError("Only PDF and TXT documents are supported.")
    return safe_name


def extract_text(filename: str, content: bytes) -> str:
    extension = PurePath(filename).suffix.lower()
    if extension == ".txt":
        text = content.decode("utf-8-sig").strip()
    elif extension == ".pdf":
        with pymupdf.open(stream=content, filetype="pdf") as document:
            text = "\n".join(page.get_text() for page in document).strip()
    else:
        raise ValueError("Only PDF and TXT documents are supported.")

    if not text:
        raise ValueError("No readable text was found. Scanned-PDF OCR is not enabled.")
    return text


def split_text(text: str, chunk_size: int = 1200, overlap: int = 200) -> list[str]:
    if chunk_size <= 0 or overlap < 0 or overlap >= chunk_size:
        raise ValueError("Chunk overlap must be non-negative and smaller than chunk size.")

    normalized = " ".join(text.split())
    chunks: list[str] = []
    start = 0
    while start < len(normalized):
        end = min(start + chunk_size, len(normalized))
        if end < len(normalized):
            boundary = normalized.rfind(" ", start, end)
            if boundary > start:
                end = boundary
        chunk = normalized[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= len(normalized):
            break
        start = max(end - overlap, start + 1)
    return chunks
