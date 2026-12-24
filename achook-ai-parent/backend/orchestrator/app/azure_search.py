import asyncio
from typing import Any
from urllib.parse import quote

import httpx
from azure.identity import DefaultAzureCredential

from app.config import get_settings

API_VERSION = "2024-07-01"
_credential = DefaultAzureCredential(exclude_interactive_browser_credential=True)


def _base_url() -> str:
    endpoint = get_settings().azure_search_endpoint.rstrip("/")
    if not endpoint:
        raise RuntimeError("AZURE_SEARCH_ENDPOINT is required.")
    return endpoint


async def _headers() -> dict[str, str]:
    settings = get_settings()
    if settings.azure_search_api_key:
        return {"api-key": settings.azure_search_api_key, "Content-Type": "application/json"}
    token = await asyncio.to_thread(_credential.get_token, "https://search.azure.com/.default")
    return {"Authorization": f"Bearer {token.token}", "Content-Type": "application/json"}


async def ensure_index() -> None:
    settings = get_settings()
    if settings.azure_search_embedding_dimensions <= 0:
        raise RuntimeError("AZURE_SEARCH_EMBEDDING_DIMENSIONS must be positive.")
    index_name = quote(settings.azure_search_index, safe="-_")
    body = {
        "name": settings.azure_search_index,
        "fields": [
            {"name": "chunk_id", "type": "Edm.String", "key": True, "filterable": True},
            {"name": "matter_id", "type": "Edm.String", "filterable": True},
            {"name": "file_name", "type": "Edm.String", "searchable": True},
            {"name": "content", "type": "Edm.String", "searchable": True},
            {
                "name": "embedding",
                "type": "Collection(Edm.Single)",
                "searchable": True,
                "vectorSearchProfile": "legal-vector-profile",
                "dimensions": settings.azure_search_embedding_dimensions,
            },
        ],
        "vectorSearch": {
            "algorithms": [{"name": "legal-hnsw", "kind": "hnsw"}],
            "profiles": [{"name": "legal-vector-profile", "algorithm": "legal-hnsw"}],
        },
    }
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.put(
            f"{_base_url()}/indexes/{index_name}?api-version={API_VERSION}",
            headers=await _headers(),
            json=body,
        )
        response.raise_for_status()


async def index_chunks(
    matter_id: str, source_id: str, file_name: str, chunks: list[str], vectors: list[list[float]]
) -> None:
    if len(chunks) != len(vectors):
        raise ValueError("Each document chunk must have one embedding.")
    settings = get_settings()
    index_name = quote(settings.azure_search_index, safe="-_")
    documents = [
        {
            "@search.action": "mergeOrUpload",
            "chunk_id": f"{source_id}-{number}",
            "matter_id": matter_id,
            "file_name": file_name,
            "content": chunk,
            "embedding": vector,
        }
        for number, (chunk, vector) in enumerate(zip(chunks, vectors))
    ]
    async with httpx.AsyncClient(timeout=60) as client:
        response = await client.post(
            f"{_base_url()}/indexes/{index_name}/docs/index?api-version={API_VERSION}",
            headers=await _headers(),
            json={"value": documents},
        )
        response.raise_for_status()
        failures = [item for item in response.json().get("value", []) if not item.get("status")]
        if failures:
            raise RuntimeError(f"Azure AI Search rejected {len(failures)} indexed chunk(s).")


async def search_chunks(
    matter_id: str, query: str, vector: list[float], limit: int = 5
) -> list[dict[str, Any]]:
    settings = get_settings()
    index_name = quote(settings.azure_search_index, safe="-_")
    escaped_matter = matter_id.replace("'", "''")
    body = {
        "search": query,
        "vectorQueries": [{"kind": "vector", "vector": vector, "fields": "embedding", "k": limit}],
        "filter": f"matter_id eq '{escaped_matter}'",
        "select": "content,file_name,matter_id",
        "top": limit,
    }
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            f"{_base_url()}/indexes/{index_name}/docs/search?api-version={API_VERSION}",
            headers=await _headers(),
            json=body,
        )
        response.raise_for_status()
        return response.json().get("value", [])
