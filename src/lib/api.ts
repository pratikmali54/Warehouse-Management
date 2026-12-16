export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  photoUrl?: string | null;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export async function getCurrentUser(): Promise<AppUser | null> {
  const res = await apiRequest<{ user: AppUser | null }>('/api/auth/me');
  return res.user;
}

export async function loginWithPassword(email: string, password: string): Promise<AppUser> {
  const res = await apiRequest<{ user: AppUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return res.user;
}

export async function registerWithPassword(
  email: string,
  password: string,
  displayName: string,
): Promise<AppUser> {
  const res = await apiRequest<{ user: AppUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, displayName }),
  });
  return res.user;
}

export async function logOut(): Promise<void> {
  await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}
