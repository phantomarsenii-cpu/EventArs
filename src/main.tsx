import { StrictMode, useState } from 'react';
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
import { GuestBar } from './components/Guest';
import { transferPending } from './lib/moved';
import { cloudOn } from './lib/api';
import { browserLang, isLang, loadLang } from './i18n';

rememberSource(); // метка соцсети из ссылки (?utm_source=…) — для статистики источников в админке
import { prefs } from './lib/prefs';
import { DEMO_DB, demoMode } from './db/db';
import { DemoBar } from './components/Demo';
import { Snow } from './components/Winter';
import { applyWinter } from './lib/winter';
import { initPageScroll } from './lib/pageScroll';

// демо закончилось (вход через Google или «Начать со своим залом») — база примеров больше не нужна
if (!demoMode()) try { indexedDB.deleteDatabase(DEMO_DB); } catch { /* нет IndexedDB */ }
initPageScroll(); // Android: листается сама страница — работает длинный снимок экрана
applyWinter(); // зима (1 декабря – конец февраля): снег, гирлянда, снег на логотипе

/**
 * Без входа — первый экран (components/LoginGate.tsx). С него можно начать без аккаунта: тогда открывается
 * приложение с полосой «только на этом устройстве» (components/Guest.tsx), пока человек не войдёт.
 */
function Gate() {
  const app = useApp();
  const [arriving, setArriving] = useState(transferPending); // пришёл с бронями из Instagram: первый экран их принимает
  if (!cloudOn()) return <App />;
  if (demoMode()) return <div className="demo-wrap"><DemoBar /><App /></div>;
  if (!app.authKnown) return null; // доли секунды, пока читается вход: только фон, без мелькания окна входа
  if (app.auth) return <App />;
  if (!app.ready) return null;
  // начатое без аккаунта: зал уже создан или создаётся сейчас. Пустое после перезапуска — снова первый экран
  if (app.guest && (app.data.venues.length > 0 || app.guestFresh) && !app.invite && !app.loginBusy && !arriving) return <div className="demo-wrap"><GuestBar /><App /></div>;
  return <LoginGate arriving={arriving} leave={() => setArriving(false)} />;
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
