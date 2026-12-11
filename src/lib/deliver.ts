import { getMeta, readAll, setMeta } from '../db/db';
import { browserLang, makeI18n } from '../i18n/core';
import { dueReminders, noteText, NOTIFY_DEFAULT, type NotifySettings } from './notify';

export type Show = (title: string, o: NotificationOptions & { data?: unknown }) => Promise<void>;
const MAX_PER_RUN = 5;

/**
 * Показывает наступившие напоминания, которые ещё не показывались.
 * Работает и в приложении, и в service worker (фон на Android, push с сервера).
 * baseline = true — только запомнить текущие как показанные (при включении, чтобы не засыпать старыми).
 */
export async function deliver(show: Show | null, now = Date.now(), baseline = false): Promise<number> {
  const s = await getMeta<NotifySettings>('notify', NOTIFY_DEFAULT);
  if (!s.on) return 0;
  const [data, lb, lp, sent] = await Promise.all([readAll(), getMeta<number>('lastBackup', 0), getMeta<string>('lang', 'auto'), getMeta<string[]>('sent', [])]);
  const i = makeI18n(lp === 'ru' || lp === 'pl' ? lp : browserLang());
  const done = new Set(sent);
  const due = dueReminders(data, s, now, lb).filter((x) => !done.has(x.tag));
  let n = 0;
  for (const x of due) {
    if (!baseline && show && n < MAX_PER_RUN) {
      const tx = noteText(x, data, i.t, i.fmtMid, i.money, i.fmtDay, lb);
      try {
        await show(tx.title, { body: tx.body, tag: x.tag, icon: 'icon-192.png', badge: 'favicon.png', data: { url: tx.url } });
        n++;
      } catch { continue; }
    }
    done.add(x.tag);
  }
  if (due.length) await setMeta('sent', [...done].slice(-400));
  return n;
}
