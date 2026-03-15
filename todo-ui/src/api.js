const BASE = import.meta.env.VITE_API_URL || "/api";

async function req(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

// ── Todos ─────────────────────────────────────────────────────────────────────
export const getTodos = (filter = "all") => req("GET", `/todos?filter=${filter}`);
export const getTodoStats = () => req("GET", "/todos/stats");
export const createTodo = (data) => req("POST", "/todos", data);
export const updateTodo = (id, data) => req("PATCH", `/todos/${id}`, data);
export const deleteTodo = (id) => req("DELETE", `/todos/${id}`);

// ── Pending ───────────────────────────────────────────────────────────────────
export const getPending = (status = "waiting") => req("GET", `/pending?status=${status}`);
export const getPendingStats = () => req("GET", "/pending/stats");
export const approveAction = (id) => req("POST", `/pending/${id}/approve`);
export const rejectAction = (id) => req("POST", `/pending/${id}/reject`);
