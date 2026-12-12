import * as teams from './teams';
import * as billing from './billing';
import { bad, HttpError } from './util';
import type { Perm } from './roles';

/** Сколько удалённое хранится в облаке и сколько ждёт удаление аккаунта. */
export const KEEP_DAYS = 14;
export const KEEP_MS = KEEP_DAYS * 864e5;
type Env = teams.TeamEnv & billing.BillEnv;

/** Что участник может вернуть: брони — с правом «создавать», помещения — с правом «помещения». */
const kindsFor = (perms: Perm[]) => [...(perms.includes('create') ? ['booking'] : []), ...(perms.includes('venues') ? ['venue'] : [])];

async function access(env: Env, uid: string, company: string) {
  const a = await teams.accessIn(env, uid, company);
  const bill = await billing.billingOf(env, company);
  const kinds = kindsFor(billing.writable(bill) ? a.perms : []);
  if (!kindsFor(a.perms).length) throw new HttpError(403, 'forbidden');
  return kinds;
}

/** Недавно удалённое (последние 14 дней): только краткие сведения, без фото и чеков. */
export async function list(env: Env, uid: string, company: string, now = Date.now()) {
  const kinds = await access(env, uid, company);
  const r = await env.DB.prepare(
    `SELECT kind, id, deleted_at,
       json_extract(data,'$.name') AS name, json_extract(data,'$.client') AS client, json_extract(data,'$.title') AS title,
       json_extract(data,'$.date') AS date, json_extract(data,'$.start') AS start, json_extract(data,'$.venue') AS venue, json_extract(data,'$.color') AS color
     FROM records WHERE company_id=? AND deleted=1 AND data IS NOT NULL AND deleted_at>? AND kind IN ('booking','venue') ORDER BY deleted_at DESC, kind DESC LIMIT 5000`,
  ).bind(company, now - KEEP_MS).all<Record<string, string | number | null>>();
  return { days: KEEP_DAYS, canRestore: kinds, items: r.results };
}

/**
 * Вернуть удалённое: записи снова становятся обычными, получают новые номера изменений
 * и приходят на все устройства при следующей синхронизации. keys — «kind:id»; без них — всё, что можно.
 */
export async function restore(env: Env, uid: string, company: string, keys: unknown, now = Date.now()) {
  const kinds = await access(env, uid, company);
  if (!kinds.length) throw new HttpError(403, 'read only');
  if (keys !== undefined && (!Array.isArray(keys) || keys.length > 5000 || !keys.every((k) => typeof k === 'string' && k.length < 220))) throw bad('keys');
  const pick = keys === undefined ? null : JSON.stringify(keys);
  const res = await env.DB.batch([
    env.DB.prepare(
      `UPDATE records SET deleted=0, deleted_at=NULL, updated=?1, data=json_set(records.data,'$.updatedAt',?1), seq=c.seq + t.rn
       FROM (SELECT kind AS k, id AS i, row_number() OVER (ORDER BY kind DESC, deleted_at, id) AS rn FROM records
             WHERE company_id=?2 AND deleted=1 AND data IS NOT NULL AND deleted_at>?3
               AND kind IN (SELECT value FROM json_each(?4))
               AND (?5 IS NULL OR kind || ':' || id IN (SELECT value FROM json_each(?5)))) AS t,
            (SELECT seq FROM companies WHERE id=?2) AS c
       WHERE records.company_id=?2 AND records.kind=t.k AND records.id=t.i`,
    ).bind(now, company, now - KEEP_MS, JSON.stringify(kinds), pick),
    env.DB.prepare('UPDATE companies SET seq=max(seq, (SELECT coalesce(max(seq),0) FROM records WHERE company_id=?1)) WHERE id=?1').bind(company),
  ]);
  return { restored: res[0].meta.changes };
}
