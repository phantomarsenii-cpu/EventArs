/**
 * Подписки компаний. Сервер хранит только «пробный период до» и «оплачено до»; откуда пришла оплата
 * (Polar, ручное продление в админке, позже другой поставщик) — отдельно, приложение этого не знает.
 *
 * Пока BILLING не "on" — у всех полный доступ (status: 'free'), ничего не проверяется.
 * После окончания: данные можно смотреть, но изменения не принимаются (как у участника «просмотр»).
 */
import { accessIn, type TeamEnv } from './teams';
import { bad, enc, HttpError, isStr, randomToken } from './util';

export interface BillEnv extends TeamEnv {
  BILLING?: string;              // "on" — подписки включены
  TRIAL_DAYS?: string;           // по умолчанию 14
  POLAR_API?: string;            // https://api.polar.sh/v1 или песочница https://sandbox-api.polar.sh/v1
  POLAR_TOKEN?: string;          // секрет: Organization Access Token
  POLAR_WEBHOOK_SECRET?: string; // секрет: подпись уведомлений
  POLAR_PRODUCTS?: string;       // необязательно: "month:<id>,year:<id>"; иначе — продукты с «EventArs» в названии
  ADMIN_EMAILS?: string;         // секрет: email разработчика (через запятую)
}

export type Status = 'free' | 'trial' | 'active' | 'grace' | 'expired';
export interface Billing { status: Status; trialUntil: number | null; paidUntil: number | null; plan: string | null; sub: string | null; provider: string | null }
export interface Plan { interval: 'month' | 'year'; product: string; amount: number; currency: string; name: string }

const DAY = 864e5;
const GRACE = 3 * DAY; // не прошла оплата — ещё 3 дня полного доступа, пока поставщик повторяет списание
const PLANS_TTL = 3600_000;
export const on = (env: BillEnv) => env.BILLING === 'on';
const trialMs = (env: BillEnv) => (Number(env.TRIAL_DAYS) > 0 ? Number(env.TRIAL_DAYS) : 14) * DAY;
const api = (env: BillEnv) => (env.POLAR_API || 'https://api.polar.sh/v1').replace(/\/$/, '');

interface Row { id: string; owner_id: string; trial_until: number | null; paid_until: number | null; plan: string | null; sub_status: string | null; sub_provider: string | null }
const COLS = 'id, owner_id, trial_until, paid_until, plan, sub_status, sub_provider';

function statusOf(r: Row, now: number): Status {
  if (r.paid_until && r.paid_until > now) return 'active';
  if (r.paid_until && r.paid_until + GRACE > now && r.sub_status === 'past_due') return 'grace';
  if (r.trial_until && r.trial_until > now) return 'trial';
  return 'expired';
}

/**
 * Пробный период начинается с первого обращения после включения подписок. Один на владельца:
 * новая компания того же владельца получает его уже идущий пробный период, а не новые 14 дней.
 */
async function ensureTrial(env: BillEnv, r: Row, now: number): Promise<Row> {
  if (r.trial_until) return r;
  const prev = await env.DB.prepare('SELECT min(trial_until) AS t FROM companies WHERE owner_id=? AND trial_until IS NOT NULL').bind(r.owner_id).first<{ t: number | null }>();
  const t = prev?.t ?? now + trialMs(env);
  await env.DB.prepare('UPDATE companies SET trial_until=? WHERE id=? AND trial_until IS NULL').bind(t, r.id).run();
  return { ...r, trial_until: t };
}

export async function billingOf(env: BillEnv, company: string, now = Date.now()): Promise<Billing> {
  if (!on(env)) return { status: 'free', trialUntil: null, paidUntil: null, plan: null, sub: null, provider: null };
  let r = await env.DB.prepare(`SELECT ${COLS} FROM companies WHERE id=?`).bind(company).first<Row>();
  if (!r) throw new HttpError(404, 'no company');
  // Компании разработчика (владелец из ADMIN_EMAILS) — всегда бесплатно, без пробного срока.
  if (await isAdmin(env, r.owner_id)) return { status: 'free', trialUntil: null, paidUntil: r.paid_until, plan: r.plan, sub: r.sub_status, provider: r.sub_provider };
  r = await ensureTrial(env, r, now);
  return { status: statusOf(r, now), trialUntil: r.trial_until, paidUntil: r.paid_until, plan: r.plan, sub: r.sub_status, provider: r.sub_provider };
}
/** Можно ли менять данные компании. */
export const writable = (b: Billing) => b.status !== 'expired';

// ---------- Polar ----------

async function polar<T>(env: BillEnv, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  if (!env.POLAR_TOKEN) throw new HttpError(503, 'payments not configured');
  const r = await fetch(api(env) + path, {
    method: init.method || 'GET',
    headers: { Authorization: 'Bearer ' + env.POLAR_TOKEN, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!r.ok) { console.error('polar', path, r.status, (await r.text()).slice(0, 500)); throw new HttpError(502, 'payment provider error'); }
  return r.json() as Promise<T>;
}

interface PolarProduct { id: string; name: string; is_recurring: boolean; is_archived?: boolean; recurring_interval?: string | null; prices?: { amount_type?: string; price_amount?: number; price_currency?: string; is_archived?: boolean }[] }

/** Цены берутся у поставщика (с кэшем на час): поменяли цену или валюту в Polar — приложение покажет новую без обновления. */
export async function plans(env: BillEnv, now = Date.now()): Promise<Plan[]> {
  if (!env.POLAR_TOKEN) return [];
  const c = await env.DB.prepare("SELECT value, updated FROM kv WHERE key='plans'").first<{ value: string; updated: number }>();
  if (c && now - c.updated < PLANS_TTL) return JSON.parse(c.value);
  try {
    const r = await polar<{ items: PolarProduct[] }>(env, '/products/?is_recurring=true&is_archived=false&limit=100');
    const pick = new Map((env.POLAR_PRODUCTS || '').split(',').map((s) => s.split(':').map((x) => x.trim()) as [string, string]).filter((x) => x[1]).map(([k, v]) => [v, k]));
    const out: Plan[] = [];
    for (const p of r.items || []) {
      if (!p.is_recurring || p.is_archived) continue;
      const interval = pick.size ? pick.get(p.id) : /eventars/i.test(p.name) ? p.recurring_interval : null;
      if (interval !== 'month' && interval !== 'year') continue;
      const price = (p.prices || []).find((x) => x.amount_type === 'fixed' && !x.is_archived && typeof x.price_amount === 'number');
      if (!price) continue;
      out.push({ interval, product: p.id, amount: price.price_amount!, currency: (price.price_currency || 'usd').toUpperCase(), name: p.name });
    }
    out.sort((a, b) => (a.interval === 'month' ? -1 : 1) - (b.interval === 'month' ? -1 : 1));
    await env.DB.prepare("INSERT INTO kv (key, value, updated) VALUES ('plans', ?, ?) ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated=excluded.updated").bind(JSON.stringify(out), now).run();
    return out;
  } catch (e) {
    if (c) return JSON.parse(c.value); // поставщик недоступен — последние известные цены
    throw e;
  }
}

/** Страница оплаты Polar для компании. Платит тот, у кого право «Команда» (обычно владелец). */
export async function checkout(env: BillEnv, uid: string, company: string, interval: unknown) {
  const a = await accessIn(env, uid, company);
  if (!a.perms.includes('team')) throw new HttpError(403, 'forbidden');
  const p = (await plans(env)).find((x) => x.interval === interval);
  if (!p) throw bad('plan');
  const u = await env.DB.prepare('SELECT email FROM users WHERE id=?').bind(uid).first<{ email: string | null }>();
  const r = await polar<{ url: string }>(env, '/checkouts/', {
    method: 'POST',
    body: {
      products: [p.product],
      success_url: env.APP_URL + '#billing=ok',
      external_customer_id: company, // покупатель у Polar = компания: подписка одна на всю команду
      customer_email: u?.email || undefined,
      metadata: { company },
    },
  });
  return { url: r.url };
}

/** Страница Polar для управления подпиской (карта, отмена, счета). */
export async function portal(env: BillEnv, uid: string, company: string) {
  const a = await accessIn(env, uid, company);
  if (!a.perms.includes('team')) throw new HttpError(403, 'forbidden');
  const r = await polar<{ customer_portal_url: string }>(env, '/customer-sessions/', { method: 'POST', body: { external_customer_id: company } });
  return { url: r.customer_portal_url };
}

// ---------- уведомления Polar (Standard Webhooks) ----------

const b64 = (u: Uint8Array) => { let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
async function signatureOk(secret: string, id: string, ts: string, raw: string, header: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = b64(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${id}.${ts}.${raw}`))));
  return header.split(' ').some((part) => { const [v, s] = part.split(','); return v === 'v1' && s === sig; });
}

const ms = (iso: unknown) => (typeof iso === 'string' && !Number.isNaN(Date.parse(iso)) ? Date.parse(iso) : null);
type Obj = Record<string, unknown>;
/** Компания — из metadata оформления (переносится в заказ и подписку) или из external_id покупателя. */
const companyOf = (d: Obj) => {
  const m = d.metadata as Obj | undefined;
  const ext = (d.customer as Obj | undefined)?.external_id;
  return isStr(m?.company, 100) ? m.company : isStr(ext, 100) ? ext : null;
};

export async function webhook(req: Request, env: BillEnv, now = Date.now()): Promise<{ ok: true; skipped?: string }> {
  if (!env.POLAR_WEBHOOK_SECRET) throw new HttpError(503, 'not configured');
  const raw = await req.text();
  const id = req.headers.get('webhook-id') || '', ts = req.headers.get('webhook-timestamp') || '', sig = req.headers.get('webhook-signature') || '';
  if (!id || !ts || !sig || Math.abs(now / 1000 - Number(ts)) > 300 || !(await signatureOk(env.POLAR_WEBHOOK_SECRET, id, ts, raw, sig))) throw new HttpError(401, 'bad signature');
  if (await env.DB.prepare('SELECT 1 FROM webhook_events WHERE id=?').bind(id).first()) return { ok: true, skipped: 'duplicate' };
  let ev: { type?: string; data?: Obj };
  try { ev = JSON.parse(raw); } catch { throw bad('invalid json'); }
  const d = ev.data || {};
  const company = companyOf(d);
  const exists = company && (await env.DB.prepare('SELECT 1 FROM companies WHERE id=?').bind(company).first());
  const st: D1PreparedStatement[] = [env.DB.prepare('INSERT INTO webhook_events (id, received) VALUES (?, ?)').bind(id, now)];
  if (!exists) { await env.DB.batch(st); return { ok: true, skipped: 'unknown company' }; }

  const type = ev.type || '';
  if (type.startsWith('subscription.')) {
    const status = String(d.status || '');
    const end = ms(d.current_period_end);
    const plan = d.recurring_interval === 'year' ? 'year' : d.recurring_interval === 'month' ? 'month' : null;
    const sub = type === 'subscription.revoked' || (status === 'canceled' && d.ended_at) ? 'canceled'
      : status === 'past_due' || status === 'unpaid' ? 'past_due'
      : d.cancel_at_period_end ? 'canceling' : status === 'active' || status === 'trialing' ? 'active' : status;
    // Оплаченный период не сокращаем: отменили — доступ до конца оплаченного. Отозвали (возврат денег) — сразу.
    const paid = (status === 'active' || status === 'trialing') && end ? `max(coalesce(paid_until,0), ${end})` : type === 'subscription.revoked' ? `min(coalesce(paid_until,0), ${now})` : 'paid_until';
    st.push(env.DB.prepare(`UPDATE companies SET paid_until=${paid}, plan=coalesce(?, plan), sub_provider='polar', sub_id=?, sub_status=? WHERE id=?`)
      .bind(plan, isStr(d.id, 200) ? d.id : null, sub, company));
  } else if (type === 'order.paid' || (type === 'order.created' && d.status === 'paid')) {
    const total = Number(d.total_amount ?? d.amount ?? 0), tax = Number(d.tax_amount ?? 0);
    const sub = d.subscription as Obj | undefined;
    const plan = sub?.recurring_interval === 'year' ? 'year' : sub?.recurring_interval === 'month' ? 'month' : null;
    st.push(env.DB.prepare('INSERT OR IGNORE INTO payments (id, company_id, provider, ext_id, amount, tax, currency, plan, created, note) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind('p_' + randomToken(10), company, 'polar', isStr(d.id, 200) ? d.id : null, Math.round(total) || 0, Math.round(tax) || 0, String(d.currency || 'usd').toUpperCase(), plan, ms(d.created_at) ?? now, isStr(d.billing_reason, 50) ? d.billing_reason : null));
  }
  await env.DB.batch(st);
  return { ok: true };
}

// ---------- админка разработчика ----------

const adminList = (env: BillEnv) => (env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

export async function isAdmin(env: BillEnv, uid: string | null) {
  if (!uid || !env.ADMIN_EMAILS) return false;
  const u = await env.DB.prepare('SELECT email FROM users WHERE id=?').bind(uid).first<{ email: string | null }>();
  return !!u?.email && adminList(env).includes(u.email.toLowerCase());
}
export async function requireAdmin(env: BillEnv, uid: string) {
  if (!(await isAdmin(env, uid))) throw new HttpError(404, 'not found'); // для остальных админки «нет»
}

const quarterStart = (t: number) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1); };

export async function adminOverview(env: BillEnv, now = Date.now()) {
  const r = await env.DB.prepare(
    `SELECT c.id, c.name, c.created, c.trial_until, c.paid_until, c.plan, c.sub_status, c.sub_provider, c.owner_id, u.email AS owner_email,
            (SELECT count(*) FROM members m WHERE m.company_id=c.id) AS members,
            (SELECT count(*) FROM records x WHERE x.company_id=c.id AND x.kind='booking' AND x.deleted=0) AS bookings,
            (SELECT max(s.used) FROM sessions s JOIN members m2 ON m2.user_id=s.user_id WHERE m2.company_id=c.id) AS last_seen
     FROM companies c LEFT JOIN users u ON u.id=c.owner_id ORDER BY c.created DESC LIMIT 2000`,
  ).all<Row & { name: string; created: number; owner_email: string | null; members: number; bookings: number; last_seen: number | null; plan: string | null }>();
  const qs = quarterStart(now);
  const admins = adminList(env);
  const sums = await env.DB.prepare('SELECT currency, sum(amount) AS amount, sum(tax) AS tax, count(*) AS n FROM payments WHERE created>=? GROUP BY currency').bind(qs).all<{ currency: string; amount: number; tax: number; n: number }>();
  const lim = await env.DB.prepare("SELECT value FROM kv WHERE key='quarterLimit'").first<{ value: string }>();
  return {
    billing: on(env), polar: !!env.POLAR_TOKEN, webhook: !!env.POLAR_WEBHOOK_SECRET, trialDays: trialMs(env) / DAY,
    quarter: { from: qs, sums: sums.results, limit: lim ? JSON.parse(lim.value) : { amount: 1081350, currency: 'PLN' } },
    companies: r.results.map((c) => ({
      id: c.id, name: c.name, created: c.created, owner: c.owner_email || '', members: c.members, bookings: c.bookings, lastSeen: c.last_seen,
      status: on(env) && !admins.includes((c.owner_email || '').toLowerCase()) ? statusOf(c, now) : 'free', trialUntil: c.trial_until, paidUntil: c.paid_until, plan: c.plan, sub: c.sub_status, provider: c.sub_provider,
    })),
  };
}

/** Состояние доступа компании — для истории действий и их отмены. */
type Snap = { paid_until: number | null; trial_until: number | null; plan: string | null; sub_provider: string | null; sub_status: string | null };
async function snap(env: BillEnv, company: string) {
  const c = await env.DB.prepare('SELECT paid_until, trial_until, plan, sub_provider, sub_status FROM companies WHERE id=?').bind(company).first<Snap>();
  if (!c) throw new HttpError(404, 'no company');
  return c;
}
const logAction = (env: BillEnv, a: { company: string; action: string; months?: number; days?: number; before: Snap; after: Snap; payment?: string | null; amount?: number; currency?: string; note?: string | null; admin?: string; now: number }) =>
  env.DB.prepare('INSERT INTO admin_actions (id, company_id, action, months, days, before, after, payment_id, amount, currency, note, admin_id, created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind('a_' + randomToken(10), a.company, a.action, a.months || null, a.days || null, JSON.stringify(a.before), JSON.stringify(a.after), a.payment || null, a.amount || null, a.currency || null, a.note || null, a.admin || null, a.now);

/** Ручное продление (оплата переводом, подарок, компенсация). Сумма > 0 — запись в журнал платежей. Всё пишется в историю. */
export async function adminExtend(env: BillEnv, company: string, b: { months?: unknown; days?: unknown; trialDays?: unknown; amount?: unknown; currency?: unknown; note?: unknown }, admin?: string, now = Date.now()) {
  const before = await snap(env, company);
  const st: D1PreparedStatement[] = [];
  let after: Snap = { ...before }, action = '', payment: string | null = null, amount = 0, cur = 'PLN';
  const trialDays = typeof b.trialDays === 'number' && Number.isInteger(b.trialDays) && b.trialDays >= -30 && b.trialDays <= 365 ? b.trialDays : null;
  if (trialDays !== null) {
    after.trial_until = now + trialDays * DAY; action = 'trial';
    st.push(env.DB.prepare('UPDATE companies SET trial_until=? WHERE id=?').bind(after.trial_until, company));
  }
  const months = typeof b.months === 'number' && Number.isInteger(b.months) && b.months > 0 && b.months <= 36 ? b.months : 0;
  const days = typeof b.days === 'number' && Number.isInteger(b.days) && b.days > 0 && b.days <= 1100 ? b.days : 0;
  if (months || days) {
    const d = new Date(Math.max(now, before.paid_until || 0));
    if (months) d.setUTCMonth(d.getUTCMonth() + months);
    const plan = months === 12 ? 'year' : months === 1 ? 'month' : null;
    after = { ...after, paid_until: d.getTime() + days * DAY, plan: plan ?? after.plan, sub_provider: after.sub_provider ?? 'manual', sub_status: after.sub_status ?? 'active' };
    action = 'extend';
    st.push(env.DB.prepare('UPDATE companies SET paid_until=?, plan=?, sub_provider=?, sub_status=? WHERE id=?').bind(after.paid_until, after.plan, after.sub_provider, after.sub_status, company));
    amount = typeof b.amount === 'number' && b.amount > 0 ? Math.round(b.amount) : 0;
    if (amount) {
      cur = typeof b.currency === 'string' && /^[A-Z]{3}$/.test(b.currency) ? b.currency : 'PLN';
      payment = 'p_' + randomToken(10);
      st.push(env.DB.prepare("INSERT INTO payments (id, company_id, provider, ext_id, amount, tax, currency, plan, created, note) VALUES (?,?,'manual',NULL,?,0,?,?,?,?)")
        .bind(payment, company, amount, cur, plan, now, isStr(b.note, 300) ? b.note : null));
    }
  }
  if (!st.length) throw bad('nothing to do');
  st.push(logAction(env, { company, action, months, days: days || trialDays || undefined, before, after, payment, amount, currency: amount ? cur : undefined, note: isStr(b.note, 300) ? b.note : null, admin, now }));
  await env.DB.batch(st);
  return { ok: true, after };
}

/**
 * Отозвать доступ сейчас (передумал, вернули деньги, выдали по ошибке): оплаченный и пробный период заканчиваются сейчас.
 * refund > 0 — в журнал платежей пишется возврат (отрицательная сумма). Подписку Polar отменяют и возвращают деньги в самом Polar.
 */
export async function adminRevoke(env: BillEnv, company: string, b: { refund?: unknown; currency?: unknown; note?: unknown }, admin?: string, now = Date.now()) {
  const before = await snap(env, company);
  const after: Snap = { ...before, paid_until: before.paid_until && before.paid_until > now ? now : before.paid_until, trial_until: before.trial_until && before.trial_until > now ? now : before.trial_until, sub_status: before.paid_until && before.paid_until > now ? 'canceled' : before.sub_status };
  const st = [env.DB.prepare('UPDATE companies SET paid_until=?, trial_until=?, sub_status=? WHERE id=?').bind(after.paid_until, after.trial_until, after.sub_status, company)];
  const refund = typeof b.refund === 'number' && b.refund > 0 ? Math.round(b.refund) : 0;
  const cur = typeof b.currency === 'string' && /^[A-Z]{3}$/.test(b.currency) ? b.currency : 'PLN';
  const note = isStr(b.note, 300) ? b.note : null;
  let payment: string | null = null;
  if (refund) {
    payment = 'p_' + randomToken(10);
    st.push(env.DB.prepare("INSERT INTO payments (id, company_id, provider, ext_id, amount, tax, currency, plan, created, note) VALUES (?,?,'manual',NULL,?,0,?,NULL,?,?)")
      .bind(payment, company, -refund, cur, now, 'refund' + (note ? ': ' + note : '')));
  }
  st.push(logAction(env, { company, action: 'revoke', before, after, payment, amount: refund, currency: refund ? cur : undefined, note, admin, now }));
  await env.DB.batch(st);
  return { ok: true, after };
}

/**
 * Отменить действие из истории. Если с тех пор доступ не менялся — всё возвращается точно как было;
 * иначе продление вычитается, а пробный/отозванный период возвращается к прежнему. Запись о платеже (или возврате) убирается.
 */
export async function adminUndo(env: BillEnv, id: string, now = Date.now()) {
  const a = await env.DB.prepare('SELECT * FROM admin_actions WHERE id=?').bind(id).first<{ company_id: string; action: string; before: string; after: string; payment_id: string | null; created: number; undone: number | null }>();
  if (!a) throw new HttpError(404, 'no action');
  if (a.undone) throw new HttpError(409, 'already undone');
  const cur = await snap(env, a.company_id);
  const before = JSON.parse(a.before) as Snap, after = JSON.parse(a.after) as Snap;
  let next: Snap;
  if (JSON.stringify(cur) === JSON.stringify(after)) next = before;
  else if (a.action === 'extend') {
    // с тех пор доступ меняли (например, оплатили через Polar): вычитаем только добавленное этим действием
    const added = (after.paid_until || 0) - Math.max(a.created, before.paid_until || 0);
    const paid = (cur.paid_until || 0) - Math.max(0, added);
    next = { ...cur, paid_until: Math.max(paid, before.paid_until || 0) || null };
  }
  else if (a.action === 'revoke') next = { ...cur, paid_until: Math.max(cur.paid_until || 0, before.paid_until || 0) || null, trial_until: Math.max(cur.trial_until || 0, before.trial_until || 0) || null, sub_status: before.sub_status };
  else next = { ...cur, trial_until: before.trial_until };
  const st = [
    env.DB.prepare('UPDATE companies SET paid_until=?, trial_until=?, plan=?, sub_provider=?, sub_status=? WHERE id=?').bind(next.paid_until, next.trial_until, next.plan, next.sub_provider, next.sub_status, a.company_id),
    env.DB.prepare('UPDATE admin_actions SET undone=? WHERE id=?').bind(now, id),
  ];
  if (a.payment_id) st.push(env.DB.prepare("DELETE FROM payments WHERE id=? AND provider='manual'").bind(a.payment_id));
  await env.DB.batch(st);
  return { ok: true, after: next };
}

/** История ручных действий по компании и её платежи. */
export async function adminHistory(env: BillEnv, company: string) {
  const a = await env.DB.prepare('SELECT id, action, months, days, before, after, amount, currency, note, created, undone FROM admin_actions WHERE company_id=? ORDER BY created DESC LIMIT 200').bind(company).all<Record<string, unknown>>();
  const p = await env.DB.prepare('SELECT id, provider, amount, currency, plan, created, note FROM payments WHERE company_id=? ORDER BY created DESC LIMIT 200').bind(company).all();
  return { actions: a.results.map((x) => ({ ...x, before: JSON.parse(String(x.before)), after: JSON.parse(String(x.after)) })), payments: p.results };
}

export async function adminPayments(env: BillEnv, from: number, to: number) {
  const r = await env.DB.prepare(
    `SELECT p.*, c.name AS company_name, u.email AS owner FROM payments p LEFT JOIN companies c ON c.id=p.company_id LEFT JOIN users u ON u.id=c.owner_id
     WHERE p.created>=? AND p.created<? ORDER BY p.created`,
  ).bind(from, to).all();
  return { payments: r.results };
}

export async function adminSettings(env: BillEnv, b: { quarterLimit?: { amount?: unknown; currency?: unknown } }, now = Date.now()) {
  const l = b.quarterLimit;
  if (!l || typeof l.amount !== 'number' || l.amount < 0 || typeof l.currency !== 'string' || !/^[A-Z]{3}$/.test(l.currency)) throw bad('limit');
  await env.DB.prepare("INSERT INTO kv (key, value, updated) VALUES ('quarterLimit', ?, ?) ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated=excluded.updated")
    .bind(JSON.stringify({ amount: Math.round(l.amount), currency: l.currency }), now).run();
  return { ok: true };
}

/** Статистика для админки: итоги, активность и ряды по дням (UTC) за последние ~13 месяцев. */
export async function adminStats(env: BillEnv, now = Date.now()) {
  const from = now - 400 * DAY;
  const one = async <T>(q: string, ...b: unknown[]) => (await env.DB.prepare(q).bind(...b).first<T>())!;
  const days = async (q: string) => (await env.DB.prepare(q).bind(from).all<{ d: number; n: number }>()).results;
  const [users, companies, teams, bookings, paying, trial, a7, a30, deleting] = await Promise.all([
    one<{ n: number }>('SELECT count(*) AS n FROM users'),
    one<{ n: number }>('SELECT count(*) AS n FROM companies'),
    one<{ n: number }>('SELECT count(*) AS n FROM (SELECT company_id FROM members GROUP BY company_id HAVING count(*) > 1)'),
    one<{ n: number }>("SELECT count(*) AS n FROM records WHERE kind='booking' AND deleted=0"),
    one<{ n: number }>('SELECT count(*) AS n FROM companies WHERE paid_until>?', now),
    one<{ n: number }>('SELECT count(*) AS n FROM companies WHERE trial_until>? AND (paid_until IS NULL OR paid_until<=?)', now, now),
    one<{ n: number }>('SELECT count(DISTINCT user_id) AS n FROM sessions WHERE used>?', now - 7 * DAY),
    one<{ n: number }>('SELECT count(DISTINCT user_id) AS n FROM sessions WHERE used>?', now - 30 * DAY),
    one<{ n: number }>('SELECT count(*) AS n FROM users WHERE delete_at IS NOT NULL'),
  ]);
  const [uBase, cBase] = await Promise.all([one<{ n: number }>('SELECT count(*) AS n FROM users WHERE created<?', from), one<{ n: number }>('SELECT count(*) AS n FROM companies WHERE created<?', from)]);
  const [uDays, cDays, pDays, sDays] = await Promise.all([
    days('SELECT created / 86400000 AS d, count(*) AS n FROM users WHERE created>=? GROUP BY d'),
    days('SELECT created / 86400000 AS d, count(*) AS n FROM companies WHERE created>=? GROUP BY d'),
    env.DB.prepare('SELECT created / 86400000 AS d, currency, sum(amount) AS n FROM payments WHERE created>=? GROUP BY d, currency').bind(from).all<{ d: number; currency: string; n: number }>().then((r) => r.results),
    // новые пользователи по дням и по метке соцсети (users.src, '' — без метки)
    env.DB.prepare("SELECT created / 86400000 AS d, coalesce(src, '') AS src, count(*) AS n FROM users WHERE created>=? GROUP BY d, src").bind(from).all<{ d: number; src: string; n: number }>().then((r) => r.results),
  ]);
  return {
    now, totals: { users: users.n, companies: companies.n, teams: teams.n, bookings: bookings.n, paying: paying.n, trial: trial.n, active7: a7.n, active30: a30.n, deleting: deleting.n },
    base: { users: uBase.n, companies: cBase.n }, users: uDays, companies: cDays, payments: pDays, sources: sDays,
  };
}
