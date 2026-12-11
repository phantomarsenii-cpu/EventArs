/** Небольшие настройки устройства (язык, вид календаря, флаги). Сами данные — в IndexedDB. */
export const prefs = {
  get(k: string): string | null {
    try { return localStorage.getItem('eventars.' + k); } catch { return null; }
  },
  set(k: string, v: string) {
    try { localStorage.setItem('eventars.' + k, v); return true; } catch { return false; }
  },
  del(k: string) {
    try { localStorage.removeItem('eventars.' + k); } catch { /* недоступно */ }
  },
  json<T>(k: string, def: T): T {
    try { const v = JSON.parse(prefs.get(k) || 'null'); return v ?? def; } catch { return def; }
  },
};
