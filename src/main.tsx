import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import './styles/index.css';
import './lib/install'; // ловим предложение установки до запуска приложения
import { rememberSource } from './lib/source';
import { AppProvider } from './state';
import { App } from './App';
import { Moved } from './components/Moved';
import { isOldAddress } from './lib/moved';
import { LoginGate } from './components/LoginGate';
import { useApp } from './state';
import { cloudOn } from './lib/api';
import { browserLang, isLang, loadLang } from './i18n';

rememberSource(); // метка соцсети из ссылки (?utm_source=…) — для статистики источников в админке
import { prefs } from './lib/prefs';
import { DEMO_DB, demoMode } from './db/db';
import { DemoBar, takeFromDemoParam } from './components/Demo';
import { Snow } from './components/Winter';
import { applyWinter } from './lib/winter';
import { initPageScroll } from './lib/pageScroll';

// демо закончилось (вход через Google или «Начать со своим залом») — база примеров больше не нужна
if (!demoMode()) try { indexedDB.deleteDatabase(DEMO_DB); } catch { /* нет IndexedDB */ }
initPageScroll(); // Android: листается сама страница — работает длинный снимок экрана
applyWinter(); // зима (1 декабря – конец февраля): снег, гирлянда, снег на логотипе
takeFromDemoParam(); // пришёл из демо во встроенном браузере (?from=demo) — экран входа покажет «Последний шаг»

/** Без входа через Google приложением не пользуются: сначала окно входа. */
function Gate() {
  const app = useApp();
  if (!cloudOn()) return <App />;
  if (demoMode()) return <div className="demo-wrap"><DemoBar /><App /></div>;
  if (!app.authKnown) return null; // доли секунды, пока читается вход: только фон, без мелькания окна входа
  return app.auth ? <App /> : <LoginGate />;
}

// словарь языка загружается до первого кадра (из кэша приложения — мгновенно)
const startLang = prefs.get('lang');
loadLang(isLang(startLang) ? startLang : browserLang()).then(() => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <Snow />
      {isOldAddress() ? <Moved /> : <Gate />}
    </AppProvider>
  </StrictMode>,
));
