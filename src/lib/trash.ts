import { api, getAuth } from './api';

/** Запись из «Недавно удалённых» (сервер хранит удалённое 14 дней). Только краткие сведения — без фото и чеков. */
export interface TrashItem {
  kind: 'venue' | 'booking'; id: string; deleted_at: number;
  name?: string | null; client?: string | null; title?: string | null; date?: string | null; start?: string | null; venue?: string | null; color?: string | null;
}
export interface Trash { days: number; canRestore: ('venue' | 'booking')[]; items: TrashItem[] }

const authed = async () => { const a = await getAuth(); if (!a) throw new Error('no auth'); return a; };
const e = encodeURIComponent;
export const listTrash = async (company: string) => api<Trash>(`/companies/${e(company)}/trash`, { auth: await authed() });
/** Вернуть удалённое на все устройства. keys — «kind:id»; без них — всё. */
export const restoreTrash = async (company: string, keys?: string[]) =>
  (await api<{ restored: number }>(`/companies/${e(company)}/trash/restore`, { body: keys ? { keys } : {}, auth: await authed() })).restored;
