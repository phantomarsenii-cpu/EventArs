/** Сообщения разработчика всем пользователям: показываются один раз окном, потом — в «Аккаунте». */
import { api, getAuth } from './api';

export type AnnTexts = Record<string, { t: string; b: string }>;
export interface Ann { id: string; created: number; texts: AnnTexts; read: boolean }

const authed = async () => {
  const a = await getAuth();
  if (!a) throw new Error('no auth');
  return a;
};
export const loadAnns = async () => (await api<{ list: Ann[] }>('/announcements', { auth: await authed() })).list;
export const markAnnsRead = async (ids: string[]) => api('/announcements/read', { body: { ids }, auth: await authed() });
/** Текст на языке приложения, иначе — основной. */
export const annText = (x: AnnTexts, lang: string) => (x[lang]?.t || x[lang]?.b ? x[lang] : x['*']) || { t: '', b: '' };

// для админки
export interface AdminAnn { id: string; created: number; texts: AnnTexts; push: boolean; recipients: number; active: boolean; reads: number }
export const adminAnns = async () => api<{ users: number; withPush: number; list: AdminAnn[] }>('/admin/announcements', { auth: await authed() });
export const adminAnnounce = async (texts: AnnTexts, push: boolean) => api<{ id: string; recipients: number; pushed: number }>('/admin/announcements', { body: { texts, push }, auth: await authed() });
export const adminAnnActive = async (id: string, active: boolean) => api(`/admin/announcements/${encodeURIComponent(id)}`, { method: 'PUT', body: { active }, auth: await authed() });
