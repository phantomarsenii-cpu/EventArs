import { api, getAuth } from './api';

/** Пользователь в админке разработчика. */
export interface AdminUser {
  id: string; email: string; name: string; created: number; deleteAt: number | null; lastSeen: number | null;
  owned: number; joined: number; bookings: number; venues: number; devices: number; admin: boolean;
}
const authed = async () => {
  const a = await getAuth();
  if (!a) throw new Error('no auth');
  return a;
};
const e = encodeURIComponent;
export const adminUsers = async () => api<{ users: AdminUser[]; notifyNew: boolean }>('/admin/users', { auth: await authed() });
/** now — удалить сразу и навсегда; иначе — через 14 дней (вход пользователя отменит). */
export const adminDeleteUser = async (id: string, now: boolean) => api(`/admin/users/${e(id)}/delete`, { body: { now }, auth: await authed() });
export const adminUndeleteUser = async (id: string) => api(`/admin/users/${e(id)}/undelete`, { body: {}, auth: await authed() });
export const adminNotifyNew = async (on: boolean) => api('/admin/notify', { method: 'PUT', body: { on }, auth: await authed() });
