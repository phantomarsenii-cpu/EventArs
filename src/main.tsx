import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import './styles/index.css';
import './lib/install'; // ловим предложение установки до запуска приложения
import { AppProvider } from './state';
import { App } from './App';
import { Moved } from './components/Moved';
import { isOldAddress } from './lib/moved';
import { LoginGate } from './components/LoginGate';
import { useApp } from './state';
import { cloudOn } from './lib/api';

/** Без входа через Google приложением не пользуются: сначала окно входа. */
function Gate() {
  const app = useApp();
  if (!cloudOn()) return <App />;
  if (!app.authKnown) return null; // доли секунды, пока читается вход: только фон, без мелькания окна входа
  return app.auth ? <App /> : <LoginGate />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      {isOldAddress() ? <Moved /> : <Gate />}
    </AppProvider>
  </StrictMode>,
);
