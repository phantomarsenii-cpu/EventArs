/**
 * Синхронизация календарей через iCal (.ics).
 * Наружу: у зала секретная ссылка, в событиях только «занято» и время — без клиента, телефона и цены.
 * Внутрь: ссылки календарей Booking, Airbnb и др. Сервер сам забирает их по расписанию, приложение показывает
 * эти брони в календаре зала и учитывает при проверке пересечений.
 */
import * as teams from './teams';
import { limited } from './roles';
import { bad, HttpError, randomToken } from './util';

/** Токен ссылки: только буквы и цифры (дефис занят под вариант «-d»). */
const hexToken = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');

type Env = teams.TeamEnv & { ICAL_LOCAL?: string };

export interface Ev { u: string; s: string; e: string; t: string }

const MAX_FEEDS_VENUE = 10, MAX_FEEDS_COMPANY = 50, MAX_EVENTS = 2000, MAX_BYTES = 3_000_000;
/** Как часто забирать чужие календари. */
export const REFRESH_MS = 20 * 60_000;
const forbidden = () => new HttpError(403, 'forbidden');

async function manager(env: Env, uid: string, c: string) {
  const a = await teams.accessIn(env, uid, c);
  if (!a.perms.includes('venues')) throw forbidden();
  return a;
}

// ---------- ссылки и адреса ----------

/** Проверить адрес календаря. webcal:// — это тот же https://. Локальные адреса — только в тестах. */
export function cleanUrl(raw: unknown, env: Env): string {
  if (typeof raw !== 'string') throw bad('url');
  let s = raw.trim();
  if (/^webcals?:\/\//i.test(s)) s = 'https://' + s.replace(/^webcals?:\/\//i, '');
  if (s.length > 2000) throw bad('url');
  let u: URL;
  try { u = new URL(s); } catch { throw bad('url'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw bad('url');
  const h = u.hostname;
  const local = h === 'localhost' || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|169\.254\.)/.test(h) || h.includes(':') || h.endsWith('.local') || h.endsWith('.internal');
  if (local && env.ICAL_LOCAL !== 'on') throw bad('url');
  if (u.username || u.password) throw bad('url');
  return u.toString();
}

// ---------- разбор .ics ----------

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (s: string, n: number) => { const d = new Date(s.slice(0, 10) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return ymd(d); };

/** Значение даты из .ics: «2026-12-26» (весь день), «2026-12-26T16:00» (местное время) или «2026-12-26T15:00:00Z» (UTC). */
function icsTime(v: string, params: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v.trim());
  if (!m) return null;
  const d = `${m[1]}-${m[2]}-${m[3]}`;
  if (!m[4] || /VALUE=DATE(?!-)/i.test(params)) return d;
  return m[7] ? `${d}T${m[4]}:${m[5]}:${m[6] || '00'}Z` : `${d}T${m[4]}:${m[5]}`;
}

/** Длительность вида P1D, PT2H30M → миллисекунды. */
function duration(v: string): number {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m) return 0;
  return ((+(m[1] || 0) * 7 + +(m[2] || 0)) * 24 * 3600 + +(m[3] || 0) * 3600 + +(m[4] || 0) * 60 + +(m[5] || 0)) * 1000;
}

function plusMs(t: string, ms: number): string {
  if (t.length === 10) return addDays(t, Math.max(1, Math.round(ms / 864e5)));
  const z = t.endsWith('Z');
  const d = new Date(z ? t : t + ':00Z');
  d.setTime(d.getTime() + ms);
  const s = d.toISOString();
  return z ? s.slice(0, 19) + 'Z' : s.slice(0, 16);
}

const unesc = (s: string) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();

/** События из текста .ics. Отменённые пропускаем, берём только недавние и будущие. */
export function parseIcs(txt: string, now = Date.now()): Ev[] {
  const lines = txt.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const out: Ev[] = [];
  const from = ymd(new Date(now - 60 * 864e5)), to = ymd(new Date(now + 3 * 365 * 864e5));
  let cur: Record<string, [string, string]> | null = null, n = 0;
  for (const line of lines) {
    if (/^BEGIN:VEVENT\s*$/i.test(line)) { cur = {}; continue; }
    if (/^END:VEVENT\s*$/i.test(line)) {
      const ev = cur; cur = null;
      if (!ev || !ev.DTSTART) continue;
      if (ev.STATUS && /CANCELLED/i.test(ev.STATUS[1])) continue;
      const s = icsTime(ev.DTSTART[1], ev.DTSTART[0]);
      if (!s) continue;
      let e = ev.DTEND ? icsTime(ev.DTEND[1], ev.DTEND[0]) : null;
      if (!e) e = plusMs(s, ev.DURATION ? duration(ev.DURATION[1]) : s.length === 10 ? 864e5 : 36e5);
      if (e <= s) e = plusMs(s, s.length === 10 ? 864e5 : 36e5);
      if (e.slice(0, 10) < from || s.slice(0, 10) > to) continue;
      const u = (ev.UID ? unesc(ev.UID[1]) : '').slice(0, 200) || `${s}/${e}/${n}`;
      out.push({ u, s, e, t: ev.SUMMARY ? unesc(ev.SUMMARY[1]).slice(0, 80) : '' });
      if (++n >= MAX_EVENTS) break;
      continue;
    }
    if (!cur) continue;
    const m = /^([A-Za-z-]+)((?:;[^:]*)?):(.*)$/.exec(line);
    if (m) cur[m[1].toUpperCase()] = [m[2], m[3]];
  }
  return out;
}

/** Забрать один календарь. Ошибку записываем, старые события оставляем: сбой у площадки не должен «освобождать» даты. */
export async function fetchFeed(env: Env, f: { id: string; url: string }, now = Date.now()) {
  let error: string | null = null, events: Ev[] | null = null;
  try {
    const r = await fetch(f.url, { headers: { 'User-Agent': 'EventArs-Calendar/1.0', Accept: 'text/calendar, */*' }, redirect: 'follow', signal: AbortSignal.timeout(15_000) });
    if (!r.ok) error = 'http ' + r.status;
    else {
      const len = +(r.headers.get('content-length') || 0);
      if (len > MAX_BYTES) error = 'too big';
      else {
        const txt = await r.text();
        if (txt.length > MAX_BYTES) error = 'too big';
        else if (!/BEGIN:VCALENDAR/i.test(txt)) error = 'not ical';
        else events = parseIcs(txt, now);
      }
    }
  } catch (e) { error = (e as Error)?.name === 'TimeoutError' ? 'timeout' : 'network'; }
  if (events) await env.DB.prepare('UPDATE ical_in SET fetched=?1, ok_at=?1, error=NULL, events=?2 WHERE id=?3').bind(now, JSON.stringify(events), f.id).run();
  else await env.DB.prepare('UPDATE ical_in SET fetched=?, error=? WHERE id=?').bind(now, error, f.id).run();
  return { error, n: events?.length ?? null };
}

/** По расписанию: обновить самые давно не обновлявшиеся календари. */
export async function refreshDue(env: Env, now = Date.now(), max = 10) {
  const r = await env.DB.prepare('SELECT id, url FROM ical_in WHERE fetched<? ORDER BY fetched LIMIT ?').bind(now - REFRESH_MS, max).all<{ id: string; url: string }>();
  await Promise.all(r.results.map((f) => fetchFeed(env, f, now).catch(() => null)));
  return r.results.length;
}

// ---------- команды приложения ----------

interface InRow { id: string; venue_id: string; name: string; url: string; fetched: number; ok_at: number; error: string | null; events: string }

/** Всё про синхронизацию в компании. Ссылки (свои и чужие) видят только те, кто управляет помещениями; занятое время — все. */
export async function state(env: Env, uid: string, c: string) {
  const a = await teams.accessIn(env, uid, c);
  const mng = a.perms.includes('venues');
  const ins = (await env.DB.prepare('SELECT id, venue_id, name, url, fetched, ok_at, error, events FROM ical_in WHERE company_id=? ORDER BY created').bind(c).all<InRow>()).results;
  const outs = mng ? (await env.DB.prepare('SELECT venue_id, token, hits FROM ical_out WHERE company_id=?').bind(c).all<{ venue_id: string; token: string; hits: string }>()).results : [];
  return {
    manage: mng,
    out: outs.map((o) => ({ venue: o.venue_id, token: o.token, hits: JSON.parse(o.hits || '{}') as Record<string, number> })),
    // «Только календарь»: занятое время без названий событий (там бывают имена гостей)
    feeds: ins.map((f) => ({ id: f.id, venue: f.venue_id, name: f.name, url: mng ? f.url : '', fetched: f.fetched, okAt: f.ok_at, error: f.error,
      events: (JSON.parse(f.events) as Ev[]).map((e) => (limited(a.role) ? { ...e, t: '' } : e)) })),
  };
}

const cleanLabel = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, 60) : 'Busy');
const isId = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 100;

/** Ссылка на календарь зала: вернуть имеющуюся или сделать новую (reset — старая перестаёт работать). */
export async function makeOut(env: Env, uid: string, c: string, venue: string, b: { label?: unknown; reset?: unknown }) {
  await manager(env, uid, c);
  if (!isId(venue)) throw bad('venue');
  const label = cleanLabel(b.label);
  const old = await env.DB.prepare('SELECT token FROM ical_out WHERE company_id=? AND venue_id=?').bind(c, venue).first<{ token: string }>();
  if (old && !b.reset) {
    await env.DB.prepare('UPDATE ical_out SET label=? WHERE token=?').bind(label, old.token).run();
    return { token: old.token };
  }
  const token = hexToken();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM ical_out WHERE company_id=? AND venue_id=?').bind(c, venue),
    env.DB.prepare('INSERT INTO ical_out (token, company_id, venue_id, label, created) VALUES (?,?,?,?,?)').bind(token, c, venue, label, Date.now()),
  ]);
  return { token };
}

export async function dropOut(env: Env, uid: string, c: string, venue: string) {
  await manager(env, uid, c);
  await env.DB.prepare('DELETE FROM ical_out WHERE company_id=? AND venue_id=?').bind(c, venue).run();
  return { ok: true };
}

/** Добавить календарь другой площадки и сразу его забрать. */
export async function addFeed(env: Env, uid: string, c: string, b: { venue?: unknown; name?: unknown; url?: unknown }) {
  await manager(env, uid, c);
  if (!isId(b.venue)) throw bad('venue');
  const url = cleanUrl(b.url, env);
  const name = typeof b.name === 'string' && b.name.trim() ? b.name.trim().slice(0, 40) : new URL(url).hostname.replace(/^www\./, '').slice(0, 40);
  const cnt = await env.DB.prepare('SELECT COUNT(*) AS n, SUM(venue_id=?) AS v FROM ical_in WHERE company_id=?').bind(b.venue, c).first<{ n: number; v: number | null }>();
  if ((cnt?.n || 0) >= MAX_FEEDS_COMPANY || (cnt?.v || 0) >= MAX_FEEDS_VENUE) throw bad('too many');
  const id = 'f' + randomToken(9);
  await env.DB.prepare('INSERT INTO ical_in (id, company_id, venue_id, name, url, created) VALUES (?,?,?,?,?,?)').bind(id, c, b.venue, name, url, Date.now()).run();
  const r = await fetchFeed(env, { id, url });
  return { id, ...r };
}

export async function dropFeed(env: Env, uid: string, c: string, id: string) {
  await manager(env, uid, c);
  await env.DB.prepare('DELETE FROM ical_in WHERE id=? AND company_id=?').bind(id, c).run();
  return { ok: true };
}

/** Обновить сейчас (не чаще раза в минуту). */
export async function refreshFeed(env: Env, uid: string, c: string, id: string) {
  await teams.accessIn(env, uid, c);
  const f = await env.DB.prepare('SELECT id, url, fetched FROM ical_in WHERE id=? AND company_id=?').bind(id, c).first<{ id: string; url: string; fetched: number }>();
  if (!f) throw new HttpError(404, 'not found');
  if (Date.now() - f.fetched < 60_000) return { error: null, n: null, skipped: true };
  return fetchFeed(env, f);
}

// ---------- календарь зала для других площадок ----------

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** Строки длиннее 75 байт переносятся (так требует формат). */
function fold(line: string): string {
  const b = new TextEncoder().encode(line);
  if (b.length <= 75) return line;
  const out: string[] = [];
  let cur = '', len = 0;
  for (const ch of line) {
    const l = new TextEncoder().encode(ch).length;
    if (len + l > (out.length ? 74 : 75)) { out.push(cur); cur = ''; len = 0; }
    cur += ch; len += l;
  }
  out.push(cur);
  return out.join('\r\n ');
}
const hhmm = (s: unknown) => (typeof s === 'string' && /^\d{1,2}:\d{2}$/.test(s) ? s.padStart(5, '0') : null);
const isYmd = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const icsDate = (d: string) => d.replace(/-/g, '');
const icsLocal = (d: string, t: string) => `${icsDate(d)}T${t.replace(':', '')}00`;

/** Слот брони или внешнего события: дата начала, время, дата и время конца (местное время зала). */
interface Slot { uid: string; d: string; t: string; ed: string; et: string; z?: boolean }

/** Кто забирает календарь — по заголовку User-Agent. Сохраняем только название сервиса, без адресов. */
export function sourceOf(ua: string): string {
  if (/google/i.test(ua)) return 'Google';
  if (/airbnb/i.test(ua)) return 'Airbnb';
  if (/booking/i.test(ua)) return 'Booking.com';
  if (/vrbo|homeaway|expedia/i.test(ua)) return 'Vrbo';
  if (/microsoft|outlook|office/i.test(ua)) return 'Outlook';
  if (/iOS|iPhone|iPad|Mac ?OS|CalendarAgent|dataaccessd|CFNetwork/i.test(ua) && !/Chrome|Firefox/i.test(ua)) return 'Apple';
  if (/Mozilla/i.test(ua)) return 'browser';
  return 'other';
}

/** GET /ical/:token.ics — все занятые часы зала; /ical/:token-d.ics — целыми днями (так понимают сервисы аренды жилья). */
export async function feed(env: Env, file: string, now = Date.now(), ua = ''): Promise<Response> {
  const m = /^([a-f0-9]{48})(-d)?\.ics$/.exec(file);
  if (!m) return new Response('not found', { status: 404 });
  const o = await env.DB.prepare('SELECT company_id, venue_id, label, hits FROM ical_out WHERE token=?').bind(m[1]).first<{ company_id: string; venue_id: string; label: string; hits: string }>();
  if (!o) return new Response('not found', { status: 404 });
  // отметка «кто забирал» — не чаще раза в 5 минут на сервис
  try {
    const hits = JSON.parse(o.hits || '{}') as Record<string, number>, src = sourceOf(ua);
    if (!(now - (hits[src] || 0) < 5 * 60_000)) {
      hits[src] = now;
      await env.DB.prepare('UPDATE ical_out SET hits=? WHERE token=?').bind(JSON.stringify(hits), m[1]).run();
    }
  } catch { /* отметка не важнее самого календаря */ }
  const days = !!m[2];
  const from = ymd(new Date(now - 60 * 864e5));
  const vn = await env.DB.prepare("SELECT json_extract(data,'$.name') AS name FROM records WHERE company_id=? AND kind='venue' AND id=? AND deleted=0").bind(o.company_id, o.venue_id).first<{ name: string | null }>();
  const rows = (await env.DB.prepare(
    `SELECT id, json_extract(data,'$.date') AS d, json_extract(data,'$.endDate') AS ed, json_extract(data,'$.start') AS t, json_extract(data,'$.end') AS et
     FROM records WHERE company_id=? AND kind='booking' AND deleted=0 AND data IS NOT NULL
       AND json_extract(data,'$.venue')=? AND COALESCE(json_extract(data,'$.status'),'')<>'cancelled'
       AND COALESCE(json_extract(data,'$.endDate'), json_extract(data,'$.date'))>=? LIMIT 5000`,
  ).bind(o.company_id, o.venue_id, from).all<{ id: string; d: unknown; ed: unknown; t: unknown; et: unknown }>()).results;
  const slots: Slot[] = [];
  for (const r of rows) {
    if (!isYmd(r.d)) continue;
    const t = hhmm(r.t) || '00:00', et = hhmm(r.et) || '23:59';
    const ed = isYmd(r.ed) && r.ed >= r.d ? r.ed : et <= t ? addDays(r.d, 1) : r.d;
    slots.push({ uid: `${r.id}@eventars`, d: r.d, t, ed, et });
  }
  // занятое на других площадках тоже отдаём: так Booking узнает о брони с Airbnb через EventArs
  const ins = (await env.DB.prepare('SELECT id, events FROM ical_in WHERE company_id=? AND venue_id=?').bind(o.company_id, o.venue_id).all<{ id: string; events: string }>()).results;
  for (const f of ins) {
    for (const e of JSON.parse(f.events) as Ev[]) {
      const loc = (x: string) => (x.length === 10 ? [x, '00:00'] : [x.slice(0, 10), x.slice(11, 16)]);
      const [d, t] = loc(e.s), [ed, et] = loc(e.e);
      if (ed < from) continue;
      slots.push({ uid: `${f.id}-${e.u}@eventars`, d, t, ed, et, z: e.s.endsWith('Z') });
    }
  }
  const stamp = new Date(now).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EventArs//Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:' + esc(`EventArs · ${vn?.name || ''}`.trim()), 'X-PUBLISHED-TTL:PT15M', 'REFRESH-INTERVAL;VALUE=DURATION:PT15M'];
  for (const s of slots) {
    L.push('BEGIN:VEVENT', 'UID:' + esc(s.uid), 'DTSTAMP:' + stamp);
    if (days) {
      // весь день: конец не включается — если бронь заканчивается после полуночи, занят и последний день
      const end = s.et > '00:00' || s.ed === s.d ? addDays(s.ed, 1) : s.ed;
      L.push('DTSTART;VALUE=DATE:' + icsDate(s.d), 'DTEND;VALUE=DATE:' + icsDate(end));
    } else L.push('DTSTART:' + icsLocal(s.d, s.t) + (s.z ? 'Z' : ''), 'DTEND:' + icsLocal(s.ed, s.et) + (s.z ? 'Z' : ''));
    L.push('SUMMARY:' + esc(o.label), 'TRANSP:OPAQUE', 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return new Response(L.map(fold).join('\r\n') + '\r\n', {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=300', 'Content-Disposition': 'inline; filename="eventars.ics"', 'X-Robots-Tag': 'noindex' },
  });
}
