import { canManage, cleanPerms, cleanTitle, grantablePerms, isRole, permsOf, PRESET, STAFF, subset, type Perm, type Role } from './roles';
import { bad, HttpError, isStr, randomToken, sha256 } from './util';
import { billingOf } from './billing';

export interface TeamEnv { DB: D1Database; APP_URL: string; BILLING?: string; TRIAL_DAYS?: string }
export interface Access { role: Role; perms: Perm[] }
const INVITE_TTL = 7 * 864e5;
const forbidden = () => new HttpError(403, 'forbidden');
const isStaff = (r: unknown): r is Exclude<Role, 'owner'> => typeof r === 'string' && (STAFF as string[]).includes(r);

/** Роль и разрешения пользователя в компании или 403. */
export async function accessIn(env: TeamEnv, uid: string, company: string): Promise<Access> {
  const m = await env.DB.prepare('SELECT role, perms FROM members WHERE company_id=? AND user_id=?').bind(company, uid).first<{ role: string; perms: string | null }>();
  if (!m || !isRole(m.role)) throw new HttpError(403, 'not a member');
  return { role: m.role, perms: permsOf(m.role, m.perms) };
}
export const roleIn = async (env: TeamEnv, uid: string, company: string) => (await accessIn(env, uid, company)).role;

/** Разрешения из запроса: не указаны (старая версия приложения) — по роли; лишние (которых нельзя выдать) — 403. */
function wantedPerms(actor: Access, role: Role, raw: unknown): Perm[] {
  const can = grantablePerms(actor.role, actor.perms);
  if (role === 'calendar') return []; // только смотреть календарь — галочек нет
  if (raw === undefined) return PRESET[role].filter((p) => can.includes(p));
  const p = cleanPerms(raw);
  if (!p) throw bad('perms');
  if (!subset(p, can)) throw forbidden();
  return p;
}

/** Личная компания пользователя (id = id пользователя). Создаётся при первом входе. */
export function personalCompany(env: TeamEnv, uid: string, name: string, now = Date.now()) {
  return [
    env.DB.prepare('INSERT OR IGNORE INTO companies (id, name, owner_id, created) VALUES (?,?,?,?)').bind(uid, name || 'EventArs', uid, now),
    env.DB.prepare("INSERT OR IGNORE INTO members (company_id, user_id, role, created) VALUES (?,?,'owner',?)").bind(uid, uid, now),
  ];
}

export async function listCompanies(env: TeamEnv, uid: string) {
  const r = await env.DB.prepare(
    `SELECT c.id, c.name, c.currency, m.role, m.perms, m.title, c.owner_id, u.email AS owner_email, u.name AS owner_name,
            (SELECT count(*) FROM members x WHERE x.company_id=c.id) AS members
     FROM members m JOIN companies c ON c.id=m.company_id LEFT JOIN users u ON u.id=c.owner_id
     WHERE m.user_id=? ORDER BY (c.id=?) DESC, c.created`,
  ).bind(uid, uid).all<{ id: string; name: string; currency: string | null; role: Role; perms: string | null; title: string | null; owner_id: string; owner_email: string; owner_name: string; members: number }>();
  const bill = await Promise.all(r.results.map((c) => billingOf(env, c.id)));
  return r.results.map((c, i) => ({
    id: c.id, name: c.name, currency: c.currency || null, role: c.role, perms: permsOf(c.role, c.perms), title: c.title || null, personal: c.id === uid, members: c.members,
    owner: { email: c.owner_email || '', name: c.owner_name || '' }, billing: bill[i],
  }));
}

/** Сколько компаний может создать один аккаунт (с запасом для сетей залов). */
export const MAX_OWNED = 20;

export async function createCompany(env: TeamEnv, uid: string, name: unknown) {
  if (!isStr(name, 80) || !name.trim()) throw bad('name');
  // защита от злоупотреблений: компаний-владений у одного аккаунта не больше MAX_OWNED
  const n = await env.DB.prepare('SELECT count(*) AS n FROM companies WHERE owner_id=?').bind(uid).first<{ n: number }>();
  if ((n?.n ?? 0) >= MAX_OWNED) throw new HttpError(429, 'too many companies');
  const id = 'c_' + randomToken(12);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO companies (id, name, owner_id, created) VALUES (?,?,?,?)').bind(id, name.trim(), uid, now),
    env.DB.prepare("INSERT INTO members (company_id, user_id, role, created) VALUES (?,?,'owner',?)").bind(id, uid, now),
  ]);
  return { id };
}

export async function renameCompany(env: TeamEnv, uid: string, company: string, name: unknown) {
  const a = await accessIn(env, uid, company);
  if (!a.perms.includes('team')) throw forbidden();
  if (!isStr(name, 80) || !name.trim()) throw bad('name');
  await env.DB.prepare('UPDATE companies SET name=? WHERE id=?').bind(name.trim(), company).run();
  return { ok: true };
}

/** Валюта компании для всей команды: код ISO 4217 или null (по региону устройства). */
export async function setCurrency(env: TeamEnv, uid: string, company: string, currency: unknown) {
  const a = await accessIn(env, uid, company);
  if (!a.perms.includes('team')) throw forbidden();
  if (currency !== null && !(typeof currency === 'string' && /^[A-Z]{3}$/.test(currency))) throw bad('currency');
  await env.DB.prepare('UPDATE companies SET currency=? WHERE id=?').bind(currency, company).run();
  return { ok: true };
}

export async function listMembers(env: TeamEnv, uid: string, company: string) {
  await accessIn(env, uid, company);
  const r = await env.DB.prepare(
    `SELECT m.user_id AS id, m.role, m.perms, m.title, m.created, u.email, u.name FROM members m JOIN users u ON u.id=m.user_id
     WHERE m.company_id=? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'manager' THEN 2 WHEN 'viewer' THEN 3 ELSE 4 END, m.created`,
  ).bind(company).all<{ id: string; role: Role; perms: string | null; title: string | null; created: number; email: string; name: string }>();
  return { members: r.results.map((m) => ({ ...m, perms: permsOf(m.role, m.perms), me: m.id === uid })) };
}

/** Изменить роль и разрешения участника. Действует сразу: сервер проверяет права при каждой синхронизации. */
export async function setAccess(env: TeamEnv, uid: string, company: string, target: string, role: unknown, perms: unknown, title?: unknown) {
  const actor = await accessIn(env, uid, company);
  const cur = await accessIn(env, target, company).catch(() => { throw new HttpError(404, 'no member'); });
  if (!isStaff(role) || target === uid || !canManage(actor.role, actor.perms, cur.role, cur.perms)) throw forbidden();
  const p = wantedPerms(actor, role, perms);
  // должность: не передали (старое приложение) — остаётся прежней
  if (title === undefined) await env.DB.prepare('UPDATE members SET role=?, perms=? WHERE company_id=? AND user_id=?').bind(role, p.join(','), company, target).run();
  else await env.DB.prepare('UPDATE members SET role=?, perms=?, title=? WHERE company_id=? AND user_id=?').bind(role, p.join(','), cleanTitle(title), company, target).run();
  return { ok: true, role, perms: p, ...(title === undefined ? {} : { title: cleanTitle(title) }) };
}

/** Удалить участника (или выйти самому — кроме владельца). Доступ пропадает сразу. */
export async function removeMember(env: TeamEnv, uid: string, company: string, target: string) {
  const actor = await accessIn(env, uid, company);
  const cur = await accessIn(env, target, company).catch(() => { throw new HttpError(404, 'no member'); });
  const self = target === uid;
  if (self ? cur.role === 'owner' : !canManage(actor.role, actor.perms, cur.role, cur.perms)) throw forbidden();
  await env.DB.prepare('DELETE FROM members WHERE company_id=? AND user_id=?').bind(company, target).run();
  return { ok: true };
}

export async function createInvite(env: TeamEnv, uid: string, company: string, role: unknown, perms: unknown, title?: unknown) {
  const actor = await accessIn(env, uid, company);
  if (!actor.perms.includes('team') || !isStaff(role)) throw forbidden();
  const p = wantedPerms(actor, role, perms);
  const token = randomToken(24);
  const id = 'i_' + randomToken(9);
  const now = Date.now();
  const ti = cleanTitle(title);
  await env.DB.prepare('INSERT INTO invites (id, token_hash, company_id, role, perms, title, created_by, created, expires) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(id, await sha256(token), company, role, p.join(','), ti, uid, now, now + INVITE_TTL).run();
  return { id, token, role, perms: p, title: ti, created: now, expires: now + INVITE_TTL, url: env.APP_URL + '#invite=' + token };
}

export async function listInvites(env: TeamEnv, uid: string, company: string) {
  const actor = await accessIn(env, uid, company);
  if (!actor.perms.includes('team')) return { invites: [] };
  const r = await env.DB.prepare('SELECT id, role, perms, title, created, expires FROM invites WHERE company_id=? AND used_by IS NULL AND expires>? ORDER BY created DESC')
    .bind(company, Date.now()).all<{ id: string; role: Role; perms: string | null; title: string | null; created: number; expires: number }>();
  return { invites: r.results.map((i) => ({ ...i, perms: permsOf(i.role, i.perms) })) };
}

export async function revokeInvite(env: TeamEnv, uid: string, company: string, id: string) {
  const actor = await accessIn(env, uid, company);
  if (!actor.perms.includes('team')) throw forbidden();
  await env.DB.prepare('DELETE FROM invites WHERE id=? AND company_id=? AND used_by IS NULL').bind(id, company).run();
  return { ok: true };
}

async function inviteByToken(env: TeamEnv, token: string) {
  if (!isStr(token, 100)) throw bad('token');
  const i = await env.DB.prepare(
    `SELECT i.id, i.company_id, i.role, i.perms, i.title, i.expires, i.used_by, c.name AS company, u.name AS by_name, u.email AS by_email
     FROM invites i JOIN companies c ON c.id=i.company_id LEFT JOIN users u ON u.id=i.created_by WHERE i.token_hash=?`,
  ).bind(await sha256(token)).first<{ id: string; company_id: string; role: Role; perms: string | null; title: string | null; expires: number; used_by: string | null; company: string; by_name: string; by_email: string }>();
  if (!i) throw new HttpError(404, 'invite not found');
  if (i.used_by) throw new HttpError(410, 'invite used');
  if (i.expires < Date.now()) throw new HttpError(410, 'invite expired');
  return i;
}

/** Что за приглашение (показываем до входа: компания, роль, разрешения, кто пригласил). */
export async function previewInvite(env: TeamEnv, token: string) {
  const i = await inviteByToken(env, token);
  return { company: i.company, role: i.role, perms: permsOf(i.role, i.perms), title: i.title, by: i.by_name || i.by_email || '' };
}

/** Принять приглашение: стать участником компании. Одноразовое. Если уже участник — права не меняются. */
export async function acceptInvite(env: TeamEnv, uid: string, token: string) {
  const i = await inviteByToken(env, token);
  const cur = await env.DB.prepare('SELECT role, perms FROM members WHERE company_id=? AND user_id=?').bind(i.company_id, uid).first<{ role: Role; perms: string | null }>();
  const now = Date.now();
  const perms = permsOf(i.role, i.perms);
  const st = [env.DB.prepare('UPDATE invites SET used_by=?, used_at=? WHERE id=? AND used_by IS NULL').bind(uid, now, i.id)];
  if (!cur) st.push(env.DB.prepare('INSERT INTO members (company_id, user_id, role, perms, title, created) VALUES (?,?,?,?,?,?)').bind(i.company_id, uid, i.role, perms.join(','), i.title, now));
  await env.DB.batch(st);
  return cur
    ? { company: i.company_id, name: i.company, role: cur.role, perms: permsOf(cur.role, cur.perms) }
    : { company: i.company_id, name: i.company, role: i.role, perms };
}
