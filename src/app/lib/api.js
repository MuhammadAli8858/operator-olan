// Адрес бэкенда чата. По умолчанию — локальный сервер на порту 3001.
// Тот же сервер использует и основной сайт (виджет чата), поэтому чаты общие.
const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

export async function postJson(path, body) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Request failed');
  return data;
}

export async function getJson(path) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Request failed');
  return data;
}

export { API_BASE_URL };
