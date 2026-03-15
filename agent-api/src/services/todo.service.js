/**
 * Todo Service
 * SQLite-backed todo management
 * DB file: /data/agent.db (Docker volume)
 */

import Database from "better-sqlite3";
import path from "path";

const DB_PATH = process.env.DB_PATH || "/data/agent.db";

let _db = null;

function db() {
  if (!_db) {
    _db = new Database(DB_PATH);
    _db.pragma("journal_mode = WAL");
    migrate(_db);
  }
  return _db;
}

function migrate(d) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS todos (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      title       TEXT    NOT NULL,
      description TEXT,
      jira_key    TEXT,
      due_date    TEXT,
      status      TEXT    NOT NULL DEFAULT 'pending',
      priority    INTEGER NOT NULL DEFAULT 3,
      source      TEXT    NOT NULL DEFAULT 'claude',
      created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_todos_status   ON todos(status);
    CREATE INDEX IF NOT EXISTS idx_todos_due_date ON todos(due_date);
    CREATE INDEX IF NOT EXISTS idx_todos_jira_key ON todos(jira_key);
  `);
}

/**
 * Create a new todo
 */
export function createTodo({ title, description, jira_key, due_date, priority = 3, source = "claude" }) {
  if (!title?.trim()) throw new Error("title is required");

  const stmt = db().prepare(`
    INSERT INTO todos (title, description, jira_key, due_date, priority, source)
    VALUES (@title, @description, @jira_key, @due_date, @priority, @source)
  `);

  const result = stmt.run({ title, description: description || null, jira_key: jira_key || null, due_date: due_date || null, priority, source });
  return getTodoById(result.lastInsertRowid);
}

/**
 * Get todos with optional filters
 * filter: 'today' | 'overdue' | 'all' | 'pending' | 'done'
 */
export function getTodos(filter = "all") {
  const today = new Date().toISOString().slice(0, 10);

  const queries = {
    today: `SELECT * FROM todos WHERE status = 'pending' AND (due_date = ? OR due_date IS NULL) ORDER BY priority ASC, created_at ASC`,
    overdue: `SELECT * FROM todos WHERE status = 'pending' AND due_date < ? ORDER BY due_date ASC, priority ASC`,
    pending: `SELECT * FROM todos WHERE status = 'pending' ORDER BY priority ASC, due_date ASC, created_at ASC`,
    done: `SELECT * FROM todos WHERE status = 'done' ORDER BY completed_at DESC LIMIT 50`,
    all: `SELECT * FROM todos ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, priority ASC, created_at ASC`,
  };

  const q = queries[filter] || queries.all;
  const needsDate = ["today", "overdue"].includes(filter);
  return needsDate ? db().prepare(q).all(today) : db().prepare(q).all();
}

/**
 * Get single todo by id
 */
export function getTodoById(id) {
  return db().prepare("SELECT * FROM todos WHERE id = ?").get(id) || null;
}

/**
 * Update todo fields
 */
export function updateTodo(id, { title, description, jira_key, due_date, status, priority }) {
  const todo = getTodoById(id);
  if (!todo) throw new Error(`Todo ${id} not found`);

  const completedAt = status === "done" && todo.status !== "done"
    ? new Date().toISOString()
    : todo.completed_at;

  db().prepare(`
    UPDATE todos SET
      title        = COALESCE(@title, title),
      description  = COALESCE(@description, description),
      jira_key     = COALESCE(@jira_key, jira_key),
      due_date     = COALESCE(@due_date, due_date),
      status       = COALESCE(@status, status),
      priority     = COALESCE(@priority, priority),
      completed_at = @completed_at
    WHERE id = @id
  `).run({ title, description, jira_key, due_date, status, priority, completed_at: completedAt, id });

  return getTodoById(id);
}

/**
 * Delete a todo
 */
export function deleteTodo(id) {
  const result = db().prepare("DELETE FROM todos WHERE id = ?").run(id);
  return result.changes > 0;
}

/**
 * Get todo stats (for daily briefing summary)
 */
export function getTodoStats() {
  const today = new Date().toISOString().slice(0, 10);
  const pending = db().prepare("SELECT COUNT(*) as n FROM todos WHERE status = 'pending'").get().n;
  const overdue = db().prepare("SELECT COUNT(*) as n FROM todos WHERE status = 'pending' AND due_date < ?").get(today).n;
  const doneToday = db().prepare("SELECT COUNT(*) as n FROM todos WHERE status = 'done' AND completed_at >= ?").get(today + "T00:00:00").n;
  return { pending, overdue, doneToday };
}
