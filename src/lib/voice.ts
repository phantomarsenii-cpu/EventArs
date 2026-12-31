import { addD, pd, ymd } from './dates';

/*
 * Голосовая бронь: телефон превращает речь в текст (Web Speech API), а здесь из текста достаём поля брони.
 * Пример: «Свадьба 15 июня с 16 до 23, Иванов, 80 гостей, стоимость 5000, задаток 2000, телефон +48 600 100 200».
 * Разбор простой, по словам-подсказкам на 13 языках; всё найденное подставляется в форму — человек проверяет и сохраняет.
 */
export interface Heard { date?: string; start?: string; end?: string; client?: string; phone?: string; guests?: string; total?: string; deposit?: string; type?: string; venue?: string }
export interface VoiceCtx { lang: string; locale: string; today: string; venues: { id: string; name: string }[]; types: Record<string, string> }

const W: Record<string, { guests: string; total: string; deposit: string; client: string; phone: string; from: string; to: string; k: string }> = {
  ru: { guests: 'гост|челов|чел\\b|персон', total: 'стоимост|сумм|цен|итого', deposit: 'задат|предоплат|аванс', client: 'клиент|заказчик|на имя|фамили|имя', phone: 'телефон|номер', from: 'с|со|от', to: 'до|по', k: 'тыс|тысяч' },
  uk: { guests: 'гост|осіб|люд|чолов', total: 'вартіст|сум|цін|разом', deposit: 'завдат|передоплат|аванс', client: 'клієнт|замовник|на ім|прізвищ|ім.я', phone: 'телефон|номер', from: 'з|із|від', to: 'до|по', k: 'тис|тисяч' },
  pl: { guests: 'gości|gosci|osób|osob|ludzi', total: 'cena|cen\\b|kwot|koszt|suma|razem', deposit: 'zadat|zaliczk', client: 'klient|na nazwisko|nazwisk|imię|imie', phone: 'telefon|numer', from: 'od|z', to: 'do', k: 'tys|tysi' },
  en: { guests: 'guest|people|persons|pax', total: 'total|price|cost|for', deposit: 'deposit|down payment|advance', client: 'client|customer|name|for', phone: 'phone|number', from: 'from', to: 'to|till|until', k: 'thousand|k\\b' },
  de: { guests: 'gäst|gaest|gast|person|leute', total: 'preis|summe|betrag|kosten|gesamt', deposit: 'anzahlung|kaution|vorschuss', client: 'kunde|kundin|name|für|fuer', phone: 'telefon|nummer', from: 'von|ab', to: 'bis', k: 'tausend' },
  es: { guests: 'invitad|persona', total: 'precio|total|importe|coste', deposit: 'señal|senal|depósito|deposito|anticipo', client: 'cliente|nombre|a nombre de', phone: 'teléfono|telefono|número|numero', from: 'de|desde', to: 'a|hasta', k: 'mil\\b' },
  fr: { guests: 'invité|invite|personne', total: 'prix|total|montant|coût|cout', deposit: 'acompte|arrhes|avance', client: 'client|cliente|nom|au nom de', phone: 'téléphone|telephone|numéro|numero', from: 'de', to: 'à|a|jusqu', k: 'mille' },
  it: { guests: 'ospit|person|invitat', total: 'prezzo|totale|importo|costo', deposit: 'caparra|acconto|anticipo', client: 'cliente|nome|a nome di', phone: 'telefono|numero', from: 'dalle|da', to: 'alle|a', k: 'mila|mille' },
  nl: { guests: 'gast|person|mensen', total: 'prijs|totaal|bedrag|kosten', deposit: 'aanbetaling|voorschot|borg', client: 'klant|naam|op naam van', phone: 'telefoon|nummer', from: 'van|vanaf', to: 'tot', k: 'duizend' },
  pt: { guests: 'convidad|pessoa', total: 'preço|preco|total|valor|custo', deposit: 'sinal|depósito|deposito|adiantamento', client: 'cliente|nome|em nome de', phone: 'telefone|número|numero', from: 'das|de', to: 'às|as|até|ate', k: 'mil\\b' },
  ro: { guests: '(?:de\\s+)?(?:invita|persoan|oaspe|oameni)', total: 'preț|pret|total|sum|cost', deposit: 'avans(?:ul)? de|avans|arvun|acont', client: 'client|pe numele|nume', phone: 'telefon|număr|numar', from: 'de la|între|intre|din', to: 'până la|pana la|la|și|si', k: 'mii\\b|mie\\b' },
  cs: { guests: 'host|osob|lid', total: 'cena|celkem|částk|castk', deposit: 'záloh|zaloh', client: 'klient|jméno|jmeno|na jméno|příjmení', phone: 'telefon|číslo|cislo', from: 'od', to: 'do', k: 'tisíc|tisic' },
  tr: { guests: 'kişi|kisi|misafir|davetli', total: 'fiyat|toplam|tutar|ücret|ucret', deposit: 'kapora|depozito|ön ödeme|on odeme', client: 'müşteri|musteri|isim|adına|adina', phone: 'telefon|numara', from: '', to: '', k: 'bin' },
};

const NUM = '(\\d{1,3}(?:[ \\u00a0.]\\d{3})+|\\d+(?:[.,]\\d{1,2})?)';
const toNum = (s: string, k?: string) => {
  let n = /^\d{1,3}(?:[  .]\d{3})+$/.test(s) ? +s.replace(/[  .]/g, '') : +s.replace(',', '.');
  if (k) n *= 1000;
  return isFinite(n) ? String(Math.round(n * 100) / 100) : '';
};
const stem = (w: string) => w.toLocaleLowerCase().slice(0, Math.max(3, Math.min(w.length - 1, 5)));
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// короткое слово («mars», «juin», «May») — только целиком, длинное — по началу («июня», «czerwca»)
const word = (w: string) => (w.length <= 5 ? esc(w) + '(?![\\p{L}])' : esc(stem(w)) + '[\\p{L}]*');
const hm = (h: number, m = 0) => (h >= 0 && h <= 24 && m >= 0 && m < 60 ? String(h % 24).padStart(2, '0') + ':' + String(m).padStart(2, '0') : '');
const L = '[\\p{L}]'; // буква любого алфавита

export function parseVoice(text: string, c: VoiceCtx): Heard {
  const w = W[c.lang] || W.en;
  const out: Heard = {};
  let s = ' ' + text.replace(/\s+/g, ' ') + ' ';
  const cut = (re: RegExp) => { const m = s.match(re); if (m) s = s.replace(m[0], ' '.repeat(m[0].length)); return m; };
  const low = () => s.toLocaleLowerCase();

  // телефон: 8+ цифр подряд (с пробелами и дефисами) — раньше остальных чисел
  const ph = cut(new RegExp(`(?:(?:${w.phone})\\s*:?\\s*)?(\\+?\\d[\\d \\-]{6,}\\d)`, 'iu'));
  if (ph && ph[1].replace(/\D/g, '').length >= 8) out.phone = ph[1].trim();

  // дата: «сегодня / завтра / послезавтра», «15 июня», «June 15», «15.06(.2027)», «в субботу»
  const t0 = pd(c.today);
  const rel = new Intl.RelativeTimeFormat(c.locale, { numeric: 'auto' });
  for (const n of [2, 1, 0]) {
    const rw = rel.format(n, 'day').toLocaleLowerCase();
    if (/\d/.test(rw)) continue;
    if (low().includes(rw)) { out.date = ymd(addD(t0, n)); s = s.replace(new RegExp(esc(rw), 'iu'), ' '); break; }
  }
  const months: string[][] = [];
  for (let m = 0; m < 12; m++) {
    const d = new Date(2027, m, 15);
    const names = new Set([new Intl.DateTimeFormat(c.locale, { month: 'long' }).format(d), new Intl.DateTimeFormat(c.locale, { day: 'numeric', month: 'long' }).format(d).replace(/[\d.\s]+/g, ' ').trim()]);
    months.push([...names].flatMap((x) => x.split(' ')).filter((x) => /\p{L}{3,}/u.test(x) && !/^de$/i.test(x)).map(word));
  }
  const fix = (y: number, m: number, d: number) => {
    let dt = new Date(y, m, d);
    if (dt.getMonth() !== m) return undefined;
    if (ymd(dt) < c.today && y === t0.getFullYear()) dt = new Date(y + 1, m, d);
    return ymd(dt);
  };
  if (!out.date) {
    for (let m = 0; m < 12 && !out.date; m++) for (const st of months[m]) {
      const a = cut(new RegExp(`(?<!\\d)(\\d{1,2})(?:-?(?:го|е|ого|th|st|nd|rd|er|º|ª))?\\.?\\s+(?:de\\s+)?${st}(?:\\s+(\\d{4}))?`, 'iu'))
        || cut(new RegExp(`(?<!${L})${st}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:,?\\s+(\\d{4}))?`, 'iu'));
      if (a) { out.date = fix(a[2] ? +a[2] : t0.getFullYear(), m, +a[1]); break; }
    }
  }
  if (!out.date) {
    const a = cut(/(?<![\d:])(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?(?![\d:])/);
    if (a) out.date = fix(a[3] ? +a[3] : t0.getFullYear(), +a[2] - 1, +a[1]);
  }
  if (!out.date) {
    for (let wd = 0; wd < 7 && !out.date; wd++) {
      const name = new Intl.DateTimeFormat(c.locale, { weekday: 'long' }).format(new Date(2026, 10, 1 + wd)); // 1.11.2026 — воскресенье
      if (cut(new RegExp(`(?<!${L})${esc(stem(name))}${L}*`, 'iu'))) { let d = addD(t0, 1); while (d.getDay() !== wd) d = addD(d, 1); out.date = ymd(d); }
    }
  }

  // время: «с 16 до 23», «16:00–23:00», «from 4 pm to 11 pm», «16'dan 23'e»
  const T = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm|a\\.m\\.|p\\.m\\.)?';
  const ampm = (h: number, x?: string) => (x && /p/i.test(x) && h < 12 ? h + 12 : x && /a/i.test(x) && h === 12 ? 0 : h);
  const tr = cut(new RegExp(`(?:(?<!${L})(?:${w.from || 'zzz'})\\s+)?${T}\\s*(?:-|–|—|(?<!${L})(?:${w.to || 'zzz'})(?!${L}))\\s*${T}(?!\\s*(?:${w.guests}))`, 'iu'))
    || cut(new RegExp(`${T}'?(?:dan|den|tan|ten)\\s+${T}'?(?:a|e|ya|ye)?(?!${L})`, 'iu'));
  if (tr) {
    const a = hm(ampm(+tr[1], tr[3]), +(tr[2] || 0)), b = hm(ampm(+tr[4], tr[6]), +(tr[5] || 0));
    if (a && b) { out.start = a; out.end = b; }
  } else {
    const one = cut(new RegExp(`(?<!${L})(?:в|о|at|um|à|alle|às|om|o|v|saat|a las|la ora)\\s+${T}(?!\\s*(?:${w.guests}))`, 'iu')) || cut(new RegExp(`(?<![\\d])(\\d{1,2}):(\\d{2})()`, 'u'));
    if (one) { const a = hm(ampm(+one[1], one[3]), +(one[2] || 0)); if (a) out.start = a; }
  }

  // гости: «80 гостей», «на 50 человек»
  const g = cut(new RegExp(`(\\d{1,4})\\s*(?:${w.guests})${L}*`, 'iu'));
  if (g) out.guests = String(+g[1]);

  // деньги: «задаток 2000», «стоимость 5 000», «2 тысячи»
  const money = (words: string) => {
    const m = cut(new RegExp(`(?<!${L})(?:${words})${L}*\\s*:?\\s*${NUM}\\s*(?:(${w.k})${L}*)?`, 'iu'));
    return m ? toNum(m[1], m[2]) : '';
  };
  out.deposit = money(w.deposit) || undefined;
  out.total = money(w.total) || undefined;

  // вид мероприятия и зал — по названиям из приложения
  for (const [k, label] of Object.entries(c.types)) {
    if (k === 'other' || !label) continue;
    const lw = label.split(/\s+/).sort((a, b) => b.length - a.length)[0];
    if (cut(new RegExp(`(?<!${L})${esc(stem(lw))}${L}*`, 'iu'))) { out.type = k; break; }
  }
  for (const v of [...c.venues].sort((a, b) => b.name.length - a.name.length)) {
    if (cut(new RegExp(`(?<!${L})${esc(v.name)}(?!${L})`, 'iu'))) { out.venue = v.id; break; }
  }

  // клиент: после слова-подсказки или первые слова с большой буквы (не в начале фразы)
  const cl = cut(new RegExp(`(?<!${L})(?:${w.client})${L}*\\s*:?\\s*(\\p{Lu}${L}+(?:[ -]\\p{Lu}${L}+)?)`, 'u'));
  if (cl) out.client = cl[1];
  else {
    const words = [...s.matchAll(/(?<![\p{L}.!?]\s?)\p{Lu}\p{Ll}+(?:[ -]\p{Lu}\p{Ll}+)?/gu)].filter((m) => (m.index || 0) > 1);
    if (words[0]) out.client = words[0][0];
  }
  for (const k of Object.keys(out) as (keyof Heard)[]) if (!out[k]) delete out[k];
  return out;
}

/** Есть ли распознавание речи в этом браузере. */
type SR = { new (): { lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null } };
export const speechApi = (): SR | null => {
  const g = globalThis as unknown as { SpeechRecognition?: SR; webkitSpeechRecognition?: SR };
  return g.SpeechRecognition || g.webkitSpeechRecognition || null;
};
