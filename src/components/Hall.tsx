import { useId } from 'react';
import type { Venue } from '../lib/types';

/** Рисованный зал с лучами и диско-шаром в цвете помещения. Если есть фото — показывает фото. */
export function Hall({ v }: { v: Pick<Venue, 'photo' | 'color'> }) {
  const raw = useId();
  if (v.photo && /^data:image\//.test(v.photo)) return <img src={v.photo} alt="" />;
  const c = /^#[0-9a-f]{6}$/i.test(v.color) ? v.color : '#6738F5';
  const u = 'h' + raw.replace(/[^a-zA-Z0-9]/g, '');
  let tb = '';
  for (let i = 0; i < 6; i++) {
    const x = 34 + i * 66;
    tb += `<rect x="${x - 30}" y="150" width="60" height="16" rx="5" fill="#141833"/><ellipse cx="${x}" cy="168" rx="20" ry="6" fill="#1E2346"/><circle cx="${x}" cy="164" r="2.2" fill="#FFD27A"/><circle cx="${x}" cy="164" r="7" fill="#FFD27A" opacity=".18"/>`;
  }
  let sp = '';
  for (let i = 0; i < 26; i++) {
    const a = (i * 137.5) % 400, b = ((i * 61) % 120) + 10;
    sp += `<circle cx="${a}" cy="${b}" r="${i % 3 ? 1 : 1.6}" fill="${i % 2 ? c : '#9FC6FF'}" opacity=".7"/>`;
  }
  const html = `<defs><linearGradient id="${u}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B0E2A"/><stop offset="1" stop-color="${c}" stop-opacity=".55"/></linearGradient><linearGradient id="${u}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".8"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient><linearGradient id="${u}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#168BFF" stop-opacity=".7"/><stop offset="1" stop-color="#168BFF" stop-opacity="0"/></linearGradient><radialGradient id="${u}d" cx=".35" cy=".35"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#C9BFFF"/><stop offset="1" stop-color="#4B3AA8"/></radialGradient></defs><rect width="400" height="200" fill="url(#${u}g)"/>${[30, 120, 270, 360].map((x) => `<rect x="${x}" y="40" width="14" height="115" fill="${c}" opacity=".22"/>`).join('')}<path d="M196 30h8l110 170h-70z" fill="url(#${u}b)" opacity=".55"/><path d="M196 30h8L150 200H80z" fill="url(#${u}c)" opacity=".55"/><path d="M198 30h4l190 120v30z" fill="url(#${u}b)" opacity=".3"/><path d="M198 30h4L10 170v-25z" fill="url(#${u}c)" opacity=".3"/>${sp}<path d="M200 0v20" stroke="#8A90B8" stroke-width="1.5"/><circle cx="200" cy="34" r="15" fill="url(#${u}d)"/><path d="M185 34h30M200 19v30M188 26h24M188 42h24" stroke="#5B4BB0" stroke-width=".8" opacity=".7"/><rect y="155" width="400" height="45" fill="#070914" opacity=".55"/>${tb}`;
  return <svg viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}
