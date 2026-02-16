/**
 * Health Route
 * System health check endpoint
 */

import express from "express";
import { config } from "../config/index.js";
import { getAvailableTasks } from "../services/task.service.js";

const router = express.Router();

router.get("/", (req, res) => {
  res.json({
    ok: true,
    provider: config.llm.provider,
    dryRun: config.dryRun,
    openaiModel: config.llm.openai.model,
    enableCodeContext: config.codeContext.enabled,
    qdrantUrl: config.codeContext.qdrantUrl,
    embedModel: config.codeContext.embedModel,
    codeCollectionPrefix: config.codeContext.collectionPrefix,
    repos: config.codeContext.repos,
    tasks: getAvailableTasks(),
  });
});

export default router;
