import { api, getAuth } from './api';
import { prefs } from './prefs';
import type { Perm, Role } from './roles';
import type { Billing } from './billing';

export interface Company { id: string; name: string; currency?: string | null; role: Role; perms: Perm[]; title?: string | null; personal: boolean; members: number; owner: { email: string; name: string }; billing?: Billing }
export interface Member { id: string; role: Role; perms: Perm[]; title?: string | null; email: string; name: string; me: boolean; created: number }
export interface Invite { id: string; role: Role; perms: Perm[]; title?: string | null; created: number; expires: number }
export interface NewInvite extends Invite { token: string; url: string }

const authed = async () => {
  const a = await getAuth();
  if (!a) throw new Error('no auth');
  return a;
};
const e = encodeURIComponent;

export const listCompanies = async () => (await api<{ companies: Company[] }>('/companies', { auth: await authed() })).companies;
export const createCompany = async (name: string) => api<{ id: string }>('/companies', { body: { name }, auth: await authed() });
export const renameCompany = async (c: string, name: string) => api(`/companies/${e(c)}`, { method: 'PUT', body: { name }, auth: await authed() });
/** Валюта компании (для всей команды); null — по региону устройства. */
export const setCompanyCurrency = async (c: string, currency: string | null) => api(`/companies/${e(c)}`, { method: 'PUT', body: { currency }, auth: await authed() });
export const listMembers = async (c: string) => (await api<{ members: Member[] }>(`/companies/${e(c)}/members`, { auth: await authed() })).members;
export const setAccess = async (c: string, u: string, role: Role, perms: Perm[], title: string) => api(`/companies/${e(c)}/members/${e(u)}`, { method: 'PUT', body: { role, perms, title }, auth: await authed() });
export const removeMember = async (c: string, u: string) => api(`/companies/${e(c)}/members/${e(u)}`, { method: 'DELETE', auth: await authed() });
export const listInvites = async (c: string) => (await api<{ invites: Invite[] }>(`/companies/${e(c)}/invites`, { auth: await authed() })).invites;
export const createInvite = async (c: string, role: Role, perms: Perm[], title: string) => api<NewInvite>(`/companies/${e(c)}/invites`, { body: { role, perms, title }, auth: await authed() });
export const revokeInvite = async (c: string, id: string) => api(`/companies/${e(c)}/invites/${e(id)}`, { method: 'DELETE', auth: await authed() });
export const previewInvite = (token: string) => api<{ company: string; role: Role; perms: Perm[]; title?: string | null; by: string }>(`/invites/${e(token)}`);
export const acceptInvite = async (token: string) => api<{ company: string; name: string; role: Role; perms: Perm[] }>(`/invites/${e(token)}/accept`, { body: {}, auth: await authed() });

/** Ссылка-приглашение: …#invite=ТОКЕН. Запоминаем токен (он нужен и после входа через Google). */
export function takeInviteFromUrl(): string | null {
  if (typeof location === 'undefined') return null;
  const m = /^#invite=([\w-]+)$/.exec(location.hash);
  if (m) {
    prefs.set('pendingInvite', m[1]);
    prefs.set('tourDone', '1'); // приглашённому обучение «с нуля» не нужно
    prefs.set('news1', '1'); // и «Что нового» поверх окна приглашения тоже
    history.replaceState(null, '', location.pathname + location.search + '#team');
  }
  return prefs.get('pendingInvite');
}
export const inviteOnStart = takeInviteFromUrl();
export const clearInvite = () => prefs.del('pendingInvite');
