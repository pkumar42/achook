import json
from typing import Any

from azure.core.exceptions import ResourceExistsError, ResourceNotFoundError
from azure.identity import DefaultAzureCredential
from azure.storage.blob import BlobServiceClient
from azure.storage.queue import QueueClient

from app.config import get_settings


def _blob_service() -> BlobServiceClient:
    settings = get_settings()
    if settings.azure_storage_connection_string:
        return BlobServiceClient.from_connection_string(settings.azure_storage_connection_string)
    if not settings.azure_storage_account_url:
        raise RuntimeError("AZURE_STORAGE_ACCOUNT_URL is required.")
    return BlobServiceClient(
        account_url=settings.azure_storage_account_url,
        credential=DefaultAzureCredential(exclude_interactive_browser_credential=True),
    )


def _queue_client() -> QueueClient:
    settings = get_settings()
    if settings.azure_storage_connection_string:
        return QueueClient.from_connection_string(
            settings.azure_storage_connection_string, settings.azure_storage_queue
        )
    account_url = settings.azure_storage_queue_account_url
    if not account_url and settings.azure_storage_account_url:
        account_url = settings.azure_storage_account_url.replace(".blob.", ".queue.")
    if not account_url:
        raise RuntimeError("AZURE_STORAGE_QUEUE_ACCOUNT_URL is required.")
    return QueueClient(
        account_url=account_url,
        queue_name=settings.azure_storage_queue,
        credential=DefaultAzureCredential(exclude_interactive_browser_credential=True),
    )


def _container(container_name: str):
    container = _blob_service().get_container_client(container_name)
    try:
        container.create_container()
    except ResourceExistsError:
        pass
    return container


def save_upload(blob_name: str, filename: str, content: bytes) -> None:
    container = _container(get_settings().azure_storage_upload_container)
    container.upload_blob(
        name=blob_name,
        data=content,
        overwrite=True,
    )


def enqueue_indexing(job: dict[str, str]) -> None:
    queue = _queue_client()
    try:
        queue.create_queue()
    except ResourceExistsError:
        pass
    queue.send_message(json.dumps(job))


def save_job_status(job_id: str, status: str, message: str) -> None:
    container = _container(get_settings().azure_storage_jobs_container)
    container.upload_blob(
        name=f"{job_id}.json",
        data=json.dumps({"job_id": job_id, "status": status, "message": message}),
        overwrite=True,
        content_type="application/json",
    )


def get_job_status(job_id: str) -> dict[str, Any] | None:
    container = _container(get_settings().azure_storage_jobs_container)
    try:
        content = container.download_blob(f"{job_id}.json").readall()
    except ResourceNotFoundError:
        return None
    return json.loads(content)


def download_upload(blob_name: str) -> bytes:
    container = _container(get_settings().azure_storage_upload_container)
    return container.download_blob(blob_name).readall()


def queue_client() -> QueueClient:
    return _queue_client()
