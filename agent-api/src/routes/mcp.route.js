/**
 * MCP Route
 * Exposes the MCP server via SSE transport
 *
 * Claude Desktop connection:
 *   claude mcp add agent-stack --transport sse http://localhost:8787/mcp
 */

import express from "express";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { createMcpServer } from "../services/mcp.service.js";

const router = express.Router();

// One MCP server instance shared across connections
const mcpServer = createMcpServer();

// Active SSE transports (keyed by session ID)
const transports = new Map();

/**
 * GET /mcp — establishes SSE connection
 * Claude Desktop connects here and receives a stream of MCP messages
 */
router.get("/", async (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("Access-Control-Allow-Origin", "*");

  const transport = new SSEServerTransport("/mcp/message", res);
  const sessionId = transport.sessionId;

  transports.set(sessionId, transport);

  req.on("close", () => {
    transports.delete(sessionId);
  });

  await mcpServer.connect(transport);
});

/**
 * POST /mcp/message — receives messages from Claude Desktop
 */
router.post("/message", async (req, res) => {
  const sessionId = req.query.sessionId;
  const transport = transports.get(sessionId);

  if (!transport) {
    return res.status(404).json({ error: "Session not found" });
  }

  await transport.handlePostMessage(req, res);
});

export default router;
