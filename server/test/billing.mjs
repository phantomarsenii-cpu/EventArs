// Подписки: пробный период, режим «только просмотр», Polar (цены, оплата, уведомления), админка.
// Сервер с включёнными подписками и подменным Polar на :8797:
//   npx wrangler dev --port 8787 --var BILLING:on --var POLAR_API:http://127.0.0.1:8797/v1 \
//     --var POLAR_TOKEN:tok_test --var POLAR_WEBHOOK_SECRET:polar_whs_test --var ADMIN_EMAILS:boss@gmail.com
// (на свежей локальной базе; вход Google — как в api.mjs, подменный JWKS на :8799)
import http from 'node:http';
import crypto from 'node:crypto';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';

const API = 'http://localhost:8787';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };

const { publicKey, privateKey } = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
http.createServer((q, r) => { r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify({ keys: [jwk] })); }).listen(8799);

// --- подменный Polar ---
const polarCalls = [];
let polarDown = false;
const PRODUCTS = [
  { id: 'prod_m', name: 'EventArs месяц', is_recurring: true, is_archived: false, recurring_interval: 'month', prices: [{ amount_type: 'fixed', price_amount: 4999, price_currency: 'pln', is_archived: false }] },
  { id: 'prod_y', name: 'EventArs год', is_recurring: true, is_archived: false, recurring_interval: 'year', prices: [{ amount_type: 'fixed', price_amount: 49999, price_currency: 'pln', is_archived: false }] },
  { id: 'prod_x', name: 'FinArs Pro', is_recurring: true, is_archived: false, recurring_interval: 'month', prices: [{ amount_type: 'fixed', price_amount: 999, price_currency: 'usd' }] },
];
http.createServer((q, r) => {
  let b = ''; q.on('data', (c) => (b += c)); q.on('end', () => {
    polarCalls.push({ method: q.method, url: q.url, auth: q.headers.authorization, body: b ? JSON.parse(b) : null });
    r.setHeader('Content-Type', 'application/json');
    if (polarDown) { r.statusCode = 500; return r.end('{}'); }
    if (q.url.startsWith('/v1/products/')) return r.end(JSON.stringify({ items: PRODUCTS }));
    if (q.url === '/v1/checkouts/') return r.end(JSON.stringify({ id: 'co_1', url: 'https://polar.test/checkout/co_1' }));
    if (q.url === '/v1/customer-sessions/') return r.end(JSON.stringify({ customer_portal_url: 'https://polar.test/portal/x' }));
    r.statusCode = 404; r.end('{}');
  });
}).listen(8797);

const idTok = (sub, nonce) => new SignJWT({ email: sub + '@gmail.com', name: 'User ' + sub, nonce }).setProtectedHeader({ alg: 'RS256', kid: 'k1' })
  .setIssuer('https://accounts.google.com').setAudience('test-client.apps.googleusercontent.com').setSubject(sub).setIssuedAt().setExpirationTime('1h').sign(privateKey);
const post = (p, b, h = {}, m = 'POST') => fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b === undefined ? undefined : JSON.stringify(b) });
const get = async (p, h) => (await fetch(API + p, { headers: h })).json();
let nn = 0;
async function session(sub) {
  const nonce = 'N' + nn++;
  const r = await fetch(API + '/auth/google', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ id_token: await idTok(sub, nonce) }) });
  const code = r.headers.get('location').split('#login=')[1];
  const s = await (await post('/auth/exchange', { code, nonce })).json();
  return { Authorization: 'Bearer ' + s.token };
}
const SECRET = 'polar_whs_test';
let wid = 0;
function hook(ev, { secret = SECRET, ts = Math.floor(Date.now() / 1000), id = 'msg_' + wid++ } = {}) {
  const raw = JSON.stringify(ev);
  const sig = crypto.createHmac('sha256', Buffer.from(secret, 'utf8')).update(`${id}.${ts}.${raw}`).digest('base64');
  return fetch(API + '/billing/polar', { method: 'POST', headers: { 'Content-Type': 'application/json', 'webhook-id': id, 'webhook-timestamp': String(ts), 'webhook-signature': 'v1,' + sig }, body: raw });
}
const bk = (id, u) => ({ kind: 'booking', id, updated: u, data: { id, venue: 'v1', date: '2027-01-10', client: 'Anna', updatedAt: u } });
const DAY = 864e5;

// --- пробный период ---
const A = await session('own1');
let cs = (await get('/companies', A)).companies;
const CO = cs[0].id;
let b = cs[0].billing;
ok(b.status === 'trial' && Math.abs(b.trialUntil - (Date.now() + 14 * DAY)) < 60_000, 'новая компания: пробный период 14 дней');
const second = await (await post('/companies', { name: 'Второй зал' }, A)).json();
cs = (await get('/companies', A)).companies;
ok(cs.find((c) => c.id === second.id).billing.trialUntil === b.trialUntil, 'вторая компания владельца — тот же пробный период, не новые 14 дней');
let r = await (await post('/sync', { company: CO, since: 0, changes: [bk('t1', 100)] }, A)).json();
ok(r.restore.length === 0 && r.billing.status === 'trial', 'в пробный период изменения принимаются');

// --- цены из Polar ---
let pl = await get('/billing/plans', {});
ok(pl.enabled === true && pl.plans.length === 2, 'цены: 2 тарифа EventArs (чужой продукт не попал)');
ok(pl.plans[0].interval === 'month' && pl.plans[0].amount === 4999 && pl.plans[0].currency === 'PLN' && pl.plans[1].amount === 49999, 'месяц 49,99 PLN, год 499,99 PLN');
ok(polarCalls[0].auth === 'Bearer tok_test', 'к Polar — с ключом сервера');
const n0 = polarCalls.length;
await get('/billing/plans', {});
ok(polarCalls.length === n0, 'цены кэшируются (Polar не спрашиваем каждый раз)');

// --- оформление ---
r = await (await post(`/companies/${CO}/checkout`, { plan: 'year' }, A)).json();
ok(r.url === 'https://polar.test/checkout/co_1', 'оформление: ссылка на страницу оплаты');
const co = polarCalls.at(-1).body;
ok(co.products[0] === 'prod_y' && co.external_customer_id === CO && co.metadata.company === CO && co.customer_email === 'own1@gmail.com' && /#billing=ok$/.test(co.success_url), 'оформление: год, компания и email покупателя');
ok((await post(`/companies/${CO}/checkout`, { plan: 'week' }, A)).status === 400, 'неизвестный тариф — ошибка');
const V = await session('view1');
const inv = await (await post(`/companies/${CO}/invites`, { role: 'viewer', perms: [] }, A)).json();
await post('/invites/' + inv.token + '/accept', {}, V);
ok((await post(`/companies/${CO}/checkout`, { plan: 'month' }, V)).status === 403, 'участник без права «Команда» не оформляет');
const X = await session('stranger');
ok((await post(`/companies/${CO}/checkout`, { plan: 'month' }, X)).status === 403, 'чужой не оформляет');

// --- уведомления Polar ---
const end = new Date(Date.now() + 365 * DAY).toISOString();
const subEv = (type, extra = {}) => ({ type, data: { id: 'sub_1', status: 'active', current_period_end: end, recurring_interval: 'year', cancel_at_period_end: false, metadata: { company: CO }, customer: { external_id: CO }, ...extra } });
ok((await hook(subEv('subscription.active'), { secret: 'wrong' })).status === 401, 'чужая подпись — отказ');
ok((await hook(subEv('subscription.active'), { ts: Math.floor(Date.now() / 1000) - 3600 })).status === 401, 'старое уведомление — отказ');
ok((await hook(subEv('subscription.active'), { id: 'dup1' })).status === 200, 'подписка активна');
b = (await get(`/companies/${CO}/billing`, A));
ok(b.status === 'active' && b.paidUntil === Date.parse(end) && b.plan === 'year' && b.provider === 'polar', 'оплачено до конца периода, тариф «год»');
ok((await (await hook(subEv('subscription.active'), { id: 'dup1' })).json()).skipped === 'duplicate', 'повтор того же уведомления не применяется');
const order = (id) => ({ type: 'order.paid', data: { id, status: 'paid', total_amount: 49999, tax_amount: 0, currency: 'pln', billing_reason: 'subscription_create', created_at: new Date().toISOString(), metadata: { company: CO }, customer: { external_id: CO }, subscription: { recurring_interval: 'year' } } });
await hook(order('ord_1'));
await hook(order('ord_1')); // другой id уведомления, тот же заказ
ok((await hook({ type: 'order.paid', data: { id: 'ord_z', total_amount: 1, currency: 'pln', metadata: { company: 'nope' } } })).status === 200, 'заказ неизвестной компании — без ошибки');
await hook(subEv('subscription.updated', { cancel_at_period_end: true }));
b = await get(`/companies/${CO}/billing`, A);
ok(b.status === 'active' && b.sub === 'canceling', 'отменили — доступ до конца оплаченного периода');
await hook(subEv('subscription.updated', { status: 'past_due', current_period_end: new Date(Date.now() - DAY).toISOString() }));
ok((await get(`/companies/${CO}/billing`, A)).paidUntil === Date.parse(end), 'неудачное списание не сокращает оплаченный период');

// --- админка ---
ok((await fetch(API + '/admin/overview', { headers: A })).status === 404, 'не разработчик: админки «нет»');
const ADM = await session('boss');
ok((await get('/me', ADM)).admin === true && !(await get('/me', A)).admin, '/me: признак админа только у разработчика');
let ov = await get('/admin/overview', ADM);
const row = ov.companies.find((c) => c.id === CO);
ok(ov.billing && ov.polar && ov.webhook && row.owner === 'own1@gmail.com' && row.status === 'active' && row.members === 2 && row.bookings === 1, 'админка: компании, владелец, статус, участники, брони');
ok(ov.quarter.sums.length === 1 && ov.quarter.sums[0].amount === 49999 && ov.quarter.sums[0].n === 1 && ov.quarter.limit.amount === 1081350, 'сумма за квартал (заказ записан один раз) и лимит по умолчанию');

// --- окончание пробного периода: только просмотр ---
const B = await session('own2');
const CB = (await get('/companies', B)).companies[0].id;
await post('/sync', { company: CB, since: 0, changes: [bk('b1', 100)] }, B);
ok((await post(`/admin/companies/${CB}/extend`, { trialDays: -1 }, ADM)).status === 200, 'админ: пробный период закончился вчера');
r = await (await post('/sync', { company: CB, since: 0, changes: [bk('b2', 200)] }, B)).json();
ok(r.billing.status === 'expired' && r.restore.length === 1 && r.restore[0].data === null, 'после окончания: изменения не принимаются');
ok(r.changes.some((c) => c.id === 'b1'), 'после окончания: данные по-прежнему видны');
ok(r.perms.length === 6, 'права участника сохраняются (вернутся после оплаты)');
await post(`/admin/companies/${CB}/extend`, { months: 1, amount: 4999, currency: 'PLN', note: 'перевод' }, ADM);
r = await (await post('/sync', { company: CB, since: 0, changes: [bk('b2', 300)] }, B)).json();
ok(r.billing.status === 'active' && r.restore.length === 0 && r.billing.provider === 'manual', 'ручное продление на месяц — снова можно менять');
const pay = await get(`/admin/payments?from=0`, ADM);
ok(pay.payments.length === 2 && pay.payments.some((p) => p.provider === 'manual' && p.amount === 4999 && p.note === 'перевод' && p.owner === 'own2@gmail.com'), 'журнал платежей: Polar и ручной');
ok((await post('/admin/settings', { quarterLimit: { amount: 1200000, currency: 'PLN' } }, ADM, 'PUT')).status === 200 && (await get('/admin/overview', ADM)).quarter.limit.amount === 1200000, 'лимит за квартал меняется');

// компания разработчика — всегда бесплатно, даже если срок вышел
const CADM = (await get('/companies', ADM)).companies[0].id;
await post(`/admin/companies/${CADM}/extend`, { trialDays: -1 }, ADM);
r = await (await post('/sync', { company: CADM, since: 0, changes: [bk('a1', 100)] }, ADM)).json();
ok(r.billing.status === 'free' && r.restore.length === 0, 'компания админа: полный доступ без подписки');
ok((await get('/admin/overview', ADM)).companies.find((c) => c.id === CADM).status === 'free', 'в админке компания админа — «бесплатно»');
ok((await post(`/admin/companies/${CB}/extend`, {}, ADM)).status === 400, 'пустое продление — ошибка');
ok((await post(`/admin/companies/${CB}/extend`, { months: 1 }, A)).status === 404, 'не разработчик не продлевает');

// --- отзыв (возврат денег) ---
await hook(subEv('subscription.revoked', { status: 'canceled', ended_at: new Date().toISOString() }));
await post(`/admin/companies/${CO}/extend`, { trialDays: -1 }, ADM);
b = await get(`/companies/${CO}/billing`, A);
ok(b.status === 'expired' && b.sub === 'canceled', 'подписку отозвали — доступ закрыт сразу');

// --- управление подпиской, недоступный Polar ---
ok((await (await post(`/companies/${CO}/portal`, {}, A)).json()).url === 'https://polar.test/portal/x', 'страница управления подпиской');
ok(polarCalls.at(-1).body.external_customer_id === CO, 'управление — по компании');
polarDown = true;
ok((await post(`/companies/${CO}/checkout`, { plan: 'month' }, A)).status === 502, 'Polar недоступен — понятная ошибка, а не падение');
pl = await get('/billing/plans', {});
ok(pl.plans.length === 2, 'Polar недоступен — цены из кэша');
console.log(process.exitCode ? 'FAILED' : 'ALL OK');
process.exit();
