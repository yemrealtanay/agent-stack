export default function StatsBar({ stats, pendingCount }) {
  return (
    <div className="flex items-center gap-4 text-sm text-gray-400">
      <span className="flex items-center gap-1.5">
        <span className="w-2 h-2 bg-blue-500 rounded-full" />
        {stats.pending} açık
      </span>
      {stats.overdue > 0 && (
        <span className="flex items-center gap-1.5 text-red-400">
          <span className="w-2 h-2 bg-red-500 rounded-full" />
          {stats.overdue} gecikmiş
        </span>
      )}
      <span className="flex items-center gap-1.5 text-green-400">
        <span className="w-2 h-2 bg-green-500 rounded-full" />
        {stats.doneToday} bugün tamamlandı
      </span>
      {pendingCount > 0 && (
        <span className="flex items-center gap-1.5 text-amber-400">
          <span className="w-2 h-2 bg-amber-500 rounded-full" />
          {pendingCount} onay bekliyor
        </span>
      )}
    </div>
  );
}
