import { useState, useEffect } from "react";
import { getTodos, updateTodo, deleteTodo } from "../api.js";
import TodoItem from "./TodoItem.jsx";

export default function TodoList({ filter, onChange }) {
  const [todos, setTodos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    setLoading(true);
    getTodos(filter)
      .then((d) => { setTodos(d.todos || []); setLoading(false); })
      .catch((e) => { setError(e.message); setLoading(false); });
  }, [filter]);

  const handleComplete = async (id) => {
    await updateTodo(id, { status: "done" });
    setTodos((prev) => prev.map((t) => t.id === id ? { ...t, status: "done" } : t));
    onChange?.();
  };

  const handleDelete = async (id) => {
    await deleteTodo(id);
    setTodos((prev) => prev.filter((t) => t.id !== id));
    onChange?.();
  };

  const handleUpdate = async (id, fields) => {
    const updated = await updateTodo(id, fields);
    setTodos((prev) => prev.map((t) => t.id === id ? updated.todo : t));
    onChange?.();
  };

  if (loading) return <div className="text-gray-500 text-sm py-8 text-center">Yükleniyor...</div>;
  if (error) return <div className="text-red-400 text-sm py-4">Hata: {error}</div>;

  const filterLabels = { today: "bugünkü", overdue: "gecikmiş", all: "hiç", pending: "açık" };

  if (!todos.length) {
    return (
      <div className="text-center py-16 text-gray-600">
        <div className="text-4xl mb-3">✓</div>
        <p className="text-sm">
          {filter === "overdue" ? "Gecikmiş iş yok 🎉" :
           filter === "today" ? "Bugün için todo yok" :
           "Todo bulunamadı"}
        </p>
      </div>
    );
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-2">
      {filter === "all" && (
        <p className="text-xs text-gray-500 mb-4">{todos.length} todo</p>
      )}
      {todos.map((todo) => (
        <TodoItem
          key={todo.id}
          todo={todo}
          today={today}
          onComplete={handleComplete}
          onDelete={handleDelete}
          onUpdate={handleUpdate}
        />
      ))}
    </div>
  );
}
