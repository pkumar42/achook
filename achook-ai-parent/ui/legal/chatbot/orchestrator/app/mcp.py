import json
import logging

from langchain_core.tools import BaseTool
from langchain_mcp_adapters.client import MultiServerMCPClient

from app.config import get_settings

logger = logging.getLogger(__name__)


async def load_mcp_tools() -> list[BaseTool]:
    settings = get_settings()
    allowlist = {
        tool_name.strip()
        for tool_name in settings.mcp_tool_allowlist.split(",")
        if tool_name.strip()
    }
    if not allowlist:
        logger.info("MCP tool allowlist is empty; no MCP tools will be exposed to the model.")
        return []

    try:
        servers = json.loads(settings.mcp_servers_json)
    except json.JSONDecodeError as error:
        raise RuntimeError("MCP_SERVERS_JSON must contain valid JSON.") from error
    if not isinstance(servers, dict) or not servers:
        raise RuntimeError("MCP tool allowlist is set, but MCP_SERVERS_JSON has no server definitions.")

    client = MultiServerMCPClient(servers)
    discovered = await client.get_tools()
    enabled = [tool for tool in discovered if tool.name in allowlist]
    missing = allowlist - {tool.name for tool in enabled}
    if missing:
        raise RuntimeError(f"Configured MCP tools were not found: {', '.join(sorted(missing))}.")
    logger.info("Loaded %d explicitly allowlisted MCP tool(s).", len(enabled))
    return enabled
