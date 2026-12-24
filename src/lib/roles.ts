/**
 * Роли и разрешения в компании. Тот же файл — на сервере (server/src/roles.ts): менять обе копии.
 * Роль — название (владелец, администратор, менеджер, просмотр). Что участник может — его разрешения,
 * их выбирают галочками при приглашении и меняют в любой момент. Владелец может всё.
 * Просмотр календаря и броней есть у всех участников.
 */
export type Role = 'owner' | 'admin' | 'manager' | 'viewer' | 'calendar';
export const ROLES: Role[] = ['owner', 'admin', 'manager', 'viewer', 'calendar'];
/** Роли, которые можно выдать (владелец у компании один). */
export const STAFF: Exclude<Role, 'owner'>[] = ['admin', 'manager', 'viewer', 'calendar'];
/**
 * «Только календарь» (уборщица, охрана, техник): видит, когда и какое помещение занято, — и всё.
 * Имена, телефоны, деньги, заметки, чеки клиентов сервер на устройство не отдаёт; лист ожидания — тоже. Менять ничего нельзя.
 */
export const limited = (r: Role) => r === 'calendar';
/** Поля брони, которые видит «Только календарь». */
export const CAL_FIELDS = ['id', 'venue', 'date', 'endDate', 'start', 'end', 'status', 'type', 'guests', 'updatedAt'] as const;
export function calView(rec: Record<string, unknown>): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const k of CAL_FIELDS) if (k in rec) o[k] = rec[k];
  return o;
}
/** Своё название должности участника («Уборщица», «Охрана»): до 40 знаков; пусто — null. */
export function cleanTitle(x: unknown): string | null {
  if (typeof x !== 'string') return null;
  const t = x.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return t || null;
}
export const isRole = (r: unknown): r is Role => typeof r === 'string' && (ROLES as string[]).includes(r);

export type Perm = 'create' | 'edit' | 'cancel' | 'delete' | 'venues' | 'team';
export const PERMS: Perm[] = ['create', 'edit', 'cancel', 'delete', 'venues', 'team'];
export const isPerm = (p: unknown): p is Perm => typeof p === 'string' && (PERMS as string[]).includes(p);

/** Подсказка: какие галочки ставятся при выборе роли (их можно изменить). Для старых участников без сохранённых разрешений — их права. */
export const PRESET: Record<Role, Perm[]> = {
  owner: PERMS,
  admin: ['create', 'edit', 'cancel', 'delete', 'venues', 'team'],
  manager: ['create', 'edit', 'cancel'],
  viewer: [],
  calendar: [],
};

/** Разрешения из базы (строка через запятую). null — не сохранены (участник со времён ролей) — по роли. */
export function permsOf(role: Role, stored?: string | null): Perm[] {
  if (role === 'owner') return PERMS;
  if (role === 'calendar') return [];
  if (stored == null) return PRESET[role];
  const s = stored.split(',');
  return PERMS.filter((p) => s.includes(p));
}
/** Проверить список разрешений из запроса. null — неверный формат. */
export function cleanPerms(x: unknown): Perm[] | null {
  if (!Array.isArray(x) || x.length > 20 || !x.every(isPerm)) return null;
  return PERMS.filter((p) => x.includes(p));
}
export const subset = (a: Perm[], b: Perm[]) => a.every((p) => b.includes(p));

/** Какие разрешения может выдавать участник: свои, кроме «Команда» — её выдаёт только владелец. */
export const grantablePerms = (role: Role, perms: Perm[]): Perm[] =>
  role === 'owner' ? PERMS : perms.includes('team') ? perms.filter((p) => p !== 'team') : [];

/** Может ли участник (role, perms) менять права и удалять другого (tRole, tPerms). */
export function canManage(role: Role, perms: Perm[], tRole: Role, tPerms: Perm[]): boolean {
  if (tRole === 'owner') return false;
  if (role === 'owner') return true;
  return perms.includes('team') && !tPerms.includes('team') && subset(tPerms, perms);
}

type Rec = Record<string, unknown>;
const norm = (v: unknown) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const isCancelled = (r: Rec) => r.status === 'cancelled';

/** Какие разрешения нужны, чтобы бронь old стала next (old = null — новая, next = null — удаление). */
export function bookingNeeds(old: Rec | null, next: Rec | null): Perm[] {
  if (!next) return ['delete'];
  if (!old) return ['create'];
  const need: Perm[] = [];
  if (isCancelled(old) !== isCancelled(next)) need.push('cancel');
  else if (norm(old.status) !== norm(next.status)) need.push('edit'); // ожидает ↔ подтверждена
  for (const k of new Set([...Object.keys(old), ...Object.keys(next)])) {
    if (k === 'status' || k === 'updatedAt') continue;
    if (norm(old[k]) !== norm(next[k])) { if (!need.includes('edit')) need.push('edit'); break; }
  }
  return need;
}

/** Можно ли внести изменение записи с такими разрешениями. */
export function canChange(perms: Perm[], kind: string, old: Rec | null, next: Rec | null): boolean {
  if (kind === 'venue') return perms.includes('venues');
  if (kind === 'wait') return perms.includes('create'); // лист ожидания ведут те, кто может создавать брони
  return bookingNeeds(old, next).every((p) => perms.includes(p));
}

/** Что можно делать в интерфейсе. Без входа и в своей компании — владелец. */
export function can(role: Role, perms: Perm[]) {
  const p = role === 'owner' ? PERMS : role === 'calendar' ? [] : perms;
  return {
    create: p.includes('create'),
    edit: p.includes('edit'),
    cancel: p.includes('cancel'),
    delete: p.includes('delete'),
    venues: p.includes('venues'),
    team: p.includes('team'),
    /** Восстановление из файла, «удалить всё», примеры — заменяют данные всей компании: только владелец. */
    data: role === 'owner',
    /** Видит клиентов, деньги, лист ожидания, статистику. Нет у «Только календарь». */
    clients: role !== 'calendar',
  };
}
export type Can = ReturnType<typeof can>;
