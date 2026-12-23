// Метка соцсети при первом входе (users.src) и статистика источников в админке.
// Запуск против локального `npm run dev` с ADMIN_EMAILS=boss@gmail.com в .dev.vars: node test/source.mjs
import http from 'node:http';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
const API = 'http://localhost:8787';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
const { publicKey, privateKey } = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const srv = http.createServer((q, r) => { r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify({ keys: [jwk] })); }).listen(8799);
const idTok = (sub, nonce) => new SignJWT({ email: sub + '@gmail.com', name: 'User ' + sub, nonce }).setProtectedHeader({ alg: 'RS256', kid: 'k1' })
  .setIssuer('https://accounts.google.com').setAudience('test-client.apps.googleusercontent.com').setSubject(sub).setIssuedAt().setExpirationTime('1h').sign(privateKey);
const post = (p, b, h = {}) => fetch(API + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(b) });
async function login(sub, extra = {}) {
  const r = await fetch(API + '/auth/google', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ id_token: await idTok(sub, 'N' + sub) }) });
  const code = /#login=([\w-]+)/.exec(r.headers.get('location') || '')?.[1];
  return (await post('/auth/exchange', { code, nonce: 'N' + sub, ...extra })).json();
}
const run = Date.now().toString(36);
const boss = await login('boss');
const A = { Authorization: 'Bearer ' + boss.token };
await login('tt' + run, { src: 'TikTok', campaign: 'bio' });
await login('ig' + run, { src: 'instagram' });
await login('no' + run);
await login('bad' + run, { src: '<script>alert(1)</script>' });
await login('tt' + run, { src: 'youtube' }); // повторный вход: метка не меняется
const users = (await (await fetch(API + '/admin/users', { headers: A })).json()).users;
const by = (s) => users.find((u) => u.email === s + run + '@gmail.com');
ok(by('tt').src === 'tiktok', 'метка из ссылки записана (в нижнем регистре)');
ok(by('ig').src === 'instagram', 'instagram');
ok(by('no').src === '', 'без метки — пусто');
ok(by('bad').src === 'scriptalert1script', 'метка очищена от лишних символов');
const st = await (await fetch(API + '/admin/stats', { headers: A })).json();
const today = Math.floor(Date.now() / 864e5);
const n = (s) => st.sources.filter((r) => r.d === today && r.src === s).reduce((a, r) => a + r.n, 0);
ok(n('tiktok') >= 1 && n('instagram') >= 1 && n('') >= 1, 'статистика источников по дням');
ok((await fetch(API + '/admin/stats', { headers: { Authorization: 'Bearer ' + (await login('x' + run)).token } })).status === 404, 'статистика только разработчику');
srv.close();
