import { useState, useEffect } from "react";
import { getPending, approveAction, rejectAction } from "../api.js";

const TYPE_CONFIG = {
  email_draft: { icon: "📧", label: "E-posta Taslağı", color: "text-blue-400 bg-blue-900/20 border-blue-800" },
  slack_reply: { icon: "💬", label: "Slack Mesajı", color: "text-purple-400 bg-purple-900/20 border-purple-800" },
  jira_comment: { icon: "🎫", label: "Jira Yorum", color: "text-orange-400 bg-orange-900/20 border-orange-800" },
  jira_create: { icon: "➕", label: "Jira Ticket", color: "text-green-400 bg-green-900/20 border-green-800" },
  code_patch: { icon: "💻", label: "Kod Değişikliği", color: "text-cyan-400 bg-cyan-900/20 border-cyan-800" },
};

export default function PendingList({ onChange }) {
  const [actions, setActions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [preview, setPreview] = useState(null);
  const [processing, setProcessing] = useState(null);

  useEffect(() => {
    setLoading(true);
    getPending("waiting")
      .then((d) => { setActions(d.actions || []); setLoading(false); })
      .catch((e) => { setError(e.message); setLoading(false); });
  }, []);

  const handleApprove = async (id) => {
    setProcessing(id);
    try {
      await approveAction(id);
      setActions((prev) => prev.filter((a) => a.id !== id));
      onChange?.();
    } catch (e) {
      alert(`Hata: ${e.message}`);
    }
    setProcessing(null);
  };

  const handleReject = async (id) => {
    setProcessing(id);
    try {
      await rejectAction(id);
      setActions((prev) => prev.filter((a) => a.id !== id));
      onChange?.();
    } catch (e) {
      alert(`Hata: ${e.message}`);
    }
    setProcessing(null);
  };

  const handleApproveAll = async () => {
    if (!confirm(`${actions.length} aksiyonu onayla?`)) return;
    for (const a of actions) {
      await handleApprove(a.id);
    }
  };

  if (loading) return <div className="text-gray-500 text-sm py-8 text-center">Yükleniyor...</div>;
  if (error) return <div className="text-red-400 text-sm py-4">Hata: {error}</div>;

  if (!actions.length) {
    return (
      <div className="text-center py-16 text-gray-600">
        <div className="text-4xl mb-3">✓</div>
        <p className="text-sm">Onay bekleyen aksiyon yok</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-xs text-gray-500">{actions.length} aksiyon onay bekliyor</p>
        <button
          onClick={handleApproveAll}
          className="text-xs text-green-400 bg-green-900/30 border border-green-800 px-3 py-1.5 rounded-lg hover:bg-green-900/50 transition-colors"
        >
          ✓ Hepsini Onayla
        </button>
      </div>

      <div className="space-y-3">
        {actions.map((action) => {
          const cfg = TYPE_CONFIG[action.type] || { icon: "•", label: action.type, color: "text-gray-400 bg-gray-800 border-gray-700" };
          const isProcessing = processing === action.id;
          const isPreviewOpen = preview === action.id;

          return (
            <div key={action.id} className="rounded-lg border border-gray-800 bg-gray-900/40">
              <div className="flex items-start gap-3 p-4">
                <span className="text-xl flex-shrink-0">{cfg.icon}</span>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${cfg.color}`}>
                      {cfg.label}
                    </span>
                    <span className="text-sm text-gray-200 font-medium">{action.title}</span>
                  </div>
                  {action.context && (
                    <p className="text-xs text-gray-500 mt-1">{action.context}</p>
                  )}
                  <p className="text-xs text-gray-600 mt-1">
                    {new Date(action.created_at).toLocaleString("tr-TR")}
                  </p>
                </div>

                <div className="flex gap-2 flex-shrink-0">
                  <button
                    onClick={() => setPreview(isPreviewOpen ? null : action.id)}
                    className="text-xs text-gray-400 hover:text-gray-200 px-2 py-1 rounded border border-gray-700 hover:border-gray-500 transition-colors"
                  >
                    {isPreviewOpen ? "Kapat" : "Önizle"}
                  </button>
                  <button
                    onClick={() => handleReject(action.id)}
                    disabled={isProcessing}
                    className="text-xs text-red-400 bg-red-900/20 border border-red-900 px-2 py-1 rounded hover:bg-red-900/40 transition-colors disabled:opacity-50"
                  >
                    Reddet
                  </button>
                  <button
                    onClick={() => handleApprove(action.id)}
                    disabled={isProcessing}
                    className="text-xs text-green-400 bg-green-900/20 border border-green-800 px-2 py-1 rounded hover:bg-green-900/40 transition-colors disabled:opacity-50"
                  >
                    {isProcessing ? "..." : "Onayla"}
                  </button>
                </div>
              </div>

              {/* Preview panel */}
              {isPreviewOpen && (
                <div className="border-t border-gray-800 p-4 bg-gray-950/50">
                  <pre className="text-xs text-gray-300 whitespace-pre-wrap font-mono leading-relaxed max-h-64 overflow-y-auto">
                    {typeof action.payload === "string"
                      ? action.payload
                      : JSON.stringify(action.payload, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
