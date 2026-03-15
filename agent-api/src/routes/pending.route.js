/**
 * Pending Actions Route
 * Manage approval queue (used by Todo UI)
 */

import express from "express";
import {
  addPending,
  getPending,
  getAllPending,
  getPendingById,
  approvePending,
  rejectPending,
  getPendingStats,
} from "../services/pending.service.js";

const router = express.Router();

// GET /pending?status=waiting|approved|rejected|all
router.get("/", (req, res, next) => {
  try {
    const status = req.query.status || "waiting";
    const actions = status === "all" ? getAllPending() : getPending(status);
    const stats = getPendingStats();
    res.json({ ok: true, status, count: actions.length, stats, actions });
  } catch (err) {
    next(err);
  }
});

// GET /pending/stats
router.get("/stats", (req, res, next) => {
  try {
    res.json({ ok: true, ...getPendingStats() });
  } catch (err) {
    next(err);
  }
});

// GET /pending/:id
router.get("/:id", (req, res, next) => {
  try {
    const action = getPendingById(Number(req.params.id));
    if (!action) return res.status(404).json({ ok: false, error: "Action not found" });
    res.json({ ok: true, action });
  } catch (err) {
    next(err);
  }
});

// POST /pending — add to queue (used by N8N workflows)
router.post("/", (req, res, next) => {
  try {
    const { type, title, payload, context } = req.body || {};
    const action = addPending({ type, title, payload, context });
    res.status(201).json({ ok: true, action });
  } catch (err) {
    next(err);
  }
});

// POST /pending/:id/approve
router.post("/:id/approve", async (req, res, next) => {
  try {
    const result = await approvePending(Number(req.params.id));
    res.json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
});

// POST /pending/:id/reject
router.post("/:id/reject", (req, res, next) => {
  try {
    const result = rejectPending(Number(req.params.id));
    res.json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
});

export default router;
