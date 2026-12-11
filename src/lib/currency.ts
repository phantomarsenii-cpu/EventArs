/* Валюта сумм. Это только знак валюты: суммы не пересчитываются по курсу.
   Выбирается для всей компании (хранится на сервере); если не выбрана — по региону устройства:
   сначала по часовому поясу (русскоязычный в Варшаве получит злотые), потом по региону языка. */

/** Часовой пояс → страна (основные пояса; остальное определяется по языку). */
const TZ: Record<string, string> = {
  'Europe/Warsaw': 'PL', 'Europe/Berlin': 'DE', 'Europe/Busingen': 'DE', 'Europe/Vienna': 'AT', 'Europe/Zurich': 'CH', 'Europe/Paris': 'FR',
  'Europe/Brussels': 'BE', 'Europe/Amsterdam': 'NL', 'Europe/Luxembourg': 'LU', 'Europe/Madrid': 'ES', 'Atlantic/Canary': 'ES', 'Europe/Lisbon': 'PT',
  'Atlantic/Madeira': 'PT', 'Atlantic/Azores': 'PT', 'Europe/Rome': 'IT', 'Europe/Vatican': 'VA', 'Europe/San_Marino': 'SM', 'Europe/Malta': 'MT',
  'Europe/Monaco': 'MC', 'Europe/Andorra': 'AD', 'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Prague': 'CZ', 'Europe/Bratislava': 'SK',
  'Europe/Budapest': 'HU', 'Europe/Ljubljana': 'SI', 'Europe/Zagreb': 'HR', 'Europe/Belgrade': 'RS', 'Europe/Sarajevo': 'BA', 'Europe/Podgorica': 'ME',
  'Europe/Skopje': 'MK', 'Europe/Tirane': 'AL', 'Europe/Sofia': 'BG', 'Europe/Bucharest': 'RO', 'Europe/Chisinau': 'MD', 'Europe/Athens': 'GR',
  'Asia/Nicosia': 'CY', 'Europe/Nicosia': 'CY', 'Europe/Istanbul': 'TR', 'Europe/Kiev': 'UA', 'Europe/Kyiv': 'UA', 'Europe/Uzhgorod': 'UA',
  'Europe/Zaporozhye': 'UA', 'Europe/Simferopol': 'UA', 'Europe/Minsk': 'BY', 'Europe/Vilnius': 'LT', 'Europe/Riga': 'LV', 'Europe/Tallinn': 'EE',
  'Europe/Helsinki': 'FI', 'Europe/Mariehamn': 'FI', 'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK', 'Atlantic/Reykjavik': 'IS',
  'Europe/Moscow': 'RU', 'Europe/Kaliningrad': 'RU', 'Europe/Samara': 'RU', 'Asia/Yekaterinburg': 'RU', 'Asia/Novosibirsk': 'RU', 'Asia/Krasnoyarsk': 'RU',
  'Asia/Irkutsk': 'RU', 'Asia/Vladivostok': 'RU', 'Asia/Tbilisi': 'GE', 'Asia/Yerevan': 'AM', 'Asia/Baku': 'AZ', 'Asia/Almaty': 'KZ', 'Asia/Qostanay': 'KZ',
  'Asia/Aqtobe': 'KZ', 'Asia/Aqtau': 'KZ', 'Asia/Atyrau': 'KZ', 'Asia/Oral': 'KZ', 'Asia/Qyzylorda': 'KZ', 'Asia/Tashkent': 'UZ', 'Asia/Samarkand': 'UZ',
  'Asia/Bishkek': 'KG', 'Asia/Dushanbe': 'TJ', 'Asia/Ashgabat': 'TM', 'Asia/Jerusalem': 'IL', 'Asia/Tel_Aviv': 'IL', 'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA',
  'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW', 'Asia/Bahrain': 'BH', 'Asia/Muscat': 'OM', 'Asia/Amman': 'JO', 'Asia/Beirut': 'LB', 'Africa/Cairo': 'EG',
  'Africa/Casablanca': 'MA', 'Africa/Tunis': 'TN', 'Africa/Algiers': 'DZ', 'Africa/Lagos': 'NG', 'Africa/Nairobi': 'KE', 'Africa/Johannesburg': 'ZA',
  'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD', 'Asia/Colombo': 'LK', 'Asia/Kathmandu': 'NP',
  'Asia/Bangkok': 'TH', 'Asia/Ho_Chi_Minh': 'VN', 'Asia/Saigon': 'VN', 'Asia/Jakarta': 'ID', 'Asia/Makassar': 'ID', 'Asia/Jayapura': 'ID',
  'Asia/Kuala_Lumpur': 'MY', 'Asia/Singapore': 'SG', 'Asia/Manila': 'PH', 'Asia/Hong_Kong': 'HK', 'Asia/Macau': 'MO', 'Asia/Taipei': 'TW',
  'Asia/Shanghai': 'CN', 'Asia/Urumqi': 'CN', 'Asia/Seoul': 'KR', 'Asia/Tokyo': 'JP', 'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU',
  'Australia/Brisbane': 'AU', 'Australia/Perth': 'AU', 'Australia/Adelaide': 'AU', 'Australia/Hobart': 'AU', 'Australia/Darwin': 'AU',
  'Pacific/Auckland': 'NZ', 'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Phoenix': 'US',
  'America/Los_Angeles': 'US', 'America/Anchorage': 'US', 'Pacific/Honolulu': 'US', 'America/Detroit': 'US', 'America/Toronto': 'CA',
  'America/Vancouver': 'CA', 'America/Edmonton': 'CA', 'America/Winnipeg': 'CA', 'America/Halifax': 'CA', 'America/St_Johns': 'CA',
  'America/Mexico_City': 'MX', 'America/Cancun': 'MX', 'America/Tijuana': 'MX', 'America/Bogota': 'CO', 'America/Lima': 'PE',
  'America/Santiago': 'CL', 'America/Argentina/Buenos_Aires': 'AR', 'America/Buenos_Aires': 'AR', 'America/Sao_Paulo': 'BR',
  'America/Montevideo': 'UY', 'America/Caracas': 'VE', 'America/Guayaquil': 'EC', 'America/La_Paz': 'BO', 'America/Asuncion': 'PY',
  'America/Panama': 'PA', 'America/Costa_Rica': 'CR', 'America/Guatemala': 'GT', 'America/Santo_Domingo': 'DO', 'America/Havana': 'CU',
};

/** Страна → валюта (страны без своей строки — по коду страны ниже). */
const CUR: Record<string, string> = {
  PL: 'PLN', DE: 'EUR', AT: 'EUR', FR: 'EUR', BE: 'EUR', NL: 'EUR', LU: 'EUR', ES: 'EUR', PT: 'EUR', IT: 'EUR', VA: 'EUR', SM: 'EUR', MT: 'EUR',
  MC: 'EUR', AD: 'EUR', IE: 'EUR', SK: 'EUR', SI: 'EUR', HR: 'EUR', GR: 'EUR', CY: 'EUR', LT: 'EUR', LV: 'EUR', EE: 'EUR', FI: 'EUR', ME: 'EUR',
  CH: 'CHF', LI: 'CHF', GB: 'GBP', CZ: 'CZK', HU: 'HUF', RS: 'RSD', BA: 'BAM', MK: 'MKD', AL: 'ALL', BG: 'BGN', RO: 'RON', MD: 'MDL', TR: 'TRY',
  UA: 'UAH', BY: 'BYN', SE: 'SEK', NO: 'NOK', DK: 'DKK', IS: 'ISK', RU: 'RUB', GE: 'GEL', AM: 'AMD', AZ: 'AZN', KZ: 'KZT', UZ: 'UZS', KG: 'KGS',
  TJ: 'TJS', TM: 'TMT', IL: 'ILS', AE: 'AED', SA: 'SAR', QA: 'QAR', KW: 'KWD', BH: 'BHD', OM: 'OMR', JO: 'JOD', LB: 'LBP', EG: 'EGP', MA: 'MAD',
  TN: 'TND', DZ: 'DZD', NG: 'NGN', KE: 'KES', ZA: 'ZAR', IN: 'INR', PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR', TH: 'THB', VN: 'VND', ID: 'IDR',
  MY: 'MYR', SG: 'SGD', PH: 'PHP', HK: 'HKD', MO: 'MOP', TW: 'TWD', CN: 'CNY', KR: 'KRW', JP: 'JPY', AU: 'AUD', NZ: 'NZD', US: 'USD', CA: 'CAD',
  MX: 'MXN', CO: 'COP', PE: 'PEN', CL: 'CLP', AR: 'ARS', BR: 'BRL', UY: 'UYU', VE: 'VES', EC: 'USD', BO: 'BOB', PY: 'PYG', PA: 'USD', CR: 'CRC',
  GT: 'GTQ', DO: 'DOP', CU: 'CUP', PR: 'USD',
};

/** Валюты в начале списка — самые нужные. */
export const POPULAR = ['PLN', 'EUR', 'USD', 'GBP', 'UAH', 'CZK', 'CHF', 'SEK', 'NOK', 'DKK', 'HUF', 'RON', 'TRY', 'CAD', 'AUD'];

const isCode = (c: unknown): c is string => typeof c === 'string' && /^[A-Z]{3}$/.test(c);

function regionOfLocale(): string | null {
  const ls = navigator.languages?.length ? navigator.languages : [navigator.language || 'en'];
  for (const l of ls) {
    try {
      const r = new Intl.Locale(l).maximize().region;
      if (r && CUR[r]) return r;
    } catch { /* неверный тег языка */ }
  }
  return null;
}

/** Валюта по региону устройства: часовой пояс, затем регион языка; иначе евро. */
export function autoCurrency(): string {
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* нет поддержки */ }
  const c = TZ[tz] || regionOfLocale();
  return (c && CUR[c]) || 'EUR';
}

/** Код валюты, если строка — допустимый код ISO 4217, иначе null. */
export const cleanCurrency = (c: unknown): string | null => (isCode(c) ? c : null);

/** Все валюты, которые знает браузер; самые нужные — первыми. */
export function allCurrencies(): string[] {
  let all: string[] = [];
  try {
    const f = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
    if (f) all = f('currency');
  } catch { /* старый браузер */ }
  if (!all.length) all = [...new Set(Object.values(CUR))].sort();
  const rest = all.filter((c) => !POPULAR.includes(c));
  return [...POPULAR.filter((c) => all.includes(c) || Object.values(CUR).includes(c)), ...rest];
}

/** Название валюты на языке интерфейса («польский злотый»). */
export function currencyName(code: string, locale: string): string {
  try { return new Intl.DisplayNames([locale], { type: 'currency' }).of(code) || code; } catch { return code; }
}

/** Знак валюты («zł», «€», «$»). */
export function currencySymbol(code: string, locale: string): string {
  try {
    const p = new Intl.NumberFormat(locale, { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(0);
    return p.find((x) => x.type === 'currency')?.value || code;
  } catch { return code; }
}
