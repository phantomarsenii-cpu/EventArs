import { bad, HttpError, sha256 } from './util';

/** Перенос по коду: устройство кладёт бэкап, другое забирает его по коду. Один раз, 24 часа. */
const TTL = 24 * 3600e3;
const MAX = 25_000_000;   // бэкап с фото чеков бывает большим
const CHUNK = 900_000;    // строка D1 — до 2 МБ, берём с запасом
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // без похожих символов (0/O, 1/I/L)
export const normCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');

function newCode() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(b, (x) => ABC[x % ABC.length]).join('');
}

export async function putTransfer(DB: D1Database, req: Request) {
  const text = await req.text();
  if (text.length > MAX) throw new HttpError(413, 'too large');
  let o: { app?: unknown; data?: { venues?: unknown; bookings?: unknown } };
  try { o = JSON.parse(text); } catch { throw bad('invalid json'); }
  if (o?.app !== 'EventArs' || !Array.isArray(o.data?.venues) || !Array.isArray(o.data?.bookings)) throw bad('not a backup');
  const code = newCode();
  const hash = await sha256(code);
  const now = Date.now();
  const parts = Math.max(1, Math.ceil(text.length / CHUNK));
  const st: D1PreparedStatement[] = [];
  for (let i = 0; i < parts; i++)
    st.push(DB.prepare('INSERT INTO transfers (hash, part, parts, chunk, created, expires) VALUES (?,?,?,?,?,?)')
      .bind(hash, i, parts, text.slice(i * CHUNK, (i + 1) * CHUNK), now, now + TTL));
  await DB.batch(st);
  return { code: code.slice(0, 4) + '-' + code.slice(4), expires: now + TTL };
}

export async function takeTransfer(DB: D1Database, raw: string) {
  const code = normCode(raw);
  if (code.length !== 8) throw new HttpError(404, 'no transfer');
  const hash = await sha256(code);
  const r = await DB.prepare('SELECT part, parts, chunk FROM transfers WHERE hash=? AND expires>? ORDER BY part').bind(hash, Date.now())
    .all<{ part: number; parts: number; chunk: string }>();
  if (!r.results.length || r.results.length !== r.results[0].parts) throw new HttpError(404, 'no transfer');
  await DB.prepare('DELETE FROM transfers WHERE hash=?').bind(hash).run(); // одноразовый
  return new Response(r.results.map((x) => x.chunk).join(''), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
