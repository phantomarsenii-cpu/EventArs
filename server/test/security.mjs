// Проверка безопасности: «хакер» пытается достать или испортить чужие данные. Против свежего локального сервера: node test/security.mjs
import http from 'node:http';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
const API = 'http://localhost:8787';
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('ДЫРА ', m); } else console.log('ok   ', m); };
const { publicKey, privateKey } = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
http.createServer((q, r) => { r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify({ keys: [jwk] })); }).listen(8799).unref();
const tok = (sub, nonce) => new SignJWT({ email: sub + '@example.com', name: sub, nonce }).setProtectedHeader({ alg: 'RS256', kid: 'k1' })
  .setIssuer('https://accounts.google.com').setAudience('test-client.apps.googleusercontent.com').setSubject(sub).setIssuedAt().setExpirationTime('1h').sign(privateKey);
const req = (p, b, h = {}, m = 'POST') => fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b === undefined ? undefined : JSON.stringify(b) });
const get = (p, h) => fetch(API + p, { headers: h });
async function session(sub) {
  const r = await fetch(API + '/auth/google', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ credential: await tok(sub, 'N' + sub) }) });
  const code = r.headers.get('location').split('#login=')[1];
  const s = await (await req('/auth/exchange', { code, nonce: 'N' + sub })).json();
  return { h: { Authorization: 'Bearer ' + s.token }, id: s.user.id, token: s.token };
}
const t = Date.now();
const O = await session('owner' + t), V = await session('viewer' + t), M = await session('mgr' + t), X = await session('hacker' + t);
const CO = (await (await get('/companies', O.h)).json()).companies[0].id;
const bk = (id, u, extra = {}) => ({ kind: 'booking', id, updated: u, data: { id, venue: 'v1', date: '2027-01-10', client: 'Анна', phone: '+48 500 000 000', total: 1000, paid: 0, updatedAt: u, ...extra } });
await req('/sync', { company: CO, since: 0, changes: [{ kind: 'venue', id: 'v1', updated: 1, data: { id: 'v1', name: 'Зал', color: '#6738F5' } }, bk('b1', 1)] }, O.h);
const join = async (who, role, perms) => { const i = await (await req(`/companies/${CO}/invites`, { role, perms }, O.h)).json(); await req('/invites/' + i.token + '/accept', {}, who.h); return i; };
const invV = await join(V, 'viewer', []);
await join(M, 'manager', ['create', 'edit', 'cancel']);
const pending = await (await req(`/companies/${CO}/invites`, { role: 'manager' }, O.h)).json();

console.log('\n— 1. Посторонний знает id чужой компании и пробует всё подряд —');
const codes = async (list) => Promise.all(list.map(async ([p, b, m]) => (m === 'GET' ? await get(p, X.h) : await req(p, b, X.h, m)).status));
const tries = [
  ['/sync', { company: CO, since: 0, changes: [] }, 'POST'],
  ['/sync', { company: CO, since: 0, changes: [bk('b1', 99, { client: 'взлом' })] }, 'POST'],
  ['/me?company=' + CO, undefined, 'GET'],
  [`/companies/${CO}/members`, undefined, 'GET'],
  [`/companies/${CO}/invites`, undefined, 'GET'],
  [`/companies/${CO}/invites`, { role: 'admin' }, 'POST'],
  [`/companies/${CO}/invites/${pending.id}`, undefined, 'DELETE'],
  [`/companies/${CO}/members/${V.id}`, { role: 'admin', perms: ['team'] }, 'PUT'],
  [`/companies/${CO}/members/${V.id}`, undefined, 'DELETE'],
  [`/companies/${CO}/members/${X.id}`, { role: 'admin', perms: ['team'] }, 'PUT'],
  [`/companies/${CO}`, { name: 'Взломано' }, 'PUT'],
  [`/companies/${CO}`, { currency: 'USD' }, 'PUT'],
  [`/companies/${CO}/billing`, undefined, 'GET'],
  [`/companies/${CO}/checkout`, { plan: 'month' }, 'POST'],
  [`/companies/${CO}/portal`, {}, 'POST'],
  ['/admin/overview', undefined, 'GET'],
  ['/admin/payments', undefined, 'GET'],
  [`/admin/companies/${CO}/extend`, { months: 12 }, 'POST'],
  ['/admin/settings', { x: 1 }, 'PUT'],
];
const st = await codes(tries);
tries.forEach(([p, , m], i) => ok([401, 403, 404, 503].includes(st[i]), `${m} ${p.replace(CO, 'ЧУЖАЯ').replace(V.id, 'ЕЁ_УЧАСТНИК').replace(X.id, 'Я')} → ${st[i]}`));
// SQL-инъекции в адресе и в теле
for (const evil of [`' OR '1'='1`, `${CO}' --`, `${CO}%27%20OR%201=1`, '../' + CO, CO + '/../' + CO]) {
  const a = await req('/sync', { company: evil, since: 0, changes: [] }, X.h);
  const b = await get('/companies/' + encodeURIComponent(evil) + '/members', X.h);
  ok(a.status === 403 && [403, 404].includes(b.status), `подмена id «${evil.replace(CO, 'ЧУЖАЯ')}» → ${a.status}/${b.status}`);
}
// своя компания, а участник/приглашение — чужие
const XC = (await (await get('/companies', X.h)).json()).companies[0].id;
ok([403, 404].includes((await req(`/companies/${XC}/members/${O.id}`, { role: 'viewer', perms: [] }, X.h, 'PUT')).status), 'в своей компании нельзя тронуть владельца чужой');
await req(`/companies/${XC}/invites/${pending.id}`, undefined, X.h, 'DELETE');
ok((await (await get(`/companies/${CO}/invites`, O.h)).json()).invites.some((i) => i.id === pending.id), 'чужое приглашение не удаляется «через свою» компанию');
const after = await (await req('/sync', { company: CO, since: 0, changes: [] }, O.h)).json();
ok(after.changes.find((c) => c.id === 'b1').data.client === 'Анна', 'бронь владельца не изменилась');
ok((await (await get('/companies', O.h)).json()).companies[0].name !== 'Взломано', 'название не изменилось');

console.log('\n— 2. Участник с правами «просмотр» пытается больше, чем можно —');
let r = await (await req('/sync', { company: CO, since: 0, changes: [bk('b1', 50, { client: 'Изменил' }), bk('new1', 50), { kind: 'booking', id: 'b1', updated: 51, data: null }, { kind: 'venue', id: 'v1', updated: 50, data: { id: 'v1', name: 'Мой зал' } }] }, V.h)).json();
ok(r.restore?.length === 3 || r.rejected?.length >= 3 || (r.restore && r.restore.length >= 3), 'просмотр: правка, создание, удаление и помещение — отклонены (' + JSON.stringify((r.restore || []).map((x) => x.id)) + ')');
ok((await req(`/companies/${CO}/members/${V.id}`, { role: 'admin', perms: ['create', 'edit', 'cancel', 'delete', 'venues', 'team'] }, V.h, 'PUT')).status === 403, 'просмотр не повышает себя');
ok((await req(`/companies/${CO}/invites`, { role: 'admin', perms: ['team'] }, V.h)).status === 403, 'просмотр не приглашает');
ok((await req(`/companies/${CO}`, { name: 'x' }, V.h, 'PUT')).status === 403, 'просмотр не переименовывает');
ok((await req(`/companies/${CO}/checkout`, { plan: 'month' }, V.h)).status === 403, 'просмотр не оформляет оплату');
console.log('\n— 3. Менеджер пытается расширить права —');
ok((await req(`/companies/${CO}/members/${M.id}`, { role: 'admin', perms: ['team', 'delete', 'venues'] }, M.h, 'PUT')).status === 403, 'менеджер не повышает себя');
ok((await req(`/companies/${CO}/members/${V.id}`, { role: 'manager', perms: ['create'] }, M.h, 'PUT')).status === 403, 'менеджер не меняет права других');
ok((await req(`/companies/${CO}/members/${O.id}`, undefined, M.h, 'DELETE')).status === 403, 'менеджер не удаляет владельца');
r = await (await req('/sync', { company: CO, since: 0, changes: [{ kind: 'booking', id: 'b1', updated: 60, data: null }, { kind: 'venue', id: 'v9', updated: 60, data: { id: 'v9', name: 'x' } }] }, M.h)).json();
ok((r.restore || []).length === 2, 'менеджер не удаляет брони и не создаёт помещения');
r = await (await req('/sync', { company: CO, since: 0, changes: [{ kind: 'zzz', id: 'q', updated: 1, data: { id: 'q' } }] }, M.h));
ok(r.status === 400, 'неизвестный тип записи отклонён');
r = await (await req('/sync', { company: CO, since: 0, changes: [{ kind: 'booking', id: 'q1', updated: 1, data: { id: 'другое' } }] }, M.h));
ok(r.status === 400, 'id записи не совпадает — отклонено');

console.log('\n— 4. Ссылки-приглашения, сессии, перенос —');
ok((await req('/invites/' + invV.token + '/accept', {}, X.h)).status === 410, 'чужое использованное приглашение не срабатывает повторно');
ok((await get('/invites/' + 'A'.repeat(32), {})).status === 404, 'выдуманное приглашение — 404');
ok((await req('/sync', { since: 0, changes: [] }, { Authorization: 'Bearer ' + O.token.slice(0, -2) + 'xx' })).status === 401, 'поддельный токен сессии — 401');
const X2 = await session('hacker2' + t);
await req('/auth/logout', {}, X2.h);
ok((await req('/sync', { since: 0, changes: [] }, X2.h)).status === 401, 'после выхода токен больше не работает');
ok((await req('/sync', { since: 0, changes: [] }, { Authorization: 'Bearer ' + O.id })).status === 401, 'id пользователя вместо токена — 401');
const tr = await (await req('/transfer', { app: 'EventArs', data: { venues: [], bookings: [] } })).json();
ok((await get('/transfer/' + tr.code)).status === 200 && (await get('/transfer/' + tr.code)).status === 404, 'код переноса одноразовый');
let hits = 0; for (let i = 0; i < 40; i++) { const c = Math.random().toString(36).slice(2, 6).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase(); if ((await get('/transfer/' + c)).status !== 404) hits++; }
ok(hits === 0, 'перебор кодов переноса ничего не находит (40 попыток)');
// подделка входа: чужая подпись, чужое приложение, просроченный
const bad = await fetch(API + '/auth/google', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ credential: await new SignJWT({ email: 'owner' + t + '@example.com', nonce: 'n' }).setProtectedHeader({ alg: 'HS256' }).setIssuer('https://accounts.google.com').setAudience('test-client.apps.googleusercontent.com').setSubject('owner' + t).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode('k'.repeat(32))) }) });
ok(bad.headers.get('location')?.endsWith('#loginError=1'), 'вход с поддельным токеном Google (HS256) отклонён');
const none = 'eyJhbGciOiJub25lIn0.' + Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'test-client.apps.googleusercontent.com', sub: 'owner' + t, exp: 9e9 })).toString('base64url') + '.';
const bn = await fetch(API + '/auth/google', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ credential: none }) });
ok(bn.headers.get('location')?.endsWith('#loginError=1'), 'вход с неподписанным токеном (alg none) отклонён');

console.log('\n— 5. Злоупотребления —');
const pr = await req('/push/register', { subscription: { endpoint: 'https://evil.example.com/collect', keys: { p256dh: 'BAAA', auth: 'AAAA' } } });
ok(pr.status === 400, 'push: чужой адрес вместо push-сервиса → ' + pr.status);
let made = 0; for (let i = 0; i < 30; i++) if ((await req('/companies', { name: 'спам ' + i }, X.h)).status === 200) made++;
ok(made < 30, 'создание компаний ограничено (создано ' + made + ' из 30)');
const cors = await fetch(API + '/health', { headers: { Origin: 'https://evil.example.com' } });
ok(!cors.headers.get('access-control-allow-origin'), 'CORS: чужой сайт не получает доступ');
console.log(fails ? `\nНАЙДЕНО ПРОБЛЕМ: ${fails}` : '\nВСЁ ЗАКРЫТО');
process.exit(fails ? 1 : 0);
