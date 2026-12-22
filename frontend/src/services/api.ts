//const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';
const API_URL = import.meta.env.VITE_API_URL || `${window.location.protocol}//${window.location.hostname}:8000/api`;

// Make sure there are no other "const API_URL" lines below this

export const STORAGE = { TOKEN:'app-token', TOKEN_EXP:'app-token-exp', USER:'app-user' } as const;
type HttpMethod = 'GET'|'POST'|'PUT'|'PATCH'|'DELETE';
const getToken = () => localStorage.getItem(STORAGE.TOKEN) || null;

function buildError(res: Response, payload: any) {
  const err: any = new Error(
    (payload && typeof payload === 'object' && typeof payload.message === 'string' && payload.message) ||
    res.statusText ||
    `Request failed: ${res.status}`
  );
  err.status = res.status;
  err.data = payload;          // e.g. { code, message, ... }
  return err;
}
export async function api<T = any>(
  path: string,
  options: { method?: HttpMethod; body?: any; headers?: Record<string, string> } = {}
): Promise<T> {
  const token = getToken();
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;

  const headers: Record<string, string> = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };
  if (!isForm) headers['Content-Type'] = headers['Content-Type'] || 'application/json';

  const res = await fetch(`${API_URL}${path}`, {
    method: options.method || 'GET',
    headers,
    body: isForm ? options.body : options.body ? JSON.stringify(options.body) : undefined,
    credentials: 'include',
    cache: 'no-store',
  });

  const ct = res.headers.get('content-type') || '';
  const isJson = ct.includes('application/json');
  const payload = isJson ? await res.json().catch(() => null) : await res.text().catch(() => null);

  if (!res.ok) throw buildError(res, payload);
  return (payload as T) ?? (null as T);
}

export async function apiForm<T = any>(
  path: string,
  fd: FormData,
  init: RequestInit = {}
): Promise<T> {
  const token = localStorage.getItem(STORAGE.TOKEN) || '';
  const headers = new Headers(init.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`); // don't set Content-Type!

  const res = await fetch(`${API_URL}${path}`, {
    method: init.method || 'POST',
    headers,
    body: fd,
    credentials: 'include',
  });

  const ct = res.headers.get('content-type') || '';
  const isJson = ct.includes('application/json');
  const payload = isJson ? await res.json().catch(() => null) : await res.text().catch(() => null);

  if (!res.ok) throw buildError(res, payload);
  return (payload as T) ?? (null as T);
}

