import { API } from '../config';
import { isDemoId } from '../db/db';
import { makeBackup, parseBackup } from './backup';
import type { Data } from './types';

/**
 * Перенос броней по коду, без аккаунта: из браузера в приложение на главном экране
 * (на iPhone и iPad у него своё хранилище) или на другое устройство.
 * Сервер хранит данные до получения (один раз) или 24 часа.
 */
export class TransferError extends Error {}

export const ownData = (d: Data): Data => ({ venues: d.venues.filter((v) => !isDemoId(v.id)), bookings: d.bookings.filter((b) => !isDemoId(b.id)) });

export async function makeTransfer(d: Data): Promise<{ code: string; expires: number }> {
  const r = await fetch(API + '/transfer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: makeBackup(ownData(d)) });
  if (!r.ok) throw new TransferError('upload ' + r.status);
  return r.json();
}

/** Забрать данные по коду. null — код неверный, использован или истёк. */
export async function fetchTransfer(code: string): Promise<Data | null> {
  const c = normCode(code);
  if (c.length !== 8) return null;
  const r = await fetch(API + '/transfer/' + c);
  if (r.status === 404) return null;
  if (!r.ok) throw new TransferError('download ' + r.status);
  const p = parseBackup(await r.text());
  return p.ok ? p.data : null;
}

export const normCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');
/** Найти код в тексте (например, в буфере обмена). */
export const findCode = (s: string) => /([A-Z0-9]{4})[\s-]?([A-Z0-9]{4})/i.exec(s.trim())?.slice(1, 3).join('-').toUpperCase() || '';
