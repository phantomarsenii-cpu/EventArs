import { telOf } from './booking';

/** Сообщение клиенту: WhatsApp, SMS, «Поделиться» (Telegram, Viber и др.), копирование. */
const digits = (phone: string) => telOf(phone).replace(/^\+/, '').replace(/^00/, '');
export const waUrl = (phone: string, text: string) => `https://wa.me/${digits(phone)}?text=${encodeURIComponent(text)}`;
/** «?&body=» понимают и iPhone, и Android. */
export const smsUrl = (phone: string, text: string) => `sms:${telOf(phone)}?&body=${encodeURIComponent(text)}`;
export const canShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';
export const shareText = (text: string) => navigator.share({ text }).then(() => true, () => false);
export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* нет доступа */ }
  try {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove();
    return ok;
  } catch { return false; }
}
export const openExt = (url: string) => { const w = window.open(url, '_blank', 'noopener'); if (!w) location.href = url; };
