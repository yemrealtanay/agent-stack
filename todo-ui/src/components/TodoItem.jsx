import { useState } from "react";

const PRIORITY_CONFIG = {
  1: { label: "P1", color: "text-red-400 bg-red-900/30 border-red-800" },
  2: { label: "P2", color: "text-orange-400 bg-orange-900/30 border-orange-800" },
  3: { label: "P3", color: "text-gray-400 bg-gray-800 border-gray-700" },
  4: { label: "P4", color: "text-gray-500 bg-gray-900 border-gray-800" },
};

const ACTION_ICONS = {
  email_draft: "📧",
  slack_reply: "💬",
  jira_comment: "🎫",
  jira_create: "➕",
  code_patch: "💻",
};

export default function TodoItem({ todo, today, onComplete, onDelete, onUpdate }) {
  const [expanded, setExpanded] = useState(false);
  const [showReminder, setShowReminder] = useState(false);

  const isOverdue = todo.due_date && todo.due_date < today && todo.status === "pending";
  const isDone = todo.status === "done";
  const p = PRIORITY_CONFIG[todo.priority] || PRIORITY_CONFIG[3];

  const handleComplete = () => {
    onComplete(todo.id);
    if (!isDone) setShowReminder(true);
  };

  return (
    <div className={`rounded-lg border transition-all ${
      isDone ? "border-gray-800 opacity-50" :
      isOverdue ? "border-red-800 bg-red-950/20" :
      "border-gray-800 bg-gray-900/40 hover:border-gray-700"
    }`}>
      <div className="flex items-start gap-3 p-4">
        {/* Checkbox */}
        <button
          onClick={handleComplete}
          className={`mt-0.5 w-5 h-5 rounded border-2 flex-shrink-0 flex items-center justify-center transition-colors ${
            isDone
              ? "bg-green-600 border-green-600 text-white"
              : "border-gray-600 hover:border-green-500"
          }`}
        >
          {isDone && <span className="text-xs">✓</span>}
        </button>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-2 flex-wrap">
            <span className={`text-sm font-medium ${isDone ? "line-through text-gray-500" : "text-gray-100"}`}>
              {todo.title}
            </span>
            {isOverdue && (
              <span className="text-xs text-red-400 font-medium">⚠ GECİKMİŞ</span>
            )}
          </div>

          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            <span className={`text-xs px-1.5 py-0.5 rounded border font-mono ${p.color}`}>
              {p.label}
            </span>
            {todo.jira_key && (
              <span className="text-xs text-blue-400 bg-blue-900/30 border border-blue-800 px-1.5 py-0.5 rounded font-mono">
                {todo.jira_key}
              </span>
            )}
            {todo.due_date && (
              <span className={`text-xs ${isOverdue ? "text-red-400" : "text-gray-500"}`}>
                📅 {todo.due_date}
              </span>
            )}
            <span className="text-xs text-gray-600">{todo.source}</span>
          </div>

          {todo.description && expanded && (
            <p className="mt-2 text-sm text-gray-400 leading-relaxed">{todo.description}</p>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1 flex-shrink-0">
          {todo.description && (
            <button
              onClick={() => setExpanded((e) => !e)}
              className="text-gray-600 hover:text-gray-300 text-xs p-1 rounded"
            >
              {expanded ? "▲" : "▼"}
            </button>
          )}
          {!isDone && (
            <button
              onClick={() => onDelete(todo.id)}
              className="text-gray-700 hover:text-red-400 text-xs p-1 rounded transition-colors"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Completion reminder */}
      {showReminder && (
        <div className="border-t border-gray-800 px-4 py-3 bg-gray-900/60">
          <p className="text-xs text-gray-400 mb-2">Bu iş tamamlandı. İlgili aksiyonlar gerekiyor mu?</p>
          <div className="flex gap-2 flex-wrap">
            {todo.jira_key && (
              <button className="text-xs text-blue-400 bg-blue-900/30 border border-blue-800 px-2 py-1 rounded hover:bg-blue-900/50">
                🎫 Jira yorum yaz
              </button>
            )}
            <button className="text-xs text-green-400 bg-green-900/30 border border-green-800 px-2 py-1 rounded hover:bg-green-900/50">
              💬 Slack'e bildir
            </button>
            <button
              onClick={() => setShowReminder(false)}
              className="text-xs text-gray-500 hover:text-gray-300 px-2 py-1"
            >
              Gerek yok
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
