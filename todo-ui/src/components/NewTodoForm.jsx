import { useState } from "react";
import { createTodo } from "../api.js";

export default function NewTodoForm({ onClose, onCreated }) {
  const [form, setForm] = useState({
    title: "",
    description: "",
    jira_key: "",
    due_date: new Date().toISOString().slice(0, 10),
    priority: 3,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setLoading(true);
    setError(null);
    try {
      await createTodo({
        ...form,
        jira_key: form.jira_key.trim() || null,
        description: form.description.trim() || null,
        source: "claude",
      });
      onCreated();
    } catch (e) {
      setError(e.message);
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-900 border border-gray-700 rounded-xl w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-800">
          <h2 className="text-sm font-semibold text-white">Yeni Todo</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-300">✕</button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1">Başlık *</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder="Todo başlığı..."
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-xs text-gray-400 mb-1">Açıklama</label>
            <textarea
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              placeholder="İsteğe bağlı açıklama..."
              rows={3}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 resize-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-400 mb-1">Jira Key</label>
              <input
                type="text"
                value={form.jira_key}
                onChange={(e) => set("jira_key", e.target.value.toUpperCase())}
                placeholder="SP-123"
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs text-gray-400 mb-1">Son Tarih</label>
              <input
                type="date"
                value={form.due_date}
                onChange={(e) => set("due_date", e.target.value)}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-gray-400 mb-2">Öncelik</label>
            <div className="flex gap-2">
              {[
                { v: 1, l: "P1 Kritik", c: "border-red-700 text-red-400" },
                { v: 2, l: "P2 Yüksek", c: "border-orange-700 text-orange-400" },
                { v: 3, l: "P3 Normal", c: "border-gray-700 text-gray-400" },
                { v: 4, l: "P4 Düşük", c: "border-gray-800 text-gray-600" },
              ].map(({ v, l, c }) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => set("priority", v)}
                  className={`flex-1 text-xs py-1.5 rounded-lg border transition-colors ${c} ${
                    form.priority === v ? "bg-gray-700" : "bg-transparent hover:bg-gray-800"
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 text-sm text-gray-400 hover:text-gray-200 py-2 rounded-lg border border-gray-700 hover:border-gray-600 transition-colors"
            >
              İptal
            </button>
            <button
              type="submit"
              disabled={loading || !form.title.trim()}
              className="flex-1 text-sm text-white bg-blue-600 hover:bg-blue-500 py-2 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "Oluşturuluyor..." : "Oluştur"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
