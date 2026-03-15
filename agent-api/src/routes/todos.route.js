/**
 * Todos Route
 * CRUD endpoints for todo items (used by Todo UI)
 */

import express from "express";
import {
  createTodo,
  getTodos,
  getTodoById,
  updateTodo,
  deleteTodo,
  getTodoStats,
} from "../services/todo.service.js";

const router = express.Router();

// GET /todos?filter=today|overdue|pending|done|all
router.get("/", (req, res, next) => {
  try {
    const filter = req.query.filter || "all";
    const todos = getTodos(filter);
    const stats = getTodoStats();
    res.json({ ok: true, filter, count: todos.length, stats, todos });
  } catch (err) {
    next(err);
  }
});

// GET /todos/stats
router.get("/stats", (req, res, next) => {
  try {
    res.json({ ok: true, ...getTodoStats() });
  } catch (err) {
    next(err);
  }
});

// GET /todos/:id
router.get("/:id", (req, res, next) => {
  try {
    const todo = getTodoById(Number(req.params.id));
    if (!todo) return res.status(404).json({ ok: false, error: "Todo not found" });
    res.json({ ok: true, todo });
  } catch (err) {
    next(err);
  }
});

// POST /todos
router.post("/", (req, res, next) => {
  try {
    const { title, description, jira_key, due_date, priority, source } = req.body || {};
    const todo = createTodo({ title, description, jira_key, due_date, priority, source });
    res.status(201).json({ ok: true, todo });
  } catch (err) {
    next(err);
  }
});

// PATCH /todos/:id
router.patch("/:id", (req, res, next) => {
  try {
    const { title, description, jira_key, due_date, status, priority } = req.body || {};
    const todo = updateTodo(Number(req.params.id), { title, description, jira_key, due_date, status, priority });
    res.json({ ok: true, todo });
  } catch (err) {
    next(err);
  }
});

// DELETE /todos/:id
router.delete("/:id", (req, res, next) => {
  try {
    const deleted = deleteTodo(Number(req.params.id));
    if (!deleted) return res.status(404).json({ ok: false, error: "Todo not found" });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
