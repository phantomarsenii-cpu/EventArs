import { step } from './funnel';
import type { Billing } from './billing';
import Dexie from 'dexie';
import { activeCompanyPref, companyDbName, db, delMeta, getMeta, isDemoId, setMeta, type Kind } from '../db/db';
import { api, ApiError, getAuth, type Auth } from './api';
import { cleanBooking, cleanVenue, cleanWait } from './backup';
import { prefs } from './prefs';
import { forgetSource, readSource } from './source';
import type { Booking, Venue, Wait } from './types';

/**
 * Синхронизация с облаком.
 * - Главная копия — на устройстве; облако — копия для других устройств и на случай потери телефона.
 * - Конфликт: побеждает более позднее изменение.
 * - Удаление приходит с другого устройства только если там явно удалили запись.
 */
interface Change { kind: Kind; id: string; data: Record<string, unknown> | null; updated: number; force?: boolean }

/** Ключи состояния синхронизации — свои у каждой компании (у своей — как раньше, без суффикса). */
const company = activeCompanyPref();
const K = { cursor: company ? 'syncCursor:' + company : 'syncCursor', at: company ? 'syncAt:' + company : 'syncAt', cal: company ? 'calOnly:' + company : 'calOnly' };
export const syncKeys = K;
/** Сервер сообщил, что доступа к компании больше нет (удалили из команды). */
export const accessLost = new EventTarget();

export type SyncState = { status: 'idle' | 'syncing' | 'ok' | 'offline' | 'expired' | 'denied'; at: number; role?: string; perms?: string[]; billing?: Billing };
export const syncEvents = new EventTarget();
let state: SyncState = { status: 'idle', at: 0 };
const setState = (s: SyncState) => { state = s; syncEvents.dispatchEvent(new Event('state')); };
export const syncState = () => state;

const BATCH = 200;
const BATCH_BYTES = 4_000_000;

let running: Promise<void> | null = null;
let again = false;

/** Синхронизировать сейчас (параллельные вызовы склеиваются). */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do { again = false; await round(); } while (again);
    } finally { running = null; }
  })();
  return running;
}

async function round() {
  const auth = await getAuth();
  if (!auth) return;
  setState({ ...state, status: 'syncing' }); // роль, права и подписка остаются прежними: иначе кнопки мигали бы на время обмена
  try {
    let cursor = await getMeta<number>(K.cursor, 0);
    let role: string | undefined, perms: string[] | undefined, billing: Billing | undefined;
    for (let guard = 0; guard < 100; guard++) {
      const out = await db.outbox.limit(BATCH).toArray();
      const changes: Change[] = [];
      let size = 0;
      for (const o of out) {
        const rec = (await (o.kind === 'venue' ? db.venues : o.kind === 'wait' ? db.waits : db.bookings).get(o.id)) as unknown as Record<string, unknown> | undefined;
        const c: Change = { kind: o.kind, id: o.id, data: rec ?? null, updated: (rec?.updatedAt as number | undefined) ?? o.at };
        size += JSON.stringify(c).length;
        if (changes.length && size > BATCH_BYTES) break;
        changes.push(c);
      }
      const sent = out.slice(0, changes.length);
      const r = await api<{ cursor: number; more: boolean; changes: Change[]; restore?: Change[]; role?: string; perms?: string[]; billing?: Billing }>('/sync', { body: { company: company || undefined, since: cursor, changes }, auth });
      role = r.role; perms = r.perms; billing = r.billing;
      // убираем из очереди только то, что не менялось, пока шёл запрос
      await db.transaction('rw', db.outbox, async () => {
        for (const o of sent) { const cur = await db.outbox.get(o.key); if (cur && cur.at === o.at) await db.outbox.delete(o.key); }
      });
      // правки, на которые у роли нет прав, сервер не принял — возвращаем серверную версию
      if (r.restore?.length) await applyRemote(r.restore.map((x) => ({ ...x, force: true })));
      await applyRemote(r.changes);
      cursor = r.cursor;
      await setMeta(K.cursor, cursor);
      if (!r.more && sent.length === out.length && out.length < BATCH) break;
    }
    // Роль сменилась на «Только календарь» (или обратно): на устройстве могли остаться полные брони и лист ожидания.
    // Стираем их и забираем всё заново — сервер пришлёт ровно то, что этой роли можно видеть.
    const cal = role === 'calendar';
    if (role && cal !== (await getMeta<boolean>(K.cal, false))) {
      await setMeta(K.cal, cal);
      if (cal) await db.transaction('rw', db.bookings, db.waits, db.outbox, async () => { await db.bookings.clear(); await db.waits.clear(); await db.outbox.clear(); });
      await setMeta(K.cursor, 0);
      again = true;
    }
    const at = Date.now();
    await setMeta(K.at, at);
    setState({ status: 'ok', at, role, perms, billing });
  } catch (e) {
    if (e instanceof ApiError && e.status === 403) {
      setState({ status: 'denied', at: state.at });
      accessLost.dispatchEvent(new Event('lost'));
    } else if (e instanceof ApiError && e.status === 401) {
      await delMeta('auth');
      setState({ status: 'expired', at: state.at });
    } else setState({ ...state, status: 'offline' });
  }
}

/** Применить изменения из облака. Более новые локальные правки не затираются. */
export async function applyRemote(changes: Change[]) {
  if (!changes.length) return;
  await db.transaction('rw', db.venues, db.bookings, db.waits, db.outbox, async () => {
    for (const c of changes) {
      if (c.kind !== 'venue' && c.kind !== 'booking' && c.kind !== 'wait') continue;
      const table = c.kind === 'venue' ? db.venues : c.kind === 'wait' ? db.waits : db.bookings;
      const key = `${c.kind}:${c.id}`;
      const pending = await db.outbox.get(key);
      if (!c.force) {
        if (pending && pending.at > c.updated) continue; // у нас новее — отправим своё
        const local = (await table.get(c.id)) as { updatedAt?: number } | undefined;
        if (local && (local.updatedAt || 0) > c.updated) continue;
      }
      if (c.data == null) await table.delete(c.id);
      else {
        const clean = c.kind === 'venue' ? cleanVenue(c.data) : c.kind === 'wait' ? cleanWait(c.data) : cleanBooking(c.data);
        if (clean && clean.id === c.id) {
          if (c.kind === 'venue') await db.venues.put({ ...(clean as Venue), updatedAt: c.updated });
          else if (c.kind === 'wait') await db.waits.put({ ...(clean as Wait), updatedAt: c.updated });
          else await db.bookings.put({ ...(clean as Booking), updatedAt: c.updated });
        }
      }
      if (pending) await db.outbox.delete(key);
    }
  });
}

/** Поставить в очередь все свои записи (при входе: загрузить данные устройства в облако). */
async function queueAll() {
  await db.transaction('rw', db.venues, db.bookings, db.waits, db.outbox, async () => {
    for (const [kind, table] of [['venue', db.venues], ['booking', db.bookings], ['wait', db.waits]] as const) {
      for (const r of (await table.toArray()) as { id: string; updatedAt?: number }[]) {
        if (isDemoId(r.id)) continue;
        const key = `${kind}:${r.id}`;
        if (!(await db.outbox.get(key))) await db.outbox.put({ key, kind, id: r.id, at: r.updatedAt || 1 });
      }
    }
  });
}

// ---------- вход ----------

export const loginOnStart = takeLoginFromUrl();

/** Перед переходом на страницу Google запоминаем одноразовое число (nonce) — защита от подмены входа. */
export function newNonce() {
  const n = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  prefs.set('loginNonce', n);
  return n;
}

/** После возврата от Google: адрес вида …#login=КОД. Забираем код до запуска приложения. */
export function takeLoginFromUrl(): { code?: string; error?: boolean } {
  if (typeof location === 'undefined') return {};
  const m = /^#login=([\w-]+)$/.exec(location.hash);
  const e = location.hash === '#loginError=1';
  if (m || e) history.replaceState(null, '', location.pathname + location.search + '#account');
  return m ? { code: m[1] } : e ? { error: true } : {};
}

/** undeleted — вход отменил запрошенное удаление аккаунта (14 дней ещё не прошли). */
export async function completeLogin(code: string): Promise<Auth & { undeleted?: boolean }> {
  const nonce = prefs.get('loginNonce') || '';
  const src = readSource();
  const r = await api<{ token: string; user: { id: string; email: string; name: string }; undeleted?: boolean; fresh?: boolean }>('/auth/exchange', { body: { code, nonce, ...(src || {}) } });
  prefs.del('loginNonce');
  forgetSource();
  const auth: Auth = { token: r.token, email: r.user.email, name: r.user.name, id: r.user.id };
  await setMeta('auth', auth);
  step('login');
  step(r.fresh ? 'new' : 'back');
  await setMeta(K.cursor, 0); // после входа забираем из облака всё
  await queueAll();
  await syncNow();
  return r.undeleted ? { ...auth, undeleted: true } : auth;
}

export async function logout() {
  const auth = await getAuth();
  await delMeta('auth');
  setState({ status: 'idle', at: 0 });
  if (auth) api('/auth/logout', { method: 'POST', body: {}, auth }).catch(() => {});
}

/** Удалить аккаунт и облачную копию (сервер удалит их через 14 дней; вход отменяет). Данные на устройстве остаются. */
export async function deleteCloud() {
  const auth = await getAuth();
  if (!auth) return;
  await api('/account', { method: 'DELETE', auth });
  await delMeta('auth');
  await db.outbox.clear();
  setState({ status: 'idle', at: 0 });
}

/** Забрать из облака всё заново (свежие правки на устройстве не затираются). */
export async function reloadFromCloud() {
  await setMeta(K.cursor, 0);
  await syncNow();
}

/** Сколько помещений и броней лежит в облаке. */
export async function cloudCounts(): Promise<{ venues: number; bookings: number } | null> {
  const auth = await getAuth();
  if (!auth) return null;
  try { return (await api<{ cloud: { venues: number; bookings: number } }>('/me' + (company ? '?company=' + encodeURIComponent(company) : ''), { auth })).cloud; } catch { return null; }
}

/** Открыть другую компанию: у каждой своя база на устройстве. Приложение перезапускается. */
export function switchCompany(id: string | null, personalId?: string) {
  if (!id || id === personalId) prefs.del('company'); else prefs.set('company', id);
  location.hash = '#calendar';
  location.reload();
}

/** Доступа к компании больше нет: убрать её копию с устройства (данные принадлежат компании) и вернуться в свою. */
export async function dropCompany(id: string) {
  if (activeCompanyPref() === id) { db.close(); prefs.del('company'); }
  await Dexie.delete(companyDbName(id)).catch(() => {});
  await delMeta('syncCursor:' + id); await delMeta('syncAt:' + id);
}
