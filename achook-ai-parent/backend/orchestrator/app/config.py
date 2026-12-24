from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    azure_openai_endpoint: str = ""
    azure_openai_api_key: str = ""
    azure_openai_api_version: str = "2024-10-21"
    azure_openai_chat_deployment: str = ""
    azure_openai_embedding_deployment: str = ""
    use_mock_services: bool = False
    langgraph_postgres_uri: str = ""
    disable_graph_checkpoints: bool = False
    mcp_servers_json: str = "{}"
    mcp_tool_allowlist: str = ""
    azure_search_endpoint: str = ""
    azure_search_index: str = "legal-documents"
    azure_search_api_key: str = ""
    azure_search_embedding_dimensions: int = 1536
    azure_storage_account_url: str = ""
    azure_storage_queue_account_url: str = ""
    azure_storage_connection_string: str = ""
    azure_storage_upload_container: str = "legal-documents"
    azure_storage_jobs_container: str = "legal-ai-jobs"
    azure_storage_queue: str = "legal-document-indexing"
    max_upload_bytes: int = 5 * 1024 * 1024
    cors_origins: str = "http://localhost:5173"


@lru_cache
def get_settings() -> Settings:
    return Settings()
