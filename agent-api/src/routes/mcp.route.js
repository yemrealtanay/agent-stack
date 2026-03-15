/**
 * MCP Route
 * Exposes the MCP server via StreamableHTTP transport (MCP SDK 1.x)
 *
 * Claude Desktop connection (claude_desktop_config.json):
 *   {
 *     "mcpServers": {
 *       "agent-stack": {
 *         "command": "npx",
 *         "args": ["-y", "mcp-remote", "http://localhost:8787/mcp"]
 *       }
 *     }
 *   }
 */

import { randomUUID } from "crypto";
import express from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpServer } from "../services/mcp.service.js";

const router = express.Router();

// Active sessions: sessionId → transport
const sessions = new Map();

/**
 * POST /mcp — initialize new session or handle existing session request
 */
router.post("/", async (req, res) => {
  const sessionId = req.headers["mcp-session-id"];

  // Reuse existing session
  if (sessionId && sessions.has(sessionId)) {
    const transport = sessions.get(sessionId);
    await transport.handleRequest(req, res, req.body);
    return;
  }

  // New session — create transport + server
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
    onsessioninitialized: (id) => {
      sessions.set(id, transport);
      transport.onclose = () => sessions.delete(id);
    },
  });

  const server = createMcpServer();
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

/**
 * GET /mcp — SSE stream for server-initiated messages (existing session)
 */
router.get("/", async (req, res) => {
  const sessionId = req.headers["mcp-session-id"];
  if (!sessionId || !sessions.has(sessionId)) {
    return res.status(400).json({ error: "Invalid or missing session ID" });
  }
  await sessions.get(sessionId).handleRequest(req, res);
});

/**
 * DELETE /mcp — clean up session
 */
router.delete("/", async (req, res) => {
  const sessionId = req.headers["mcp-session-id"];
  if (sessionId && sessions.has(sessionId)) {
    await sessions.get(sessionId).close();
    sessions.delete(sessionId);
  }
  res.status(204).end();
});

export default router;
