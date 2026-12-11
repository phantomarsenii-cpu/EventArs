import { API } from '../config';
import { getMeta, setMeta } from '../db/db';

export interface Auth { token: string; email: string; name: string; id?: string }
export interface ServerConfig { googleClientId: string; vapidPublic: string }

export class ApiError extends Error {
  constructor(public status: number, msg: string) { super(msg); }
}

export const cloudOn = () => !!API;
export const getAuth = () => getMeta<Auth | null>('auth', null);

export async function api<T>(path: string, o: { method?: string; body?: unknown; auth?: Auth | null; device?: { device: string; secret: string } | null } = {}): Promise<T> {
  const h: Record<string, string> = {};
  if (o.body !== undefined) h['Content-Type'] = 'application/json';
  if (o.auth) h.Authorization = 'Bearer ' + o.auth.token;
  if (o.device) { h['X-Device'] = o.device.device; h['X-Device-Secret'] = o.device.secret; }
  const r = await fetch(API + path, { method: o.method || (o.body !== undefined ? 'POST' : 'GET'), headers: h, body: o.body === undefined ? undefined : JSON.stringify(o.body) });
  if (!r.ok) throw new ApiError(r.status, (await r.json().catch(() => ({})) as { error?: string }).error || r.statusText);
  return r.json() as Promise<T>;
}

/** Ключ для push и id для кнопки Google берём с сервера (и запоминаем на случай офлайна). */
export async function serverConfig(): Promise<ServerConfig | null> {
  try {
    const c = await api<ServerConfig>('/config');
    await setMeta('serverConfig', c);
    return c;
  } catch {
    return getMeta<ServerConfig | null>('serverConfig', null);
  }
}
