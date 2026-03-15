import { useState, useEffect, useCallback } from "react";
import TodoList from "./components/TodoList.jsx";
import PendingList from "./components/PendingList.jsx";
import StatsBar from "./components/StatsBar.jsx";
import NewTodoForm from "./components/NewTodoForm.jsx";
import { getTodoStats, getPendingStats } from "./api.js";

const TABS = [
  { id: "today", label: "Bugün", icon: "☀️" },
  { id: "overdue", label: "Gecikmiş", icon: "🔴" },
  { id: "all", label: "Tümü", icon: "📋" },
  { id: "pending", label: "Onay Kuyruğu", icon: "⏳" },
];

export default function App() {
  const [tab, setTab] = useState("today");
  const [stats, setStats] = useState({ pending: 0, overdue: 0, doneToday: 0 });
  const [pendingStats, setPendingStats] = useState({ waiting: 0 });
  const [showNewForm, setShowNewForm] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    const load = async () => {
      try {
        const [s, p] = await Promise.all([getTodoStats(), getPendingStats()]);
        setStats(s);
        setPendingStats(p);
      } catch {}
    };
    load();
    const id = setInterval(load, 30000);
    return () => clearInterval(id);
  }, [refreshKey]);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-2xl">🤖</span>
          <h1 className="text-lg font-semibold text-white">Agent Stack</h1>
        </div>
        <StatsBar stats={stats} pendingCount={pendingStats.waiting} />
        <button
          onClick={() => setShowNewForm(true)}
          className="bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
        >
          + Yeni Todo
        </button>
      </header>

      {/* Tabs */}
      <nav className="border-b border-gray-800 px-6 flex gap-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
              tab === t.id
                ? "border-blue-500 text-blue-400"
                : "border-transparent text-gray-400 hover:text-gray-200"
            }`}
          >
            {t.icon} {t.label}
            {t.id === "overdue" && stats.overdue > 0 && (
              <span className="ml-2 bg-red-600 text-white text-xs px-1.5 py-0.5 rounded-full">
                {stats.overdue}
              </span>
            )}
            {t.id === "pending" && pendingStats.waiting > 0 && (
              <span className="ml-2 bg-amber-600 text-white text-xs px-1.5 py-0.5 rounded-full">
                {pendingStats.waiting}
              </span>
            )}
          </button>
        ))}
      </nav>

      {/* Content */}
      <main className="flex-1 px-6 py-6 max-w-4xl mx-auto w-full">
        {tab === "pending" ? (
          <PendingList key={refreshKey} onChange={refresh} />
        ) : (
          <TodoList key={`${tab}-${refreshKey}`} filter={tab} onChange={refresh} />
        )}
      </main>

      {/* New Todo Modal */}
      {showNewForm && (
        <NewTodoForm
          onClose={() => setShowNewForm(false)}
          onCreated={() => { setShowNewForm(false); refresh(); }}
        />
      )}
    </div>
  );
}
