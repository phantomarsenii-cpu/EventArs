// Сценарии сервера против локального `npm run dev` (нужен .dev.vars, см. README). Запуск: node test/api.mjs
import http from 'node:http';
import crypto from 'node:crypto';
const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
const uaPub = ua.getPublicKey(); const authSecret = crypto.randomBytes(16);
const b64u = (b) => Buffer.from(b).toString('base64url');
const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
function decrypt(buf) { // RFC 8291 aes128gcm
  const salt = buf.subarray(0, 16), idlen = buf[20], asPub = buf.subarray(21, 21 + idlen), ct = buf.subarray(21 + idlen);
  const ecdh = ua.computeSecret(asPub);
  const ikm = hmac(hmac(authSecret, ecdh), Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'binary')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'binary')).subarray(0, 12);
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const pt = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  return JSON.parse(pt.subarray(0, pt.lastIndexOf(2)).toString());
}
import { generateKeyPair, exportJWK, SignJWT, importJWK, jwtVerify } from 'jose';
const API = 'http://localhost:8787';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };

// mock Google JWKS
const { publicKey, privateKey } = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const other = await generateKeyPair('RS256');
http.createServer((q, r) => { r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify({ keys: [jwk] })); }).listen(8799);
// mock push service
const pushes = [];
http.createServer((q, r) => { let b = []; q.on('data', (c) => b.push(c)); q.on('end', () => { const raw = Buffer.concat(b);  let msg = null; try { msg = decrypt(raw); } catch (e) { msg = 'ERR ' + e.message; } pushes.push({ path: q.url, h: q.headers, len: raw.length, msg }); r.statusCode = q.url.includes('gone') ? 410 : 201; r.end(); }); }).listen(8798);

const idTok = (sub, nonce, key = privateKey, aud = 'test-client.apps.googleusercontent.com') =>
  new SignJWT({ email: sub + '@gmail.com', name: 'User ' + sub, nonce }).setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer('https://accounts.google.com').setAudience(aud).setSubject(sub).setIssuedAt().setExpirationTime('1h').sign(key);
const post = (p, b, h = {}, m = 'POST') => fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b === undefined ? undefined : JSON.stringify(b) });
async function login(sub, nonce) {
  const r = await fetch(API + '/auth/google', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ credential: await idTok(sub, nonce), g_csrf_token: 'x' }) });
  return r.headers.get('location');
}

// --- вход ---
let loc = await login('g1', 'N1');
ok(/^http:\/\/localhost:4179\/#login=/.test(loc), 'redirect with code');
let code = loc.split('#login=')[1];
ok((await post('/auth/exchange', { code, nonce: 'BAD' })).status === 401, 'wrong nonce rejected');
ok((await post('/auth/exchange', { code, nonce: 'N1' })).status === 401, 'code is single-use');
code = (await login('g1', 'N1')).split('#login=')[1];
const s1 = await (await post('/auth/exchange', { code, nonce: 'N1' })).json();
ok(s1.token && s1.user.email === 'g1@gmail.com', 'session issued');
ok(s1.fresh === true, 'первый вход нового аккаунта помечен как новый');
ok(!(await (await post('/auth/exchange', { code: (await login('g1', 'NF')).split('#login=')[1], nonce: 'NF' })).json()).fresh, 'второй вход — уже не новый');
const bad1 = await fetch(API + '/auth/google', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ credential: await idTok('g1', 'N1', other.privateKey) }) });
ok(bad1.headers.get('location').endsWith('#loginError=1'), 'forged token rejected');
const bad2 = await fetch(API + '/auth/google', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ credential: await idTok('g1', 'N1', privateKey, 'other-app') }) });
ok(bad2.headers.get('location').endsWith('#loginError=1'), 'foreign audience rejected');
// кнопка приложения: Google присылает поле id_token (OpenID Connect, form_post)
const oi = await fetch(API + '/auth/google', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ id_token: await idTok('g1', 'N9'), state: '' }) });
const oiCode = (oi.headers.get('location') || '').split('#login=')[1];
ok(oiCode && (await (await post('/auth/exchange', { code: oiCode, nonce: 'N9' })).json()).user.email === 'g1@gmail.com', 'id_token (app button) login');
const oiBad = await fetch(API + '/auth/google', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ id_token: await idTok('g1', 'N9', other.privateKey) }) });
ok(oiBad.headers.get('location').endsWith('#loginError=1'), 'forged id_token rejected');
const oiErr = await fetch(API + '/auth/google', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ error: 'access_denied' }) });
ok(oiErr.headers.get('location').endsWith('#loginError=1'), 'cancelled at Google → loginError');
// второе устройство того же аккаунта, и другой аккаунт
const s2 = await (await post('/auth/exchange', { code: (await login('g1', 'N2')).split('#login=')[1], nonce: 'N2' })).json();
const s3 = await (await post('/auth/exchange', { code: (await login('g2', 'N3')).split('#login=')[1], nonce: 'N3' })).json();
const A = { Authorization: 'Bearer ' + s1.token }, B = { Authorization: 'Bearer ' + s2.token }, C = { Authorization: 'Bearer ' + s3.token };
ok((await post('/sync', { since: 0, changes: [] }, { Authorization: 'Bearer nope' })).status === 401, 'bad session 401');
ok((await (await fetch(API + '/me', { headers: A })).json()).user.email === 'g1@gmail.com', '/me');

// --- синхронизация ---
const bk = (id, u, extra = {}) => ({ kind: 'booking', id, updated: u, data: { id, venue: 'v1', date: '2027-01-10', client: 'Anna', updatedAt: u, ...extra } });
let r = await (await post('/sync', { since: 0, changes: [{ kind: 'venue', id: 'v1', updated: 100, data: { id: 'v1', name: 'Sala' } }, bk('b1', 100)] }, A)).json();
const curA = r.cursor;
ok(r.changes.length === 2, 'A pushed 2');
r = await (await post('/sync', { since: 0, changes: [] }, B)).json();
ok(r.changes.length === 2 && r.changes.find((c) => c.id === 'b1').data.client === 'Anna', 'B pulled 2');
let curB = r.cursor;
r = await (await post('/sync', { since: curB, changes: [bk('b1', 200, { client: 'Anna B' })] }, B)).json(); curB = r.cursor;
r = await (await post('/sync', { since: curA, changes: [bk('b1', 150, { client: 'Anna old' })] }, A)).json();
ok(r.changes.length === 1 && r.changes[0].data.client === 'Anna B', 'last write wins (newer B kept, A gets it)');
let curA2 = r.cursor;
r = await (await post('/sync', { since: curB, changes: [{ kind: 'booking', id: 'b1', updated: 300, data: null }] }, B)).json();
r = await (await post('/sync', { since: curA2, changes: [] }, A)).json();
ok(r.changes.length === 1 && r.changes[0].data === null, 'deletion propagated');
r = await (await post('/sync', { since: 0, changes: [] }, C)).json();
ok(r.changes.length === 0, 'other account sees nothing');
// изоляция: другой аккаунт не может ни прочитать, ни изменить чужие брони, даже зная id
const uidA = (await (await fetch(API + '/me', { headers: A })).json()).user.id;
const D = { Authorization: 'Bearer ' + (await (await post('/auth/exchange', { code: (await login('g4', 'N9')).split('#login=')[1], nonce: 'N9' })).json()).token };
ok((await post('/sync', { company: uidA, since: 0, changes: [] }, D)).status === 403, 'чужой аккаунт не читает брони по id компании');
ok((await post('/sync', { company: uidA, since: 0, changes: [bk('b1', 999, { client: 'Hacker' })] }, D)).status === 403, 'чужой аккаунт не пишет в чужую компанию');
ok((await fetch(API + '/me?company=' + uidA, { headers: D })).status === 403, 'чужой аккаунт не видит даже число броней');
await post('/sync', { since: 0, changes: [bk('b1', 999, { client: 'D own' })] }, D);
r = await (await post('/sync', { since: 0, changes: [] }, A)).json();
ok(!r.changes.some((c) => c.data?.client === 'D own' || c.data?.client === 'Hacker'), 'бронь с тем же id у другого аккаунта к A не попадает');
r = await (await post('/sync', { since: 0, changes: [] }, D)).json();
ok(r.changes.length === 1 && r.changes[0].data.client === 'D own', 'у другого аккаунта — только своё');
ok((await post('/sync', { since: 0, changes: [{ kind: 'evil', id: 'x', updated: 1, data: {} }] }, A)).status === 400, 'invalid kind rejected');
ok((await post('/sync', { since: 0, changes: [{ kind: 'booking', id: 'x', updated: 1, data: { id: 'y' } }] }, A)).status === 400, 'id mismatch rejected');
// много записей — по страницам
const many = Array.from({ length: 450 }, (_, i) => bk('m' + i, 500));
await post('/sync', { since: 0, changes: many }, C);
let since = 0, got = 0, pages = 0, more = true;
while (more) { r = await (await post('/sync', { since, changes: [] }, C)).json(); got += r.changes.length; since = r.cursor; more = r.more; pages++; }
ok(got === 450 && pages === 3, `pagination ${got} in ${pages} pages`);

// --- push ---
const reg = async (ep, h = {}) => (await post('/push/register', { subscription: { endpoint: ep, keys: { p256dh: b64u(uaPub), auth: b64u(authSecret) } } }, h)).json();
for (const ep of ['https://evil.example.com/collect', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x'])
  ok((await post('/push/register', { subscription: { endpoint: ep, keys: { p256dh: b64u(uaPub), auth: b64u(authSecret) } } })).status === 400, 'push: не push-сервис отклонён — ' + ep);
const d1 = await reg('https://push.test/p1');
const D1 = { 'X-Device': d1.device, 'X-Device-Secret': d1.secret };
const now = Date.now();
r = await post('/push/schedule', { items: [
  { tag: 'soon:b1', at: now - 60e3, title: 'Скоро бронь', body: 'Анна', url: '#calendar' },
  { tag: 'day:b2', at: now + 36e5, title: 'Завтра', body: '', url: '#calendar' },
  { tag: 'old', at: now - 13 * 36e5, title: 'Старое', body: '', url: '#calendar' },
] }, D1, 'PUT');
ok(r.status === 200, 'schedule uploaded');
ok((await post('/push/schedule', { items: [] }, { 'X-Device': d1.device, 'X-Device-Secret': 'wrong' }, 'PUT')).status === 401, 'device secret checked');
const cron = () => fetch(API + '/__scheduled?cron=*+*+*+*+*');
await cron(); await new Promise((z) => setTimeout(z, 1500));
ok(pushes.length === 1 && pushes[0].path === '/p1', 'due reminder pushed (stale skipped)');
ok(/^vapid t=/.test(pushes[0].h.authorization || '') && pushes[0].h['content-encoding'] === 'aes128gcm' && pushes[0].len > 0, 'vapid + encrypted payload');
const vt = /t=([^,]+), k=(.+)$/.exec(pushes[0].h.authorization);
const vk = await importJWK({ kty: 'EC', crv: 'P-256', x: 'YqXzhiIdTy-mbWyB1dNreHCteYJgdIRvWlrTTx0P8a4', y: '0JqShv0FKQUqT93_-UX8sgx-EAes9Ktt85jxHywX7-s' }, 'ES256');
const vv = await jwtVerify(vt[1], vk).catch((e) => ({ err: e.message }));
ok(vv.payload?.aud === 'https://push.test' && /^https:/.test(vv.payload.sub) && pushes[0].h.ttl && pushes[0].h.urgency === 'high', 'VAPID JWT valid: ' + JSON.stringify(vv.payload || vv));
ok(pushes[0].msg?.title === 'Скоро бронь' && pushes[0].msg.body === 'Анна' && pushes[0].msg.tag === 'soon:b1', 'payload decrypts: ' + JSON.stringify(pushes[0].msg));
await post('/push/schedule', { items: [{ tag: 'soon:b1', at: now - 60e3, title: 'Скоро бронь', body: 'Анна', url: '#calendar' }] }, D1, 'PUT');
await cron(); await new Promise((z) => setTimeout(z, 1500));
ok(pushes.length === 1, 'no repeat after re-upload');
// аккаунт: два устройства получают одно напоминание
const d2 = await reg('https://push.test/p2', B);
const dg = await reg('https://push.test/gone', A);
await post('/push/schedule', { items: [{ tag: 'acc:1', at: Date.now() - 1000, title: 'Общее', body: '', url: '#calendar' }] }, { ...D1, ...A }, 'PUT');
await cron(); await new Promise((z) => setTimeout(z, 1500));
const paths = pushes.slice(1).map((p) => p.path).sort();
ok(JSON.stringify(paths) === JSON.stringify(['/gone', '/p1', '/p2']), 'account reminder to all devices: ' + paths);
ok((await post('/push/test', {}, { 'X-Device': dg.device, 'X-Device-Secret': dg.secret })).status === 401, 'expired subscription removed');
// --- команды и роли ---
const get = async (p, h) => (await fetch(API + p, { headers: h })).json();
let cs = (await get('/companies', A)).companies;
ok(cs.length === 1 && cs[0].personal && cs[0].role === 'owner', 'личная компания, роль владелец');
const CO = cs[0].id;
let inv = await (await post(`/companies/${CO}/invites`, { role: 'manager' }, A)).json();
ok(inv.token && inv.url.includes('#invite=' + inv.token), 'приглашение-ссылка создана');
const pv = await get('/invites/' + inv.token, {});
ok(pv.company && pv.role === 'manager', 'превью приглашения без входа: ' + JSON.stringify(pv));
ok((await post('/invites/' + inv.token + '/accept', {}, {})).status === 401, 'принять без входа нельзя');
const acc = await (await post('/invites/' + inv.token + '/accept', {}, C)).json();
ok(acc.company === CO && acc.role === 'manager', 'C принял приглашение как менеджер');
ok((await post('/invites/' + inv.token + '/accept', {}, C)).status === 410, 'приглашение одноразовое');
cs = (await get('/companies', C)).companies;
ok(cs.length === 2 && cs.find((c) => c.id === CO)?.role === 'manager', 'у C две компании: своя и чужая');
// менеджер: брони можно, помещения и удаление броней — нет
r = await (await post('/sync', { company: CO, since: 0, changes: [] }, C)).json();
ok(r.role === 'manager' && r.changes.some((c) => c.id === 'v1'), 'менеджер видит данные компании');
r = await (await post('/sync', { company: CO, since: 0, changes: [bk('mgr1', 9000), { kind: 'venue', id: 'v1', updated: 9000, data: { id: 'v1', name: 'Взлом' } }, { kind: 'booking', id: 'mgr1', updated: 9001, data: null }] }, C)).json();
ok(r.restore.length === 2 && r.restore.find((x) => x.id === 'v1').data.name === 'Sala', 'менеджеру: помещение и удаление отклонены, сервер вернул свою версию');
r = await (await post('/sync', { company: CO, since: 0, changes: [] }, A)).json();
ok(r.changes.find((c) => c.id === 'mgr1')?.data?.client === 'Anna' && r.changes.find((c) => c.id === 'v1').data.name === 'Sala', 'владелец видит бронь менеджера, помещение не тронуто');
ok((await post(`/companies/${CO}/invites`, { role: 'viewer' }, C)).status === 403, 'менеджер не может приглашать');
ok((await (await fetch(API + `/companies/${CO}/members`, { headers: C })).json()).members.length === 2, 'менеджер видит список команды');
// смена роли на «просмотр»
const cid = (await get(`/companies/${CO}/members`, A)).members.find((m) => !m.me).id;
ok((await post(`/companies/${CO}/members/${cid}`, { role: 'viewer' }, A, 'PUT')).status === 200, 'владелец сменил роль на «просмотр»');
r = await (await post('/sync', { company: CO, since: 0, changes: [bk('view1', 9100)] }, C)).json();
ok(r.restore.length === 1 && r.restore[0].data === null, 'просмотр: изменения не принимаются');
// администратор
const s4 = await (await post('/auth/exchange', { code: (await login('g4', 'N4')).split('#login=')[1], nonce: 'N4' })).json();
const AD = { Authorization: 'Bearer ' + s4.token };
inv = await (await post(`/companies/${CO}/invites`, { role: 'admin' }, A)).json();
await post('/invites/' + inv.token + '/accept', {}, AD);
ok((await post(`/companies/${CO}/invites`, { role: 'admin', perms: ['create', 'team'] }, AD)).status === 403, 'право «Команда» выдаёт только владелец');
ok((await post(`/companies/${CO}/invites`, { role: 'manager', perms: ['create', 'oops'] }, A)).status === 400, 'неизвестное разрешение — ошибка');
ok((await post(`/companies/${CO}/invites`, { role: 'manager' }, AD)).status === 200, 'админ приглашает менеджера');
const owner = (await get(`/companies/${CO}/members`, AD)).members.find((m) => m.role === 'owner').id;
ok((await post(`/companies/${CO}/members/${owner}`, undefined, AD, 'DELETE')).status === 403, 'админ не может удалить владельца');
r = await (await post('/sync', { company: CO, since: 0, changes: [{ kind: 'venue', id: 'v2', updated: 9200, data: { id: 'v2', name: 'Админский' } }] }, AD)).json();
ok(r.restore.length === 0, 'админ может менять помещения');
// --- валюта компании: общая для команды, меняет владелец (или с правом «Команда») ---
const nm0 = (await get('/companies', A)).companies.find((c) => c.id === CO).name;
ok((await get('/companies', A)).companies.find((c) => c.id === CO).currency === null, 'валюта по умолчанию не задана');
ok((await get('/companies', A)).companies.every((c) => c.billing.status === 'free'), 'подписки выключены — у всех полный доступ');
ok((await (await fetch(API + '/billing/plans')).json()).enabled === false, 'подписки выключены — цены не запрашиваются');
ok((await fetch(API + '/admin/overview', { headers: A })).status === 404, 'админка без ADMIN_EMAILS закрыта');
ok((await post(`/companies/${CO}`, { currency: 'PLN' }, A, 'PUT')).status === 200, 'владелец задал валюту PLN');
let co = (await get('/companies', C)).companies.find((c) => c.id === CO);
ok(co.currency === 'PLN' && co.name === nm0, 'участник видит PLN, название не изменилось');
ok((await post(`/companies/${CO}`, { currency: 'USD' }, C, 'PUT')).status === 403, 'участник «просмотр» не меняет валюту');
ok((await post(`/companies/${CO}`, { currency: 'zł' }, A, 'PUT')).status === 400, 'неверный код валюты — ошибка');
ok((await post(`/companies/${CO}`, { currency: 'pln1' }, A, 'PUT')).status === 400, 'неверный код валюты (2) — ошибка');
const X = { Authorization: 'Bearer ' + (await (await post('/auth/exchange', { code: (await login('g7', 'N7')).split('#login=')[1], nonce: 'N7' })).json()).token };
ok((await post(`/companies/${CO}`, { currency: 'EUR' }, X, 'PUT')).status === 403, 'чужой не меняет валюту');
ok(!(await get('/companies', X)).companies.some((c) => c.id === CO), 'чужой не видит валюту чужой компании');
ok((await get('/companies', A)).companies.find((c) => c.id === CO).currency === 'PLN', 'после отказов осталась PLN');
ok((await post(`/companies/${CO}`, { currency: null }, A, 'PUT')).status === 200 && (await get('/companies', A)).companies.find((c) => c.id === CO).currency === null, 'сброс на «по региону»');
await post(`/companies/${CO}`, { currency: 'UAH' }, A, 'PUT');
ok((await post(`/companies/${CO}/members/${cid}`, undefined, AD, 'DELETE')).status === 200, 'админ удалил участника «просмотр»');
ok((await post('/sync', { company: CO, since: 0, changes: [] }, C)).status === 403, 'удалённый участник больше не видит данные');
ok((await post(`/companies/${CO}/members/${owner}`, undefined, A, 'DELETE')).status === 403, 'владелец не может выйти из своей компании');
const aid = (await get(`/companies/${CO}/members`, A)).members.find((m) => m.role === 'admin').id;
ok((await post(`/companies/${CO}/members/${aid}`, undefined, AD, 'DELETE')).status === 200, 'админ может выйти сам');
ok((await get(`/companies/${CO}/invites`, A)).invites.length === 1, 'активные приглашения видны владельцу');
const created = await (await post('/companies', { name: 'Второй бизнес' }, A)).json();
ok((await get('/companies', A)).companies.length === 2 && created.id, 'можно завести вторую компанию');
ok((await post('/sync', { company: created.id, since: 0, changes: [] }, C)).status === 403, 'чужой не видит вторую компанию');
// --- разрешения галочками ---
const s5 = await (await post('/auth/exchange', { code: (await login('g5', 'N5')).split('#login=')[1], nonce: 'N5' })).json();
const E = { Authorization: 'Bearer ' + s5.token };
inv = await (await post(`/companies/${CO}/invites`, { role: 'manager', perms: ['create'] }, A)).json();
ok(JSON.stringify(inv.perms) === '["create"]', 'приглашение с выбранными разрешениями');
ok(JSON.stringify((await get('/invites/' + inv.token, {})).perms) === '["create"]', 'разрешения видны в превью приглашения');
await post('/invites/' + inv.token + '/accept', {}, E);
const eid = (await get(`/companies/${CO}/members`, A)).members.find((m) => m.email === 'g5@gmail.com').id;
ok(JSON.stringify((await get(`/companies/${CO}/members`, A)).members.find((m) => m.id === eid).perms) === '["create"]', 'у участника только «создавать»');
r = await (await post('/sync', { company: CO, since: 0, changes: [bk('e1', 9300)] }, E)).json();
ok(r.restore.length === 0, 'создавать: новая бронь принята');
r = await (await post('/sync', { company: CO, since: 0, changes: [bk('e1', 9301, { client: 'Другой' })] }, E)).json();
ok(r.restore.length === 1 && r.restore[0].data.client === 'Anna', 'без «изменять»: правка брони отклонена');
r = await (await post('/sync', { company: CO, since: 0, changes: [bk('e1', 9302, { status: 'cancelled' })] }, E)).json();
ok(r.restore.length === 1, 'без «отменять»: отмена отклонена');
ok((await post(`/companies/${CO}/members/${eid}`, { role: 'manager', perms: ['create', 'cancel'] }, A, 'PUT')).status === 200, 'владелец добавил «отменять»');
r = await (await post('/sync', { company: CO, since: 0, changes: [bk('e1', 9303, { status: 'cancelled' })] }, E)).json();
ok(r.restore.length === 0, 'с «отменять»: отмена принята сразу');
r = await (await post('/sync', { company: CO, since: 0, changes: [bk('e1', 9304, { status: 'cancelled', client: 'Хитрый' })] }, E)).json();
ok(r.restore.length === 1, 'отмена вместе с правкой — нужна и «изменять»');
r = await (await post('/sync', { company: CO, since: 0, changes: [bk('e1', 9305, { status: 'cancelled', updatedAt: 1 })] }, E)).json();
ok(r.restore.length === 0, 'другое время изменения — не правка');
ok((await post(`/companies/${CO}/members/${eid}`, { role: 'manager', perms: [] }, A, 'PUT')).status === 200, 'владелец снял все галочки');
r = await (await post('/sync', { company: CO, since: 0, changes: [bk('e2', 9400)] }, E)).json();
ok(r.restore.length === 1 && r.perms.length === 0, 'без разрешений — только просмотр');
// --- «Только календарь» (уборщица, охрана): даты и помещения, без данных клиентов ---
ok((await post(`/companies/${CO}/members/${eid}`, { role: 'calendar', perms: ['create'], title: '  Уборщица ' }, A, 'PUT')).status === 200, 'роль «Только календарь» и своя должность');
const cm = (await get(`/companies/${CO}/members`, A)).members.find((m) => m.id === eid);
ok(cm.role === 'calendar' && cm.title === 'Уборщица' && cm.perms.length === 0, 'должность сохранена, галочек нет (даже если прислали)');
await post('/sync', { company: CO, since: 0, changes: [bk('cal1', 9500, { client: 'Секретная Анна', phone: '+48 111 222 333', note: 'код 4321', total: 7000, paid: 1500, deposit: 900, title: 'Свадьба Анны', start: '18:00', end: '23:00', guests: 80 }),
  { kind: 'wait', id: 'w1', updated: 9500, data: { id: 'w1', name: 'Ждущая Ольга', phone: '+48 999 888', date: '2027-01-10' } }] }, A);
const calAll = []; { let since = 0, more = true; while (more) { const x = await (await post('/sync', { company: CO, since, changes: [] }, E)).json(); calAll.push(...x.changes); since = x.cursor; more = x.more; } }
const calTxt = JSON.stringify(calAll);
ok(calAll.length > 0 && !/Секретная|111 222|4321|7000|1500|Свадьба|Ждущая|999 888|Anna|Другой|Хитрый/.test(calTxt), 'календарю не приходят имена, телефоны, суммы, заметки, лист ожидания');
const c1 = calAll.find((c) => c.id === 'cal1')?.data;
ok(c1 && c1.date === '2027-01-10' && c1.start === '18:00' && c1.end === '23:00' && c1.venue === 'v1' && c1.guests === 80, 'видно, когда и где бронь');
ok(!calAll.some((c) => c.kind === 'wait'), 'лист ожидания не отдаётся вовсе');
r = await (await post('/sync', { company: CO, since: 0, changes: [bk('cal2', 9600), bk('cal1', 9700, { status: 'cancelled' }), { kind: 'booking', id: 'e1', updated: 9800, data: null }] }, E)).json();
ok(r.restore.length === 3, 'ничего не может создать, изменить, удалить');
ok(!/Секретная|7000|Хитрый|Anna/.test(JSON.stringify(r.restore)), 'и в возвращённых версиях нет данных клиентов');
const pull = async (h, co) => { const all = []; let since = 0, more = true; while (more) { const x = await (await post('/sync', { company: co, since, changes: [] }, h)).json(); all.push(...x.changes); since = x.cursor; more = x.more; } return new Map(all.map((c) => [c.kind + ':' + c.id, c])); };
const ownerView = await pull(A, CO);
ok(ownerView.get('booking:cal1').data.client === 'Секретная Анна' && !ownerView.has('booking:cal2'), 'у владельца всё на месте, чужое не сохранилось');
inv = await (await post(`/companies/${CO}/invites`, { role: 'calendar', perms: ['create'], title: 'Охрана' }, A)).json();
ok(inv.role === 'calendar' && inv.title === 'Охрана' && inv.perms.length === 0, 'приглашение «Только календарь» с должностью');
ok((await get('/invites/' + inv.token, {})).title === 'Охрана', 'должность видна в приглашении');
ok((await post(`/companies/${CO}/members/${eid}`, { role: 'manager', perms: [] }, A, 'PUT')).status === 200 && (await get(`/companies/${CO}/members`, A)).members.find((m) => m.id === eid).title === 'Уборщица', 'старое приложение без title — должность не теряется');
await post('/sync', { company: CO, since: 0, changes: [{ kind: 'wait', id: 'w1', updated: 9900, data: null }] }, A); // дальше проверки корзины — только брони и залы
// --- перенос по коду (без аккаунта) ---
const big = 'x'.repeat(2_500_000); // больше одного куска
const backup = { app: 'EventArs', format: 1, exportedAt: 1, data: { venues: [{ id: 'tv', name: 'Перенос' }], bookings: [{ id: 'tb', venue: 'tv', note: big }] } };
const tr = await (await fetch(API + '/transfer', { method: 'POST', body: JSON.stringify(backup) })).json();
ok(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(tr.code), 'код переноса: ' + tr.code);
ok((await fetch(API + '/transfer', { method: 'POST', body: '{"app":"x"}' })).status === 400, 'не бэкап — отказ');
ok((await fetch(API + '/transfer/AAAA-AAAA')).status === 404, 'неверный код — 404');
const tg = await fetch(API + '/transfer/' + tr.code.toLowerCase().replace('-', ' '));
const gj = await tg.json();
ok(tg.status === 200 && gj.data.venues[0].name === 'Перенос' && gj.data.bookings[0].note.length === big.length, 'данные получены целиком (несколько кусков), код без учёта регистра');
ok((await fetch(API + '/transfer/' + tr.code)).status === 404, 'код одноразовый');
// защита от злоупотреблений: не больше 20 своих компаний
const SP = { Authorization: 'Bearer ' + (await (await post('/auth/exchange', { code: (await login('spam', 'NS')).split('#login=')[1], nonce: 'NS' })).json()).token };
await get('/companies', SP);
let made = 0; for (let i = 0; i < 22; i++) if ((await post('/companies', { name: 'c' + i }, SP)).status === 200) made++;
ok(made === 19, 'своих компаний не больше 20 (личная + 19), создано ещё ' + made);
// --- недавно удалённые: 14 дней в облаке, можно восстановить ---
import { execSync } from 'node:child_process';
const sql = (q) => execSync(`npx wrangler d1 execute eventars --local --command "${q}"`, { cwd: new URL('..', import.meta.url).pathname, stdio: 'pipe', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
let live = await pull(A, CO);
const before = [...live.values()].filter((c) => c.data);
ok(before.length >= 3, 'в компании есть записи: ' + before.length);
// «посторонний на телефоне» удаляет всё
r = await (await post('/sync', { company: CO, since: 0, changes: before.map((c) => ({ kind: c.kind, id: c.id, updated: 20000, data: null })) }, A)).json();
live = await pull(B, CO);
ok([...live.values()].every((c) => !c.data), 'удаление дошло до другого устройства');
let tr2 = await (await fetch(API + `/companies/${CO}/trash`, { headers: A })).json();
ok(tr2.days === 14 && before.every((c) => tr2.items.some((x) => x.kind === c.kind && x.id === c.id)) && tr2.items.some((x) => x.kind === 'venue' && x.name === 'Sala'), 'в «Недавно удалённых» всё удалённое: ' + tr2.items.length);
ok(!JSON.stringify(tr2).includes('receipt'), 'в списке нет фото и чеков — только краткие сведения');
ok((await fetch(API + `/companies/${CO}/trash`, { headers: D })).status === 403, 'чужой не видит удалённое');
ok((await fetch(API + `/companies/${CO}/trash`, { headers: E })).status === 403, 'участник без прав не видит удалённое');
ok((await post(`/companies/${CO}/trash/restore`, {}, D)).status === 403, 'чужой не восстанавливает');
const one = tr2.items.find((x) => x.kind === 'booking');
r = await (await post(`/companies/${CO}/trash/restore`, { keys: ['booking:' + one.id] }, A)).json();
ok(r.restored === 1, 'восстановлена одна бронь');
r = await (await post(`/companies/${CO}/trash/restore`, {}, A)).json();
ok(r.restored === tr2.items.length - 1, 'восстановлено всё остальное (и удалённое раньше): ' + r.restored);
live = await pull(B, CO);
ok(before.every((c) => JSON.stringify({ ...live.get(c.kind + ':' + c.id)?.data, updatedAt: 0 }) === JSON.stringify({ ...c.data, updatedAt: 0 })), 'на другом устройстве всё вернулось без изменений');
ok([...live.values()].filter((c) => c.data).every((c) => c.updated > 20000), 'восстановленное новее удаления — устройства его примут');
ok((await (await fetch(API + `/companies/${CO}/trash`, { headers: A })).json()).items.length === 0, 'корзина пуста после восстановления');
// через 14 дней удалённое стирается окончательно
await post('/sync', { company: CO, since: 0, changes: [{ kind: 'booking', id: one.id, updated: Date.now(), data: null }] }, A);
sql(`UPDATE records SET deleted_at=1 WHERE company_id='${CO}' AND deleted=1`);
await cron(); await new Promise((r) => setTimeout(r, 500));
ok((await (await fetch(API + `/companies/${CO}/trash`, { headers: A })).json()).items.length === 0, 'старше 14 дней — в корзине нет');
ok((await (await post(`/companies/${CO}/trash/restore`, {}, A)).json()).restored === 0, 'и восстановить нечего');
// удаление аккаунта: сразу выход везде, данные — через 14 дней; вход отменяет
ok((await post('/account', undefined, A, 'DELETE')).status === 200, 'account deleted');
ok((await post('/sync', { since: 0, changes: [] }, B)).status === 401, 'sessions gone');
const back = await (await post('/auth/exchange', { code: (await login('g1', 'NB')).split('#login=')[1], nonce: 'NB' })).json();
const AB = { Authorization: 'Bearer ' + back.token };
ok(back.undeleted === true && back.user.id === uidA && !back.fresh, 'вход в течение 14 дней отменил удаление');
ok((await get('/companies', AB)).companies.some((c) => c.id === CO) && [...(await pull(AB, CO)).values()].some((c) => c.data), 'компания и брони на месте');
ok(!(await (await post('/auth/exchange', { code: (await login('g1', 'NC')).split('#login=')[1], nonce: 'NC' })).json()).undeleted, 'обычный вход — без отметки');
ok((await post('/account', undefined, AB, 'DELETE')).status === 200, 'удалён снова');
sql(`UPDATE users SET delete_at=1 WHERE id='${uidA}'`);
await cron(); await new Promise((r) => setTimeout(r, 800));
const fresh = await (await post('/auth/exchange', { code: (await login('g1', 'ND')).split('#login=')[1], nonce: 'ND' })).json();
ok(fresh.user.id !== uidA && !fresh.undeleted, 'через 14 дней аккаунт удалён окончательно');
ok((await post('/sync', { company: CO, since: 0, changes: [] }, { Authorization: 'Bearer ' + fresh.token })).status === 403, 'старая компания стёрта');
process.exit();
