/**
 * Express Application Setup
 * Main application configuration and routing
 */

import express from "express";
import { config, validateConfig } from "./config/index.js";
import { initOpenAI } from "./services/llm.service.js";
import { initEmbeddingClient } from "./services/qdrant.service.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";

// Routes
import healthRoute from "./routes/health.route.js";
import codeRoute from "./routes/code.route.js";
import askRoute from "./routes/ask.route.js";

/**
 * Create and configure Express app
 */
export function createApp() {
  // Validate configuration
  validateConfig();

  // Initialize clients
  initOpenAI();
  initEmbeddingClient();

  const app = express();

  // Middleware
  app.use(express.json({ limit: "5mb" }));

  // Routes
  app.use("/health", healthRoute);
  app.use("/code", codeRoute);
  app.use("/ask", askRoute);

  // Error handling
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

/**
 * Start the server
 */
export function startServer(app) {
  const { port } = config;
  const { provider, openai, ollama } = config.llm;

  app.listen(port, () => {
    console.log(`🚀 Agent API listening on port ${port}`);
    console.log(`   Provider: ${provider}`);
    console.log(`   Model: ${provider === "openai" ? openai.model : ollama.model}`);
    console.log(`   DRY_RUN: ${config.dryRun}`);
    console.log(`   Code Context: ${config.codeContext.enabled}`);

    if (config.codeContext.enabled) {
      console.log(`   Qdrant URL: ${config.codeContext.qdrantUrl}`);
      console.log(`   Repos: ${config.codeContext.repos.join(", ")}`);
    }
  });
}
