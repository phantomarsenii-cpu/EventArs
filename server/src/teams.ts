import { canManage, grantable, isRole, RANK, type Role } from './roles';
import { bad, HttpError, isStr, randomToken, sha256 } from './util';

export interface TeamEnv { DB: D1Database; APP_URL: string }
const INVITE_TTL = 7 * 864e5;

/** Роль пользователя в компании или 403. */
export async function roleIn(env: TeamEnv, uid: string, company: string): Promise<Role> {
  const m = await env.DB.prepare('SELECT role FROM members WHERE company_id=? AND user_id=?').bind(company, uid).first<{ role: string }>();
  if (!m || !isRole(m.role)) throw new HttpError(403, 'not a member');
  return m.role;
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
    `SELECT c.id, c.name, m.role, c.owner_id, u.email AS owner_email, u.name AS owner_name,
            (SELECT count(*) FROM members x WHERE x.company_id=c.id) AS members
     FROM members m JOIN companies c ON c.id=m.company_id LEFT JOIN users u ON u.id=c.owner_id
     WHERE m.user_id=? ORDER BY (c.id=?) DESC, c.created`,
  ).bind(uid, uid).all<{ id: string; name: string; role: Role; owner_id: string; owner_email: string; owner_name: string; members: number }>();
  return r.results.map((c) => ({
    id: c.id, name: c.name, role: c.role, personal: c.id === uid, members: c.members,
    owner: { email: c.owner_email || '', name: c.owner_name || '' },
  }));
}

export async function createCompany(env: TeamEnv, uid: string, name: unknown) {
  if (!isStr(name, 80)) throw bad('name');
  const id = 'c_' + randomToken(12);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO companies (id, name, owner_id, created) VALUES (?,?,?,?)').bind(id, name.trim(), uid, now),
    env.DB.prepare("INSERT INTO members (company_id, user_id, role, created) VALUES (?,?,'owner',?)").bind(id, uid, now),
  ]);
  return { id };
}

export async function renameCompany(env: TeamEnv, uid: string, company: string, name: unknown) {
  const role = await roleIn(env, uid, company);
  if (RANK[role] < RANK.admin) throw new HttpError(403, 'forbidden');
  if (!isStr(name, 80) || !name.trim()) throw bad('name');
  await env.DB.prepare('UPDATE companies SET name=? WHERE id=?').bind(name.trim(), company).run();
  return { ok: true };
}

export async function listMembers(env: TeamEnv, uid: string, company: string) {
  await roleIn(env, uid, company);
  const r = await env.DB.prepare(
    `SELECT m.user_id AS id, m.role, m.created, u.email, u.name FROM members m JOIN users u ON u.id=m.user_id
     WHERE m.company_id=? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'manager' THEN 2 ELSE 3 END, m.created`,
  ).bind(company).all<{ id: string; role: Role; created: number; email: string; name: string }>();
  return { members: r.results.map((m) => ({ ...m, me: m.id === uid })) };
}

export async function setRole(env: TeamEnv, uid: string, company: string, target: string, role: unknown) {
  const actor = await roleIn(env, uid, company);
  const cur = await roleIn(env, target, company).catch(() => { throw new HttpError(404, 'no member'); });
  if (!isRole(role) || target === uid || !canManage(actor, cur) || !grantable(actor).includes(role)) throw new HttpError(403, 'forbidden');
  await env.DB.prepare('UPDATE members SET role=? WHERE company_id=? AND user_id=?').bind(role, company, target).run();
  return { ok: true };
}

/** Удалить участника (или выйти самому — кроме владельца). */
export async function removeMember(env: TeamEnv, uid: string, company: string, target: string) {
  const actor = await roleIn(env, uid, company);
  const cur = await roleIn(env, target, company).catch(() => { throw new HttpError(404, 'no member'); });
  const self = target === uid;
  if (self ? cur === 'owner' : !canManage(actor, cur)) throw new HttpError(403, 'forbidden');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM members WHERE company_id=? AND user_id=?').bind(company, target),
    // напоминания этой компании у него больше не нужны — пересчитаются с его устройства
  ]);
  return { ok: true };
}

export async function createInvite(env: TeamEnv, uid: string, company: string, role: unknown) {
  const actor = await roleIn(env, uid, company);
  if (!isRole(role) || !grantable(actor).includes(role)) throw new HttpError(403, 'forbidden');
  const token = randomToken(24);
  const id = 'i_' + randomToken(9);
  const now = Date.now();
  await env.DB.prepare('INSERT INTO invites (id, token_hash, company_id, role, created_by, created, expires) VALUES (?,?,?,?,?,?,?)')
    .bind(id, await sha256(token), company, role, uid, now, now + INVITE_TTL).run();
  return { id, token, role, expires: now + INVITE_TTL, url: env.APP_URL + '#invite=' + token };
}

export async function listInvites(env: TeamEnv, uid: string, company: string) {
  const actor = await roleIn(env, uid, company);
  if (RANK[actor] < RANK.admin) return { invites: [] };
  const r = await env.DB.prepare('SELECT id, role, created, expires FROM invites WHERE company_id=? AND used_by IS NULL AND expires>? ORDER BY created DESC')
    .bind(company, Date.now()).all();
  return { invites: r.results };
}

export async function revokeInvite(env: TeamEnv, uid: string, company: string, id: string) {
  const actor = await roleIn(env, uid, company);
  if (RANK[actor] < RANK.admin) throw new HttpError(403, 'forbidden');
  await env.DB.prepare('DELETE FROM invites WHERE id=? AND company_id=? AND used_by IS NULL').bind(id, company).run();
  return { ok: true };
}

async function inviteByToken(env: TeamEnv, token: string) {
  if (!isStr(token, 100)) throw bad('token');
  const i = await env.DB.prepare(
    `SELECT i.id, i.company_id, i.role, i.expires, i.used_by, c.name AS company, u.name AS by_name, u.email AS by_email
     FROM invites i JOIN companies c ON c.id=i.company_id LEFT JOIN users u ON u.id=i.created_by WHERE i.token_hash=?`,
  ).bind(await sha256(token)).first<{ id: string; company_id: string; role: Role; expires: number; used_by: string | null; company: string; by_name: string; by_email: string }>();
  if (!i) throw new HttpError(404, 'invite not found');
  if (i.used_by) throw new HttpError(410, 'invite used');
  if (i.expires < Date.now()) throw new HttpError(410, 'invite expired');
  return i;
}

/** Что за приглашение (показываем до входа: компания, роль, кто пригласил). */
export async function previewInvite(env: TeamEnv, token: string) {
  const i = await inviteByToken(env, token);
  return { company: i.company, role: i.role, by: i.by_name || i.by_email || '' };
}

/** Принять приглашение: стать участником компании. Одноразовое. Роль не понижается. */
export async function acceptInvite(env: TeamEnv, uid: string, token: string) {
  const i = await inviteByToken(env, token);
  const cur = await env.DB.prepare('SELECT role FROM members WHERE company_id=? AND user_id=?').bind(i.company_id, uid).first<{ role: Role }>();
  const now = Date.now();
  const st = [env.DB.prepare('UPDATE invites SET used_by=?, used_at=? WHERE id=? AND used_by IS NULL').bind(uid, now, i.id)];
  if (!cur) st.push(env.DB.prepare('INSERT INTO members (company_id, user_id, role, created) VALUES (?,?,?,?)').bind(i.company_id, uid, i.role, now));
  else if (RANK[i.role] > RANK[cur.role]) st.push(env.DB.prepare('UPDATE members SET role=? WHERE company_id=? AND user_id=?').bind(i.role, i.company_id, uid));
  await env.DB.batch(st);
  return { company: i.company_id, name: i.company, role: cur && RANK[cur.role] >= RANK[i.role] ? cur.role : i.role };
}
