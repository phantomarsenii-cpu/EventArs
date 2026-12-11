import { delMeta, getMeta, readAll, setMeta } from '../db/db';
import { browserLang, isLang, makeI18n, type NotePack } from '../i18n/core';
import { api, ApiError, cloudOn, getAuth, serverConfig } from './api';
import { noteText, NOTIFY_DEFAULT, upcoming, type NotifySettings } from './notify';

/**
 * Push через сервер: напоминания приходят, даже когда приложение закрыто.
 * Устройство подписывается и отправляет серверу расписание (время + готовый текст).
 */
export interface PushDevice { device: string; secret: string; endpoint: string }
export const getDevice = () => getMeta<PushDevice | null>('pushDevice', null);
export const pushSupported = () => cloudOn() && 'serviceWorker' in navigator && 'PushManager' in window;

const b64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));

const within = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

/** Подписаться (разрешение на уведомления уже дано). Не дольше 20 секунд — интерфейс не должен зависать. */
export const enablePush = (): Promise<boolean> => within(enablePush_(), 20_000).catch(() => false);

async function enablePush_(): Promise<boolean> {
  if (!pushSupported()) return false;
  try {
    const cfg = await serverConfig();
    if (!cfg?.vapidPublic) return false;
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub, cfg.vapidPublic)) { await sub.unsubscribe(); sub = null; }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(cfg.vapidPublic) });
    const old = await getDevice();
    if (old && old.endpoint === sub.endpoint) return true;
    const r = await api<{ device: string; secret: string }>('/push/register', { body: { subscription: sub.toJSON() }, auth: await getAuth() });
    await setMeta('pushDevice', { ...r, endpoint: sub.endpoint });
    return true;
  } catch (e) {
    console.warn('push subscribe failed', e);
    return false;
  }
}

function sameKey(sub: PushSubscription, vapid: string) {
  const k = sub.options?.applicationServerKey;
  if (!k) return true;
  const a = new Uint8Array(k), b = b64(vapid);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export async function disablePush() {
  const d = await getDevice();
  await delMeta('pushDevice');
  if (d) api('/push', { method: 'DELETE', device: d }).catch(() => {});
  try { await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe(); } catch { /* ignore */ }
}

/** Отправить серверу актуальное расписание напоминаний. */
export async function uploadSchedule(retry = true): Promise<boolean> {
  const d = await getDevice();
  if (!d) return false;
  const s = { ...NOTIFY_DEFAULT, ...(await getMeta<NotifySettings>('notify', NOTIFY_DEFAULT)) };
  const auth = await getAuth();
  const [data, lb, lp, sent] = await Promise.all([readAll(), getMeta<number>('lastBackup', 0), getMeta<string>('lang', 'auto'), getMeta<string[]>('sent', [])]);
  const pack = await getMeta<NotePack | null>('notePack', null);
  const L = isLang(lp) ? lp : browserLang();
  const i = makeI18n(L, pack?.currency || 'EUR', pack && pack.lang === L ? pack.dict : undefined);
  // с облаком бэкап делается сам — напоминание о файле не нужно
  const rules = auth ? { ...s, backup: false } : s;
  const items = upcoming(data, rules, Date.now(), lb, new Set(sent)).slice(0, 500).map((x) => {
    const t = noteText(x, data, i.t, i.fmtMid, i.money, i.fmtDay, lb);
    return { tag: x.tag, at: x.at, title: t.title, body: t.body, url: t.url };
  });
  try {
    await api('/push/schedule', { method: 'PUT', body: { items }, device: d, auth });
    return true;
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && retry) {
      // сервер забыл устройство (например, подписка истекла) — подписываемся заново
      await delMeta('pushDevice');
      if (await enablePush()) return uploadSchedule(false);
    }
    return false;
  }
}

/** Пробное уведомление через сервер — проверка всей цепочки. */
export async function testPush(title: string, body: string): Promise<boolean> {
  const d = await getDevice();
  if (!d) return false;
  try { return (await api<{ ok: boolean }>('/push/test', { body: { title, body }, device: d })).ok; } catch { return false; }
}
