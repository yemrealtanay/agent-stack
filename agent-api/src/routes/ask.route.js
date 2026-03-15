/**
 * Ask Route
 * Main AI assistant endpoint with code context
 */

import express from "express";
import { config } from "../config/index.js";
import { callLLM, getCurrentModel } from "../services/llm.service.js";
import {
  getTaskProfile,
  buildPrompt,
  buildCodeQueryFromIssues,
} from "../services/task.service.js";
import { fetchCodeContext } from "../services/qdrant.service.js";
import { normalizeIssuesPayload, buildDebugInfo } from "../utils/jira.utils.js";

const router = express.Router();

router.post("/", async (req, res, next) => {
  try {
    const body = req.body || {};
    const task = body.task;

    if (!task) {
      return res.status(400).json({
        ok: false,
        error: "task is required",
      });
    }

    const profile = getTaskProfile(task);

    // Backward compatibility with n8n shapes
    let effectiveInput = body.input ?? body;

    if (typeof effectiveInput === "string") {
      try {
        effectiveInput = JSON.parse(effectiveInput);
      } catch {
        // Keep as string if parsing fails
      }
    }

    // Jira normalization for jira_* tasks
    let norm = null;
    if (task.startsWith("jira_")) {
      norm = normalizeIssuesPayload(body?.input ?? body);

      if (!norm.issues) {
        const debug = buildDebugInfo(body);

        return res.json({
          ok: false,
          task,
          error: "issues_array_missing",
          hint: "Send: { task: 'jira_service_triage', input: { issues: [...] } }",
          reason: norm.reason,
          debug,
        });
      }

      effectiveInput = { issues: norm.issues, meta: norm.meta };
    }

    // ---- CODE CONTEXT ----
    let codeQuery = String(body.code_query || "").trim();
    const wantCode = config.codeContext.enabled && (profile.usesCodeContext || !!codeQuery);

    // Auto-generate code query from Jira issues if not provided
    if (wantCode && !codeQuery && effectiveInput?.issues) {
      codeQuery = buildCodeQueryFromIssues(effectiveInput.issues);
    }

    let codeContext = [];
    let avgScore = null;

    if (wantCode && codeQuery) {
      const { blocks, avgScore: a } = await fetchCodeContext({
        query: codeQuery,
        repo: config.codeContext.repos[0] || null,
        limit: 6,
        pathPrefix: config.codeContext.pathPrefix,
        minScore: 0.25,
      });

      codeContext = blocks.map((b) => ({
        repo: b.repo,
        path: b.path,
        startLine: b.startLine,
        endLine: b.endLine,
        text: b.text,
        score: b.score,
      }));
      avgScore = a;
    }

    // Build prompt and call LLM
    const prompt = buildPrompt(task, effectiveInput, codeContext, avgScore);
    const text = await callLLM(prompt);

    return res.json({
      ok: true,
      task,
      model: getCurrentModel(),
      codeContextUsed: codeContext.length,
      codeContextAvgScore: avgScore,
      codeQueryUsed: wantCode ? codeQuery || null : null,
      text,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
