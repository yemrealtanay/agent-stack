/**
 * Code Search Route
 * Manual code search endpoint
 */

import express from "express";
import { config } from "../config/index.js";
import { searchCode } from "../services/qdrant.service.js";

const router = express.Router();

router.post("/search", async (req, res, next) => {
  try {
    if (!config.codeContext.enabled) {
      return res.status(400).json({
        ok: false,
        error: "ENABLE_CODE_CONTEXT is false",
      });
    }

    const {
      query,
      repo = null,
      limit = 5,
      pathPrefix = null,
      ext = null,
      lang = null,
      minScore = 0.0,
    } = req.body || {};

    if (!query || typeof query !== "string" || !query.trim()) {
      return res.status(400).json({
        ok: false,
        error: "query is required",
      });
    }

    const { collection, results } = await searchCode({
      query,
      repo,
      limit,
      pathPrefix,
      ext,
      lang,
      minScore,
    });

    return res.json({
      ok: true,
      query,
      collection,
      count: results.length,
      results,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
