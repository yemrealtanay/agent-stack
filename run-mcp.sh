#!/bin/sh
# MCP Remote wrapper — forces Node v22 in PATH so mcp-remote runs with correct node version
export PATH="/Users/yemrealtanay/.nvm/versions/node/v22.22.0/bin:$PATH"
exec npx -y mcp-remote "$@"
