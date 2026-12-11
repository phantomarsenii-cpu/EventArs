import { span, venueOf } from './booking';
import { addD, pd, pdT } from './dates';
import type { Data } from './types';

/** Настройки уведомлений (хранятся в базе, их читает и service worker). */
export interface NotifySettings {
  on: boolean;
  /** Накануне брони, в 18:00 */
  dayBefore: boolean;
  /** За сколько часов до начала (0 — не напоминать) */
  hoursBefore: number;
  /** Нет задатка — за 3 дня */
  deposit: boolean;
  /** Пора сделать бэкап */
  backup: boolean;
}
export const NOTIFY_DEFAULT: NotifySettings = { on: false, dayBefore: true, hoursBefore: 2, deposit: true, backup: true };
export const HOURS = [1, 2, 3, 6];

export type DueKind = 'day' | 'soon' | 'deposit' | 'backup';
export interface Due { tag: string; kind: DueKind; at: number; until: number; bookingId?: string }

const WEEK = 7 * 864e5;

/**
 * Все будущие и текущие напоминания по правилам из настроек (без учёта «уже наступило»).
 * at — когда показать, until — до какого момента это ещё актуально.
 */
export function allReminders(d: Data, s: NotifySettings, now: number, lastBackup: number): Due[] {
  if (!s.on) return [];
  const out: Due[] = [];
  for (const b of d.bookings) {
    if (b.status === 'cancelled') continue;
    const [start] = span(b);
    if (start <= now) continue;
    const key = `${b.id}:${b.date}:${b.start}`;
    if (s.dayBefore) {
      const mid = pdT(b.date, '00:00');
      // 18:00 накануне; в сам день брони уже не «завтра» — там сработает «скоро»
      out.push({ tag: 'day:' + key, kind: 'day', at: mid - 6 * 36e5, until: Math.min(mid, start), bookingId: b.id });
    }
    if (s.hoursBefore > 0) out.push({ tag: `soon${s.hoursBefore}:` + key, kind: 'soon', at: start - s.hoursBefore * 36e5, until: start, bookingId: b.id });
    if (s.deposit && +b.deposit > 0 && +b.paid < +b.deposit) {
      out.push({ tag: 'dep:' + key + ':' + b.deposit, kind: 'deposit', at: pdT(dayStr(addD(pd(b.date), -3)), '10:00'), until: start, bookingId: b.id });
    }
  }
  if (s.backup && (d.venues.length || d.bookings.length)) {
    const at = (lastBackup || 0) + WEEK;
    const n = now >= at ? Math.floor((now - at) / WEEK) : 0;
    out.push({ tag: `bk:${lastBackup}:${n}`, kind: 'backup', at: at + n * WEEK, until: Infinity });
  }
  return out.filter((x) => now < x.until).sort((a, b) => a.at - b.at);
}

/**
 * Напоминания, у которых наступило время показа и которые ещё актуальны.
 * Повторно не показываются: у каждого свой tag, показанные запоминаются.
 */
export const dueReminders = (d: Data, s: NotifySettings, now: number, lastBackup: number): Due[] =>
  allReminders(d, s, now, lastBackup).filter((x) => now >= x.at);

/** Расписание для сервера: наступившие (отправить сразу) и будущие на horizon дней вперёд. */
export const upcoming = (d: Data, s: NotifySettings, now: number, lastBackup: number, sent: Set<string>, horizon = 45): Due[] =>
  allReminders(d, s, now, lastBackup)
    .filter((x) => !sent.has(x.tag) && x.at <= now + horizon * 864e5)
    .map((x) => ({ ...x, at: Math.max(x.at, now) }));

const dayStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Когда в ближайшее время наступит следующее напоминание (для таймера, пока приложение открыто). */
export function nextAt(d: Data, s: NotifySettings, now: number, lastBackup: number): number | null {
  if (!s.on) return null;
  const times: number[] = [];
  for (const b of d.bookings) {
    if (b.status === 'cancelled') continue;
    const [start] = span(b);
    if (start <= now) continue;
    if (s.dayBefore) times.push(pdT(b.date, '00:00') - 6 * 36e5);
    if (s.hoursBefore > 0) times.push(start - s.hoursBefore * 36e5);
    if (s.deposit && +b.deposit > 0 && +b.paid < +b.deposit) times.push(pdT(dayStr(addD(pd(b.date), -3)), '10:00'));
  }
  if (s.backup) times.push((lastBackup || 0) + WEEK);
  const f = times.filter((x) => x > now);
  return f.length ? Math.min(...f) : null;
}

export interface NoteText { title: string; body: string; url: string }
type T = (k: any, v?: Record<string, string | number>) => string;

/** Текст уведомления на языке пользователя. */
export function noteText(x: Due, d: Data, t: T, fmtMid: (d: Date) => string, money: (n: unknown) => string, fmtDay: (d: Date) => string, lastBackup: number): NoteText {
  if (x.kind === 'backup') return { title: t('nt_bkT'), body: t('nt_bkB', { d: lastBackup ? fmtDay(new Date(lastBackup)) : t('never') }), url: '#settings' };
  const b = d.bookings.find((y) => y.id === x.bookingId)!;
  const v = venueOf(d.venues, b.venue);
  const who = [b.client, b.title || t('ty_' + b.type)].filter(Boolean).join(' · ');
  const when = `${fmtMid(pd(b.date))}, ${b.start}–${b.end}`;
  if (x.kind === 'day') return { title: t('nt_dayT', { v: v.name, s: b.start }), body: `${when}\n${who}`, url: '#calendar' };
  if (x.kind === 'soon') return { title: t('nt_soonT', { v: v.name, s: b.start }), body: who + (+b.guests ? ` · ${b.guests} 👥` : ''), url: '#calendar' };
  return { title: t('nt_depT', { v: v.name }), body: `${when} · ${b.client}\n${t('nt_depB', { s: money(b.deposit) })}`, url: '#calendar' };
}
