export const API_BASE =
  import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1';

export function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export function getErrorMessage(
  err: unknown,
  fallback = 'Something went wrong'
): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export async function apiFetch<T = unknown>(
  path: string,
  token?: string | null,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = { detail: text };
  }

  if (!res.ok) {
    const detail = typeof data.detail === 'string' ? data.detail : '';
    throw new Error(detail || `Request failed (${res.status})`);
  }
  return data as T;
}

export function initials(name: string): string {
  return (name || 'U')
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}
