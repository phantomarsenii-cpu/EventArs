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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      {isOldAddress() ? <Moved /> : <App />}
    </AppProvider>
  </StrictMode>,
);
