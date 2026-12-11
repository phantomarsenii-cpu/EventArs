import { importJWK, SignJWT } from 'jose';
import { enc } from './util';

/**
 * Web Push по стандарту: шифрование RFC 8291 (aes128gcm) + подпись VAPID (RFC 8292).
 * Работает с Chrome/Android (FCM), Firefox, Safari на iPhone/iPad/Mac (Apple Push).
 */
export interface Sub { endpoint: string; p256dh: string; auth: string }
export type Note = { title: string; body: string; tag: string; url: string };
interface PushEnv { VAPID_PUBLIC: string; VAPID_PRIVATE: string; VAPID_SUBJECT: string; PUSH_TEST_REWRITE?: string }

const b64d = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
function cat(...a: (Uint8Array | number[])[]) {
  const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of a) { out.set(x, o); o += x.length; }
  return out;
}
async function hmac(key: Uint8Array, data: Uint8Array) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

export async function encrypt(plain: Uint8Array, p256dh: string, auth: string): Promise<Uint8Array> {
  const uaPub = b64d(p256dh);
  const as = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const asPub = new Uint8Array((await crypto.subtle.exportKey('raw', as.publicKey)) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as SubtleCryptoDeriveKeyAlgorithm, as.privateKey, 256));
  const ikm = await hmac(await hmac(b64d(auth), ecdh), cat(enc.encode('WebPush: info\0'), uaPub, asPub, [1]));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode('Content-Encoding: aes128gcm\0'), [1]))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode('Content-Encoding: nonce\0'), [1]))).slice(0, 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(plain, [2])));
  const head = new Uint8Array(21 + asPub.length);
  head.set(salt);
  new DataView(head.buffer).setUint32(16, 4096);
  head[20] = asPub.length;
  head.set(asPub, 21);
  return cat(head, ct);
}

/**
 * Адреса настоящих push-сервисов браузеров. Устройство может прислать только такой адрес —
 * иначе сервер можно было бы заставить отправлять запросы на любой сайт.
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
export function pushEndpointOk(endpoint: string, testPrefix?: string): boolean {
  if (testPrefix && endpoint.startsWith(testPrefix)) return true;
  let u: URL;
  try { u = new URL(endpoint); } catch { return false; }
  return u.protocol === 'https:' && !u.port && !u.username && PUSH_HOSTS.some((h) => h.test(u.hostname));
}

let signKey: CryptoKey | Uint8Array | null = null;
async function vapid(env: PushEnv, endpoint: string) {
  signKey ??= await importJWK(JSON.parse(env.VAPID_PRIVATE), 'ES256');
  const jwt = await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', typ: 'JWT' })
    .setAudience(new URL(endpoint).origin)
    .setSubject(env.VAPID_SUBJECT)
    .setExpirationTime('12h')
    .sign(signKey);
  return `vapid t=${jwt}, k=${env.VAPID_PUBLIC}`;
}

/** Ограничиваем текст, чтобы сообщение влезло в лимит push-сервисов (4 КБ). */
function fit(n: Note): Uint8Array {
  let note = { ...n };
  let b = enc.encode(JSON.stringify(note));
  while (b.length > 3000 && note.body.length > 0) { note = { ...note, body: note.body.slice(0, Math.floor(note.body.length * 0.7)) }; b = enc.encode(JSON.stringify(note)); }
  if (b.length > 3000) b = enc.encode(JSON.stringify({ ...note, title: note.title.slice(0, 100) }));
  return b;
}

/** Отправить одно уведомление. Возвращает статус ответа push-сервиса (201 — принято). */
export async function sendPush(env: PushEnv, s: Sub, note: Note, ttl = 6 * 3600): Promise<number> {
  if (!pushEndpointOk(s.endpoint, env.PUSH_TEST_REWRITE?.split(' ')[0])) return 400; // не push-сервис — не отправляем
  const body = await encrypt(fit(note), s.p256dh, s.auth);
  let url = s.endpoint;
  if (env.PUSH_TEST_REWRITE) { const [a, b] = env.PUSH_TEST_REWRITE.split(' '); if (url.startsWith(a)) url = b + url.slice(a.length); }
  const r = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: await vapid(env, s.endpoint),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttl),
      Urgency: 'high',
    },
    body,
  });
  return r.status;
}
