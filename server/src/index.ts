import { verifyGoogle } from './google';
import { pushEndpointOk, sendPush, type Sub } from './push';
import { bad, HttpError, isNum, isStr, randomToken, sha256 } from './util';
import { calView, canChange, limited as calOnly, PERMS } from './roles';
import { putTransfer, takeTransfer } from './transfer';
import * as teams from './teams';
import * as billing from './billing';
import * as trash from './trash';
import * as ical from './ical';
import * as admin from './admin';

export interface Env extends billing.BillEnv {
  DB: D1Database;
  APP_URL: string;
  APP_ORIGINS: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_JWKS_URL?: string; // только для тестов
  PUSH_TEST_REWRITE?: string; // только для тестов: "https://push.test/ http://127.0.0.1:8798/"
  VAPID_PUBLIC: string;
  VAPID_PRIVATE: string;
  VAPID_SUBJECT: string;
  /** Общее ограничение частоты (Cloudflare Rate Limiting, примерное — по дата-центру). */
  RL_API?: RateLimit;
  RATE_LIMIT?: string; // "off" — без ограничений (локальные тесты)
  TEST_CLEANUP?: string; // только для тестов: уборка при каждом запуске cron, а не раз в час
  ICAL_LOCAL?: string; // только для тестов: "on" — можно подключать календари с локальных адресов
}

const KINDS = new Set(['venue', 'booking', 'wait']); // wait — лист ожидания
const MAX_RECORD = 3_000_000; // одна запись (с фото чека) — до ~3 МБ
const PULL_ROWS = 200;
const PULL_BYTES = 8_000_000;
const MAX_REMINDERS = 500;
const LOGIN_TTL = 5 * 60_000;

// ---------- HTTP ----------

function cors(req: Request, env: Env): Record<string, string> {
  const o = req.headers.get('Origin') || '';
  const ok = env.APP_ORIGINS.split(',').map((s) => s.trim()).includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
  return ok
    ? {
        'Access-Control-Allow-Origin': o,
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization,Content-Type,X-Device,X-Device-Secret',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
      }
    : { Vary: 'Origin' };
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function body<T>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { throw bad('invalid json'); }
}

// ---------- сессии ----------

async function userOf(req: Request, env: Env, required: true): Promise<string>;
async function userOf(req: Request, env: Env, required: false): Promise<string | null>;
async function userOf(req: Request, env: Env, required: boolean): Promise<string | null> {
  const m = /^Bearer (.+)$/.exec(req.headers.get('Authorization') || '');
  if (!m) { if (required) throw new HttpError(401, 'no session'); return null; }
  const hash = await sha256(m[1]);
  const s = await env.DB.prepare('SELECT user_id, used FROM sessions WHERE hash=?').bind(hash).first<{ user_id: string; used: number }>();
  if (!s) throw new HttpError(401, 'session expired');
  const now = Date.now();
  if (now - s.used > 864e5) await env.DB.prepare('UPDATE sessions SET used=? WHERE hash=?').bind(now, hash).run();
  return s.user_id;
}

async function deviceOf(req: Request, env: Env) {
  const id = req.headers.get('X-Device') || '';
  const secret = req.headers.get('X-Device-Secret') || '';
  if (!id || !secret) throw new HttpError(401, 'no device');
  const d = await env.DB.prepare('SELECT * FROM devices WHERE id=?').bind(id).first<{ id: string; secret_hash: string; user_id: string | null } & Sub>();
  if (!d || d.secret_hash !== (await sha256(secret))) throw new HttpError(401, 'unknown device');
  return d;
}

// ---------- вход через Google ----------

/** Google (режим redirect) присылает сюда форму с ID-токеном. Отвечаем переходом в приложение с одноразовым кодом. */
async function googleRedirect(req: Request, env: Env): Promise<Response> {
  const back = (frag: string) => Response.redirect(env.APP_URL + '#' + frag, 303);
  try {
    const f = await req.formData();
    // кнопка приложения (OpenID Connect) присылает id_token, официальная кнопка Google — credential
    const g = await verifyGoogle(String(f.get('id_token') || f.get('credential') || ''), env.GOOGLE_CLIENT_ID, env.GOOGLE_JWKS_URL);
    const uid = await upsertUser(env, g);
    const code = randomToken(24);
    await env.DB.prepare('INSERT INTO logins (code, user_id, nonce, created) VALUES (?,?,?,?)').bind(code, uid, g.nonce || null, Date.now()).run();
    return back('login=' + code);
  } catch (e) {
    console.error('login failed', e);
    return back('loginError=1');
  }
}

async function upsertUser(env: Env, g: { sub: string; email?: string; name?: string }): Promise<string> {
  const u = await env.DB.prepare('SELECT id FROM users WHERE sub=?').bind(g.sub).first<{ id: string }>();
  if (u) {
    await env.DB.prepare('UPDATE users SET email=?, name=? WHERE id=?').bind(g.email || null, g.name || null, u.id).run();
    return u.id;
  }
  const id = 'u_' + randomToken(12);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO users (id, sub, email, name, created) VALUES (?,?,?,?,?)').bind(id, g.sub, g.email || null, g.name || null, now),
    ...teams.personalCompany(env, id, g.name || g.email || 'EventArs', now),
  ]);
  await admin.notifyNewUser(env, { id, email: g.email, name: g.name }, now);
  return id;
}

async function newSession(env: Env, uid: string) {
  const token = randomToken(32);
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (hash, user_id, created, used) VALUES (?,?,?,?)').bind(await sha256(token), uid, now, now).run();
  // вход в течение 14 дней после «Удалить аккаунт» отменяет удаление — всё остаётся на месте
  const undo = await env.DB.prepare('UPDATE users SET delete_at=NULL WHERE id=? AND delete_at IS NOT NULL RETURNING id').bind(uid).first();
  const u = await env.DB.prepare('SELECT email, name FROM users WHERE id=?').bind(uid).first<{ email: string; name: string }>();
  return { token, user: { id: uid, email: u?.email || '', name: u?.name || '' }, ...(undo ? { undeleted: true } : {}) };
}

/** Метка источника: только латиница, цифры, «_.-», до 40 знаков. Аккаунт считается новым 30 минут после создания. */
const cleanSrc = (v: unknown) => (typeof v === 'string' ? v.toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 40) : '');
const SRC_WINDOW = 30 * 60e3;

/** Приложение меняет одноразовый код на долгую сессию. nonce защищает от подмены входа. */
async function exchange(req: Request, env: Env) {
  const b = await body<{ code?: string; nonce?: string; src?: unknown; campaign?: unknown }>(req);
  if (!isStr(b.code, 100)) throw bad();
  const l = await env.DB.prepare('DELETE FROM logins WHERE code=? RETURNING user_id, nonce, created').bind(b.code).first<{ user_id: string; nonce: string | null; created: number }>();
  if (!l || Date.now() - l.created > LOGIN_TTL) throw new HttpError(401, 'code expired');
  if (!l.nonce || l.nonce !== b.nonce) throw new HttpError(401, 'nonce mismatch');
  // метка соцсети, по ссылке из которой пришли (?utm_source=…): только новому аккаунту и только один раз
  const src = cleanSrc(b.src);
  if (src) await env.DB.prepare('UPDATE users SET src=?, src_campaign=? WHERE id=? AND src IS NULL AND created>?')
    .bind(src, cleanSrc(b.campaign) || null, l.user_id, Date.now() - SRC_WINDOW).run();
  // новый аккаунт: создан только что и ещё ни разу не входил (для воронки «новые / уже были» — без данных о человеке)
  const u = await env.DB.prepare('SELECT created, (SELECT count(*) FROM sessions WHERE user_id=?1) AS n FROM users WHERE id=?1').bind(l.user_id).first<{ created: number; n: number }>();
  const fresh = !!u && u.n === 0 && Date.now() - u.created < SRC_WINDOW;
  const sess = await newSession(env, l.user_id);
  return json({ ...sess, ...(fresh && !sess.undeleted ? { fresh: true } : {}) }); // вернулся после «Удалить аккаунт» — не новый
}

// ---------- синхронизация ----------

interface Change { kind: string; id: string; data: unknown; updated: number }

/**
 * Принимает изменения с устройства и отдаёт всё новое с сервера.
 * Конфликты: побеждает более позднее изменение (updated). Ничего не удаляется без явного удаления на устройстве.
 */
async function sync(req: Request, env: Env) {
  const uid = await userOf(req, env, true);
  const b = await body<{ company?: string; since?: number; changes?: Change[] }>(req);
  const company = isStr(b.company, 100) ? b.company : uid; // без company — личная компания (старые версии приложения)
  const { role, perms: access } = await teams.accessIn(env, uid, company);
  // подписка закончилась — данные видны, но изменения не принимаются (как у «просмотра»)
  const bill = await billing.billingOf(env, company);
  const perms = billing.writable(bill) ? access : [];
  const since = isNum(b.since) && b.since >= 0 ? b.since : 0;
  const changes = Array.isArray(b.changes) ? b.changes : [];
  if (changes.length > 500) throw bad('too many changes');

  const rows: { kind: string; id: string; data: string | null; updated: number }[] = [];
  const rejected: { kind: string; id: string }[] = [];
  for (const c of changes) {
    if (!c || !KINDS.has(c.kind) || !isStr(c.id, 100) || !isNum(c.updated)) throw bad('invalid change');
    const data = c.data == null ? null : JSON.stringify(c.data);
    if (data && (data.length > MAX_RECORD || typeof c.data !== 'object' || (c.data as { id?: unknown }).id !== c.id)) throw bad('invalid record');
  }
  // Права участника: что именно меняется в брони (новая, изменение, отмена, удаление) — сравниваем с версией на сервере.
  const full = PERMS.every((p) => perms.includes(p));
  const old = new Map<string, Record<string, unknown>>();
  if (!full) {
    const ids = [...new Set(changes.filter((c) => c.kind === 'booking').map((c) => c.id))];
    for (let i = 0; i < ids.length; i += 90) {
      const part = ids.slice(i, i + 90);
      const res = await env.DB.prepare(`SELECT id, data FROM records WHERE company_id=? AND kind='booking' AND deleted=0 AND id IN (${part.map(() => '?').join(',')})`)
        .bind(company, ...part).all<{ id: string; data: string }>();
      for (const x of res.results) old.set(x.id, JSON.parse(x.data));
    }
  }
  for (const c of changes) {
    const data = c.data == null ? null : JSON.stringify(c.data);
    // недопустимое не сохраняем, а возвращаем устройству серверную версию
    if (!full && !canChange(perms, c.kind, old.get(c.id) ?? null, (c.data as Record<string, unknown> | null) ?? null)) { rejected.push({ kind: c.kind, id: c.id }); continue; }
    rows.push({ kind: c.kind, id: c.id, data, updated: Math.round(c.updated) });
  }
  if (rows.length) {
    const n = rows.length, now = Date.now();
    // Всё одной транзакцией: номера изменений (seq) выдаются без пропусков и гонок.
    const st = [env.DB.prepare('UPDATE companies SET seq = seq + ? WHERE id=?').bind(n, company)];
    rows.forEach((r, i) =>
      st.push(
        env.DB.prepare(
          // удаление: последняя версия записи остаётся в облаке ещё 14 дней (её можно восстановить), потом стирается (cleanup)
          `INSERT INTO records (company_id, kind, id, data, updated, deleted, seq, deleted_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, (SELECT seq FROM companies WHERE id=?1) - ?7, ?8)
           ON CONFLICT (company_id, kind, id) DO UPDATE SET
             data = CASE WHEN excluded.deleted=1 THEN records.data ELSE excluded.data END,
             deleted_at = CASE WHEN excluded.deleted=0 THEN NULL WHEN records.deleted=1 THEN records.deleted_at ELSE excluded.deleted_at END,
             updated=excluded.updated, deleted=excluded.deleted, seq=excluded.seq
           WHERE excluded.updated > records.updated`,
        ).bind(company, r.kind, r.id, r.data, r.updated, r.data == null ? 1 : 0, n - 1 - i, r.data == null ? now : null),
      ),
    );
    await env.DB.batch(st);
  }
  // «Только календарь»: из брони — только когда и где; лист ожидания (там клиенты) не отдаём вовсе
  const lim = calOnly(role);
  const view = (kind: string, data: unknown) => (!lim || data == null ? data : kind === 'wait' ? null : kind === 'booking' ? calView(data as Record<string, unknown>) : data);
  const restore: (Change & { force: true })[] = [];
  for (const r of rejected) {
    const x = await env.DB.prepare('SELECT data, updated, deleted FROM records WHERE company_id=? AND kind=? AND id=?').bind(company, r.kind, r.id).first<{ data: string | null; updated: number; deleted: number }>();
    restore.push({ kind: r.kind, id: r.id, data: view(r.kind, x && !x.deleted ? JSON.parse(x.data || 'null') : null), updated: x?.updated || 0, force: true });
  }
  const res = await env.DB.prepare('SELECT kind, id, data, updated, deleted, seq FROM records WHERE company_id=? AND seq>? ORDER BY seq LIMIT ?')
    .bind(company, since, PULL_ROWS)
    .all<{ kind: string; id: string; data: string | null; updated: number; deleted: number; seq: number }>();
  const out: Change[] = [];
  let cursor = since;
  let size = 0;
  let more = res.results.length === PULL_ROWS;
  for (const r of res.results) {
    size += r.data?.length || 0;
    if (out.length && size > PULL_BYTES) { more = true; break; }
    cursor = r.seq;
    if (lim && r.kind === 'wait') continue;
    out.push({ kind: r.kind, id: r.id, data: view(r.kind, r.deleted ? null : JSON.parse(r.data || 'null')), updated: r.updated });
  }
  return json({ cursor, more, changes: out, restore, role, perms: access, billing: bill });
}

// ---------- push ----------

async function register(req: Request, env: Env) {
  const uid = await userOf(req, env, false).catch(() => null);
  const b = await body<{ subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } }>(req);
  const s = b.subscription;
  if (!s || !isStr(s.endpoint, 1000) || !pushEndpointOk(s.endpoint, env.PUSH_TEST_REWRITE?.split(' ')[0]) || !isStr(s.keys?.p256dh, 200) || !isStr(s.keys?.auth, 100)) throw bad('invalid subscription');
  const secret = randomToken(24);
  const hash = await sha256(secret);
  const now = Date.now();
  const old = await env.DB.prepare('SELECT id FROM devices WHERE endpoint=?').bind(s.endpoint).first<{ id: string }>();
  const id = old?.id || 'd_' + randomToken(12);
  await env.DB.prepare(
    `INSERT INTO devices (id, secret_hash, endpoint, p256dh, auth, user_id, created, seen) VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT (id) DO UPDATE SET secret_hash=excluded.secret_hash, p256dh=excluded.p256dh, auth=excluded.auth, user_id=excluded.user_id, seen=excluded.seen`,
  ).bind(id, hash, s.endpoint, s.keys!.p256dh, s.keys!.auth, uid, now, now).run();
  return json({ device: id, secret });
}

interface Item { tag: string; at: number; title: string; body: string; url: string }

/** Устройство присылает расписание напоминаний (уже с текстом на языке пользователя). */
async function schedule(req: Request, env: Env) {
  const d = await deviceOf(req, env);
  const uid = await userOf(req, env, false).catch(() => null);
  const b = await body<{ items?: Item[] }>(req);
  const items = Array.isArray(b.items) ? b.items.slice(0, MAX_REMINDERS) : [];
  for (const x of items) {
    if (!isStr(x?.tag, 200) || !isNum(x.at) || !isStr(x.title, 300) || typeof x.body !== 'string' || x.body.length > 1000 || !isStr(x.url, 200)) throw bad('invalid item');
  }
  const owner = uid || d.id;
  const st: D1PreparedStatement[] = [];
  if (d.user_id !== uid) {
    // вход/выход из аккаунта на этом устройстве: старое расписание устройства больше не нужно
    st.push(env.DB.prepare('UPDATE devices SET user_id=? WHERE id=?').bind(uid, d.id));
    st.push(env.DB.prepare('DELETE FROM reminders WHERE owner=?').bind(d.id));
  }
  st.push(env.DB.prepare('UPDATE devices SET seen=? WHERE id=?').bind(Date.now(), d.id));
  st.push(env.DB.prepare("DELETE FROM reminders WHERE owner=? AND sent=0 AND tag NOT LIKE 'adm:%'").bind(owner)); // уведомления админки не трогаем
  for (const x of items) {
    st.push(env.DB.prepare('INSERT OR IGNORE INTO reminders (owner, tag, at, title, body, url) VALUES (?,?,?,?,?,?)').bind(owner, x.tag, Math.round(x.at), x.title, x.body, x.url));
  }
  await env.DB.batch(st);
  return json({ ok: true, count: items.length });
}

async function unregister(req: Request, env: Env) {
  const d = await deviceOf(req, env);
  await env.DB.batch([env.DB.prepare('DELETE FROM reminders WHERE owner=?').bind(d.id), env.DB.prepare('DELETE FROM devices WHERE id=?').bind(d.id)]);
  return json({ ok: true });
}

async function testPush(req: Request, env: Env) {
  const d = await deviceOf(req, env);
  const b = await body<{ title?: string; body?: string }>(req);
  const status = await sendPush(env, d, { title: String(b.title || 'EventArs').slice(0, 300), body: String(b.body || '').slice(0, 1000), tag: 'test', url: '#settings' }, 600);
  return json({ ok: status >= 200 && status < 300, status });
}

/** Каждую минуту: отправить наступившие напоминания. */
export async function deliverDue(env: Env, now = Date.now()) {
  const due = await env.DB.prepare('SELECT owner, tag, title, body, url FROM reminders WHERE sent=0 AND at<=? AND at>? ORDER BY at LIMIT 200')
    .bind(now, now - 12 * 36e5)
    .all<{ owner: string; tag: string; title: string; body: string; url: string }>();
  let sent = 0;
  const devCache = new Map<string, (Sub & { id: string })[]>();
  for (const r of due.results) {
    // сначала отмечаем — повторно не уйдёт даже при сбое
    await env.DB.prepare('UPDATE reminders SET sent=1 WHERE owner=? AND tag=?').bind(r.owner, r.tag).run();
    let devs = devCache.get(r.owner);
    if (!devs) {
      devs = (await env.DB.prepare('SELECT id, endpoint, p256dh, auth FROM devices WHERE user_id=?1 OR (id=?1 AND user_id IS NULL)').bind(r.owner).all<Sub & { id: string }>()).results;
      devCache.set(r.owner, devs);
    }
    for (const d of devs) {
      try {
        const st = await sendPush(env, d, { title: r.title, body: r.body, tag: r.tag, url: r.url });
        if (st === 404 || st === 410) await env.DB.prepare('DELETE FROM devices WHERE id=?').bind(d.id).run(); // подписка больше не действует
        else if (st < 300) sent++;
        else console.warn('push status', st);
      } catch (e) { console.error('push failed', e); }
    }
  }
  return sent;
}

async function cleanup(env: Env, now = Date.now()) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM reminders WHERE at<?').bind(now - 14 * 864e5),
    env.DB.prepare('DELETE FROM logins WHERE created<?').bind(now - 2 * LOGIN_TTL),
    env.DB.prepare('DELETE FROM sessions WHERE used<?').bind(now - 400 * 864e5),
    env.DB.prepare('DELETE FROM transfers WHERE expires<?').bind(now),
    env.DB.prepare('DELETE FROM webhook_events WHERE received<?').bind(now - 30 * 864e5),
    // удалённое старше 14 дней стирается окончательно (метка удаления остаётся — для синхронизации устройств)
    env.DB.prepare('UPDATE records SET data=NULL WHERE deleted=1 AND data IS NOT NULL AND deleted_at<?').bind(now - trash.KEEP_MS),
    env.DB.prepare('DELETE FROM rate_limits WHERE win<?').bind(Math.floor(now / STRICT_WIN) - 1),
  ]);
  const due = await env.DB.prepare('SELECT id FROM users WHERE delete_at IS NOT NULL AND delete_at<? LIMIT 20').bind(now).all<{ id: string }>();
  for (const u of due.results) await purgeAccount(env, u.id);
}

// ---------- аккаунт ----------

async function me(req: Request, env: Env) {
  const uid = await userOf(req, env, true);
  const company = new URL(req.url).searchParams.get('company') || uid;
  await teams.roleIn(env, uid, company);
  const u = await env.DB.prepare('SELECT id, email, name FROM users WHERE id=?').bind(uid).first();
  const c = await env.DB.prepare('SELECT kind, count(*) AS n FROM records WHERE company_id=? AND deleted=0 GROUP BY kind').bind(company).all<{ kind: string; n: number }>();
  const counts = Object.fromEntries(c.results.map((r) => [r.kind, r.n]));
  return json({ user: u, cloud: { venues: counts.venue || 0, bookings: counts.booking || 0 }, ...((await billing.isAdmin(env, uid)) ? { admin: true } : {}) });
}
async function logout(req: Request, env: Env) {
  const m = /^Bearer (.+)$/.exec(req.headers.get('Authorization') || '');
  if (m) await env.DB.prepare('DELETE FROM sessions WHERE hash=?').bind(await sha256(m[1])).run();
  return json({ ok: true });
}
/**
 * «Удалить аккаунт»: сразу — выход на всех устройствах и без уведомлений; сами данные удаляются через 14 дней
 * (cleanup → purgeAccount). Если телефоном воспользовался посторонний, владелец просто входит снова — удаление отменяется.
 */
async function deleteAccount(req: Request, env: Env) {
  const uid = await userOf(req, env, true);
  const at = Date.now() + trash.KEEP_MS;
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET delete_at=? WHERE id=?').bind(at, uid),
    env.DB.prepare('DELETE FROM reminders WHERE owner=?').bind(uid),
    env.DB.prepare('UPDATE devices SET user_id=NULL WHERE user_id=?').bind(uid),
    env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(uid),
    env.DB.prepare('DELETE FROM logins WHERE user_id=?').bind(uid),
  ]);
  return json({ ok: true, deleteAt: at });
}

/** Окончательное удаление аккаунта и его компаний из облака (на устройствах данные остаются). */
async function purgeAccount(env: Env, uid: string) {
  // компании, где он владелец, удаляются целиком (с данными и участниками); из чужих он просто выходит
  const owned = (await env.DB.prepare('SELECT id FROM companies WHERE owner_id=?').bind(uid).all<{ id: string }>()).results.map((c) => c.id);
  const st: D1PreparedStatement[] = [];
  for (const c of owned) {
    st.push(env.DB.prepare('DELETE FROM records WHERE company_id=?').bind(c));
    st.push(env.DB.prepare('DELETE FROM members WHERE company_id=?').bind(c));
    st.push(env.DB.prepare('DELETE FROM invites WHERE company_id=?').bind(c));
    st.push(env.DB.prepare('DELETE FROM ical_out WHERE company_id=?').bind(c));
    st.push(env.DB.prepare('DELETE FROM ical_in WHERE company_id=?').bind(c));
    st.push(env.DB.prepare('DELETE FROM companies WHERE id=?').bind(c));
  }
  st.push(
    env.DB.prepare('DELETE FROM members WHERE user_id=?').bind(uid),
    env.DB.prepare('DELETE FROM reminders WHERE owner=?').bind(uid),
    env.DB.prepare('DELETE FROM announcement_reads WHERE user_id=?').bind(uid),
    env.DB.prepare('UPDATE devices SET user_id=NULL WHERE user_id=?').bind(uid),
    env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(uid),
    env.DB.prepare('DELETE FROM logins WHERE user_id=?').bind(uid),
    env.DB.prepare('DELETE FROM users WHERE id=?').bind(uid),
  );
  await env.DB.batch(st);
}

// ---------- маршруты ----------

async function route(req: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(req.url);
  const k = `${req.method} ${pathname}`;
  switch (k) {
    case 'GET /':
    case 'GET /health': return json({ ok: true, app: 'EventArs' });
    case 'GET /config': return json({ googleClientId: env.GOOGLE_CLIENT_ID, vapidPublic: env.VAPID_PUBLIC });
    case 'POST /auth/google': return googleRedirect(req, env);
    case 'POST /auth/exchange': return exchange(req, env);
    case 'GET /me': return me(req, env);
    case 'POST /auth/logout': return logout(req, env);
    case 'DELETE /account': return deleteAccount(req, env);
    case 'POST /sync': return sync(req, env);
    case 'POST /transfer': return json(await putTransfer(env.DB, req));
    case 'POST /push/register': return register(req, env);
    case 'PUT /push/schedule': return schedule(req, env);
    case 'DELETE /push': return unregister(req, env);
    case 'POST /push/test': return testPush(req, env);
    case 'GET /billing/plans': return json({ enabled: billing.on(env), plans: billing.on(env) ? await billing.plans(env) : [] });
    case 'POST /billing/polar': return json(await billing.webhook(req, env));
  }
  if (k === 'GET /announcements') return json(await admin.forUser(env, await userOf(req, env, true)));
  if (k === 'POST /announcements/read') return json(await admin.markRead(env, await userOf(req, env, true), (await body<{ ids?: unknown }>(req)).ids));
  // команды: /companies, /companies/:id[/members[/:uid]|/invites[/:id]], /invites/:token[/accept]
  const p = pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (p[0] === 'transfer' && p[1] && p.length === 2 && req.method === 'GET') return takeTransfer(env.DB, p[1]);
  if (p[0] === 'ical' && p.length === 2 && (req.method === 'GET' || req.method === 'HEAD')) return ical.feed(env, p[1], Date.now(), req.headers.get('User-Agent') || '');
  if (p[0] === 'invites' && p[1]) {
    if (req.method === 'GET' && p.length === 2) return json(await teams.previewInvite(env, p[1]));
    if (req.method === 'POST' && p[2] === 'accept') return json(await teams.acceptInvite(env, await userOf(req, env, true), p[1]));
  }
  if (p[0] === 'companies') {
    const uid = await userOf(req, env, true);
    const c = p[1];
    if (!c) {
      if (req.method === 'GET') return json({ companies: await teams.listCompanies(env, uid) });
      if (req.method === 'POST') return json(await teams.createCompany(env, uid, (await body<{ name?: string }>(req)).name));
    } else if (p.length === 2 && req.method === 'PUT') {
      const b = await body<{ name?: string; currency?: string | null }>(req);
      if (b.currency !== undefined) await teams.setCurrency(env, uid, c, b.currency);
      if (b.name !== undefined || b.currency === undefined) await teams.renameCompany(env, uid, c, b.name);
      return json({ ok: true });
    }
    else if (p.length === 3 && p[2] === 'checkout' && req.method === 'POST') return json(await billing.checkout(env, uid, c, (await body<{ plan?: string }>(req)).plan));
    else if (p.length === 3 && p[2] === 'portal' && req.method === 'POST') return json(await billing.portal(env, uid, c));
    else if (p.length === 3 && p[2] === 'trash' && req.method === 'GET') return json(await trash.list(env, uid, c));
    else if (p.length === 4 && p[2] === 'trash' && p[3] === 'restore' && req.method === 'POST') return json(await trash.restore(env, uid, c, (await body<{ keys?: unknown }>(req)).keys));
    else if (p.length === 3 && p[2] === 'billing' && req.method === 'GET') { await teams.accessIn(env, uid, c); return json(await billing.billingOf(env, c)); }
    else if (p[2] === 'ical') {
      if (p.length === 3 && req.method === 'GET') return json(await ical.state(env, uid, c));
      if (p.length === 5 && p[3] === 'out' && req.method === 'PUT') return json(await ical.makeOut(env, uid, c, p[4], await body(req)));
      if (p.length === 5 && p[3] === 'out' && req.method === 'DELETE') return json(await ical.dropOut(env, uid, c, p[4]));
      if (p.length === 4 && p[3] === 'feeds' && req.method === 'POST') return json(await ical.addFeed(env, uid, c, await body(req)));
      if (p.length === 5 && p[3] === 'feeds' && req.method === 'DELETE') return json(await ical.dropFeed(env, uid, c, p[4]));
      if (p.length === 6 && p[3] === 'feeds' && p[5] === 'refresh' && req.method === 'POST') return json(await ical.refreshFeed(env, uid, c, p[4]));
    }
    else if (p[2] === 'members') {
      if (p.length === 3 && req.method === 'GET') return json(await teams.listMembers(env, uid, c));
      if (p.length === 4 && req.method === 'PUT') { const b = await body<{ role?: string; perms?: unknown; title?: unknown }>(req); return json(await teams.setAccess(env, uid, c, p[3], b.role, b.perms, b.title)); }
      if (p.length === 4 && req.method === 'DELETE') return json(await teams.removeMember(env, uid, c, p[3]));
    } else if (p[2] === 'invites') {
      if (p.length === 3 && req.method === 'GET') return json(await teams.listInvites(env, uid, c));
      if (p.length === 3 && req.method === 'POST') { const b = await body<{ role?: string; perms?: unknown; title?: unknown }>(req); return json(await teams.createInvite(env, uid, c, b.role, b.perms, b.title)); }
      if (p.length === 4 && req.method === 'DELETE') return json(await teams.revokeInvite(env, uid, c, p[3]));
    }
  }
  // админка разработчика: только для ADMIN_EMAILS, остальным — 404
  if (p[0] === 'admin') {
    const uid = await userOf(req, env, true);
    await billing.requireAdmin(env, uid);
    if (k === 'GET /admin/overview') return json(await billing.adminOverview(env));
    if (k === 'GET /admin/payments') {
      const q = new URL(req.url).searchParams;
      return json(await billing.adminPayments(env, Number(q.get('from')) || 0, Number(q.get('to')) || Date.now() + 864e5));
    }
    if (k === 'PUT /admin/settings') return json(await billing.adminSettings(env, await body(req)));
    if (p[1] === 'companies' && p[2] && p[3] === 'extend' && req.method === 'POST') return json(await billing.adminExtend(env, p[2], await body(req), uid));
    if (p[1] === 'companies' && p[2] && p[3] === 'revoke' && req.method === 'POST') return json(await billing.adminRevoke(env, p[2], await body(req), uid));
    if (p[1] === 'companies' && p[2] && p[3] === 'history' && req.method === 'GET') return json(await billing.adminHistory(env, p[2]));
    if (p[1] === 'actions' && p[2] && p[3] === 'undo' && req.method === 'POST') return json(await billing.adminUndo(env, p[2]));
    if (k === 'GET /admin/stats') return json(await billing.adminStats(env));
    if (k === 'GET /admin/users') return json(await admin.users(env));
    if (k === 'GET /admin/announcements') return json(await admin.announcements(env));
    if (k === 'POST /admin/announcements') {
      try { return json(await admin.announce(env, uid, await body(req))); } catch (e) { if ((e as { status?: number }).status === 400) throw bad('texts'); throw e; }
    }
    if (p[1] === 'announcements' && p[2] && p.length === 3 && req.method === 'PUT') return json(await admin.setAnnActive(env, p[2], !!(await body<{ active?: boolean }>(req)).active));
    if (k === 'PUT /admin/notify') return json(await admin.setNotify(env, !!(await body<{ on?: boolean }>(req)).on));
    if (p[1] === 'users' && p[2] && p.length === 4 && req.method === 'POST') {
      try {
        if (p[3] === 'delete') return json(await admin.remove(env, p[2], uid, !!(await body<{ now?: boolean }>(req)).now, purgeAccount));
        if (p[3] === 'undelete') return json(await admin.undelete(env, p[2]));
      } catch (e) { if ((e as { status?: number }).status === 403) throw new HttpError(403, 'forbidden'); throw e; }
    }
  }
  return json({ error: 'not found' }, 404);
}

/** Запросы, которые подбирают перебором или которыми засоряют базу: вход, коды переноса, приглашения, новые компании. */
const STRICT = /^(POST \/auth\/|POST \/transfer$|GET \/transfer\/|GET \/invites\/|POST \/invites\/|POST \/push\/register$|POST \/companies$|DELETE \/account$)/;

/** Окно и лимит точного счётчика (D1) для чувствительных запросов: 100 за 10 минут с одного IP. */
const STRICT_WIN = 10 * 60_000, STRICT_MAX = 100;

/**
 * Ограничение частоты по IP. Чувствительные запросы — точный счётчик в базе (сначала чтение: после превышения
 * в базу больше не пишем). Остальные — общий лимит Cloudflare (300 в минуту, примерный, по дата-центру).
 */
async function limited(req: Request, env: Env, now = Date.now()): Promise<boolean> {
  if (env.RATE_LIMIT === 'off') return false;
  const ip = req.headers.get('CF-Connecting-IP') || 'local';
  try {
    if (STRICT.test(`${req.method} ${new URL(req.url).pathname}`)) {
      const win = Math.floor(now / STRICT_WIN);
      const r = await env.DB.prepare('SELECT win, n FROM rate_limits WHERE key=?').bind(ip).first<{ win: number; n: number }>();
      if (r && r.win === win && r.n >= STRICT_MAX) return true;
      await env.DB.prepare('INSERT INTO rate_limits (key, win, n) VALUES (?1, ?2, 1) ON CONFLICT (key) DO UPDATE SET n = CASE WHEN win = ?2 THEN n + 1 ELSE 1 END, win = ?2')
        .bind(ip, win).run();
      return false;
    }
    return env.RL_API ? !(await env.RL_API.limit({ key: ip })).success : false;
  } catch { return false; } // сбой счётчика не должен ломать приложение
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const h = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    let res: Response;
    try {
      if (await limited(req, env)) {
        // вход приходит переходом со страницы Google — возвращаем в приложение с ошибкой входа, а не текстом
        if (new URL(req.url).pathname === '/auth/google') return Response.redirect(env.APP_URL + '#loginError=1', 303);
        res = new Response(JSON.stringify({ error: 'too many requests' }), { status: 429, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': '60' } });
      } else res = await route(req, env);
    } catch (e) {
      if (e instanceof HttpError) res = json({ error: e.message }, e.status);
      else { console.error(e); res = json({ error: 'server error' }, 500); }
    }
    if (res.status >= 300 && res.status < 400) return res; // redirect — без CORS
    const out = new Response(res.body, res);
    for (const [a, b] of Object.entries(h)) out.headers.set(a, b);
    return out;
  },
  async scheduled(_c: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil((async () => {
      await deliverDue(env);
      await ical.refreshDue(env).catch((e) => console.error('ical', e));
      if (new Date().getMinutes() === 0 || env.TEST_CLEANUP) await cleanup(env);
    })());
  },
} satisfies ExportedHandler<Env>;
