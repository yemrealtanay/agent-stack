/**
 * Pending Actions Service
 * Queue for actions awaiting user approval
 * Types: email_draft | slack_reply | jira_comment | jira_create | code_patch
 */

import Database from "better-sqlite3";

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
    CREATE TABLE IF NOT EXISTS pending_actions (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      type        TEXT    NOT NULL,
      title       TEXT    NOT NULL,
      payload     TEXT    NOT NULL,
      context     TEXT,
      status      TEXT    NOT NULL DEFAULT 'waiting',
      created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      approved_at TEXT,
      rejected_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_pending_status ON pending_actions(status);
    CREATE INDEX IF NOT EXISTS idx_pending_type   ON pending_actions(type);
  `);
}

/**
 * Add an action to the pending queue
 */
export function addPending({ type, title, payload, context }) {
  const validTypes = ["email_draft", "slack_reply", "jira_comment", "jira_create", "code_patch"];
  if (!validTypes.includes(type)) throw new Error(`Invalid type '${type}'. Must be one of: ${validTypes.join(", ")}`);
  if (!title?.trim()) throw new Error("title is required");
  if (!payload) throw new Error("payload is required");

  const stmt = db().prepare(`
    INSERT INTO pending_actions (type, title, payload, context)
    VALUES (@type, @title, @payload, @context)
  `);

  const result = stmt.run({
    type,
    title,
    payload: typeof payload === "string" ? payload : JSON.stringify(payload),
    context: context || null,
  });

  return getPendingById(result.lastInsertRowid);
}

/**
 * Get pending actions by status
 */
export function getPending(status = "waiting") {
  return db()
    .prepare("SELECT * FROM pending_actions WHERE status = ? ORDER BY created_at ASC")
    .all(status)
    .map(deserialize);
}

/**
 * Get all pending actions (all statuses)
 */
export function getAllPending() {
  return db()
    .prepare("SELECT * FROM pending_actions ORDER BY created_at DESC LIMIT 100")
    .all()
    .map(deserialize);
}

/**
 * Get single action by id
 */
export function getPendingById(id) {
  const row = db().prepare("SELECT * FROM pending_actions WHERE id = ?").get(id);
  return row ? deserialize(row) : null;
}

/**
 * Approve an action — execute it and mark as approved
 */
export async function approvePending(id) {
  const action = getPendingById(id);
  if (!action) throw new Error(`Pending action ${id} not found`);
  if (action.status !== "waiting") throw new Error(`Action ${id} is already ${action.status}`);

  // Execute the action
  const result = await executeAction(action);

  db().prepare(`
    UPDATE pending_actions SET status = 'approved', approved_at = datetime('now') WHERE id = ?
  `).run(id);

  return { id, approved: true, result };
}

/**
 * Reject (dismiss) an action without executing
 */
export function rejectPending(id) {
  const action = getPendingById(id);
  if (!action) throw new Error(`Pending action ${id} not found`);
  if (action.status !== "waiting") throw new Error(`Action ${id} is already ${action.status}`);

  db().prepare(`
    UPDATE pending_actions SET status = 'rejected', rejected_at = datetime('now') WHERE id = ?
  `).run(id);

  return { id, rejected: true };
}

/**
 * Get stats for daily briefing
 */
export function getPendingStats() {
  const waiting = db().prepare("SELECT COUNT(*) as n FROM pending_actions WHERE status = 'waiting'").get().n;
  const byType = db().prepare(
    "SELECT type, COUNT(*) as n FROM pending_actions WHERE status = 'waiting' GROUP BY type"
  ).all();
  return { waiting, byType };
}

// ─── Action Executor ──────────────────────────────────────────────────────────

async function executeAction(action) {
  const { type, payload } = action;

  switch (type) {
    case "jira_comment": {
      const { createComment } = await import("./jira.service.js");
      return createComment(payload.issueKey, payload.body);
    }

    case "jira_create": {
      const { createIssue } = await import("./jira.service.js");
      return createIssue(payload);
    }

    case "slack_reply": {
      const { postMessage } = await import("./slack.service.js");
      return postMessage(payload.channel, payload.text, payload.thread_ts);
    }

    case "email_draft": {
      // Email sending is intentionally not automated — requires manual action
      // This just marks as approved (user will send from their email client)
      return { note: "Email draft approved. Please send from your email client.", subject: payload.subject };
    }

    case "code_patch": {
      // Code patches are reviewed in Claude Desktop — just return the patch
      return { note: "Code patch approved for review.", files: payload.files?.length || 0 };
    }

    default:
      throw new Error(`Unknown action type: ${type}`);
  }
}

function deserialize(row) {
  return {
    ...row,
    payload: tryParse(row.payload),
  };
}

function tryParse(str) {
  try { return JSON.parse(str); } catch { return str; }
}
