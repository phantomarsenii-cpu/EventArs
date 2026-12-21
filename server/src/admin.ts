/**
 * Админка разработчика: пользователи. Список с последним входом и объёмом данных, удаление аккаунта
 * (например, тестовых), отмена запланированного удаления, уведомление о новых пользователях.
 * Доступ проверяет вызывающий (requireAdmin) — здесь только запросы.
 */
import type * as billing from './billing';

type Env = billing.BillEnv & { DB: D1Database; APP_URL: string };
const DAY = 864e5;

const adminEmails = (env: Env) => (env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

export async function users(env: Env) {
  const r = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.created, u.delete_at,
            (SELECT max(s.used) FROM sessions s WHERE s.user_id=u.id) AS last_seen,
            (SELECT count(*) FROM companies c WHERE c.owner_id=u.id) AS owned,
            (SELECT count(*) FROM members m WHERE m.user_id=u.id AND m.role<>'owner') AS joined,
            (SELECT count(*) FROM records x JOIN companies c2 ON c2.id=x.company_id WHERE c2.owner_id=u.id AND x.kind='booking' AND x.deleted=0) AS bookings,
            (SELECT count(*) FROM records x JOIN companies c3 ON c3.id=x.company_id WHERE c3.owner_id=u.id AND x.kind='venue' AND x.deleted=0) AS venues,
            (SELECT count(*) FROM devices d WHERE d.user_id=u.id) AS devices
     FROM users u ORDER BY u.created DESC LIMIT 5000`,
  ).all<{ id: string; email: string | null; name: string | null; created: number; delete_at: number | null; last_seen: number | null; owned: number; joined: number; bookings: number; venues: number; devices: number }>();
  const admins = adminEmails(env);
  const n = await env.DB.prepare("SELECT value FROM kv WHERE key='notifyNewUsers'").first<{ value: string }>();
  return {
    notifyNew: n ? n.value !== '0' : true,
    users: r.results.map((u) => ({
      id: u.id, email: u.email || '', name: u.name || '', created: u.created, deleteAt: u.delete_at, lastSeen: u.last_seen,
      owned: u.owned, joined: u.joined, bookings: u.bookings, venues: u.venues, devices: u.devices, admin: admins.includes((u.email || '').toLowerCase()),
    })),
  };
}

/** Можно ли удалять: не себя и не другого разработчика. */
async function target(env: Env, id: string, me: string) {
  const u = await env.DB.prepare('SELECT id, email FROM users WHERE id=?').bind(id).first<{ id: string; email: string | null }>();
  if (!u) return null;
  if (u.id === me || adminEmails(env).includes((u.email || '').toLowerCase())) throw Object.assign(new Error('forbidden'), { status: 403 });
  return u;
}

/** Удаление по просьбе разработчика. now — сразу и навсегда; иначе — как «Удалить аккаунт» у пользователя: через 14 дней, вход отменяет. */
export async function remove<E extends Env>(env: E, id: string, me: string, now: boolean, purge: (env: E, uid: string) => Promise<void>) {
  const u = await target(env, id, me);
  if (!u) return { ok: true, gone: true };
  if (now) {
    await purge(env, id);
    console.log('admin: account deleted', id);
    return { ok: true, deleted: true };
  }
  const at = Date.now() + 14 * DAY;
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET delete_at=? WHERE id=?').bind(at, id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(id),
  ]);
  return { ok: true, deleteAt: at };
}

export async function undelete(env: Env, id: string) {
  await env.DB.prepare('UPDATE users SET delete_at=NULL WHERE id=?').bind(id).run();
  return { ok: true };
}

export async function setNotify(env: Env, on: boolean) {
  await env.DB.prepare("INSERT INTO kv (key, value, updated) VALUES ('notifyNewUsers', ?, ?) ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated=excluded.updated")
    .bind(on ? '1' : '0', Date.now()).run();
  return { ok: true, notifyNew: on };
}

/** Новый пользователь — push разработчику (на устройства, где у него включены уведомления). Сбой не мешает входу. */
export async function notifyNewUser(env: Env, u: { id: string; email?: string; name?: string }, now = Date.now()) {
  try {
    const admins = adminEmails(env);
    if (!admins.length || admins.includes((u.email || '').toLowerCase())) return;
    const n = await env.DB.prepare("SELECT value FROM kv WHERE key='notifyNewUsers'").first<{ value: string }>();
    if (n?.value === '0') return;
    const ids = (await env.DB.prepare(`SELECT id FROM users WHERE lower(email) IN (${admins.map(() => '?').join(',')})`).bind(...admins).all<{ id: string }>()).results;
    const total = await env.DB.prepare('SELECT count(*) AS n FROM users').first<{ n: number }>();
    const body = [u.name, u.email].filter(Boolean).join(' · ') + (total ? ` · #${total.n}` : '');
    await env.DB.batch(ids.map((a) => env.DB.prepare('INSERT OR IGNORE INTO reminders (owner, tag, at, title, body, url) VALUES (?,?,?,?,?,?)')
      .bind(a.id, 'adm:new:' + u.id, now, 'EventArs: новый пользователь', body.slice(0, 200), env.APP_URL + '#admin')));
  } catch (e) { console.error('notifyNewUser', e); }
}
