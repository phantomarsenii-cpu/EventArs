import { defineConfig } from 'vitest/config';
import { loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Политика безопасности страницы (CSP): код и стили — только с нашего сайта, связь — только с нашим сервером.
 * Если в данные когда-нибудь попадёт чужой скрипт, браузер его не запустит и никуда не отправит.
 */
function csp(mode: string): Plugin {
  const api = loadEnv(mode, '.', 'VITE_').VITE_API_URL;
  // + счётчик воронки go-stats (только название шага, без данных о человеке — src/lib/funnel.ts)
  const connect = ["'self'", api ? new URL(api).origin : '', 'https://go-stats.eventars.workers.dev'].filter(Boolean).join(' ');
  const policy = [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "font-src 'self' data:", `connect-src ${connect}`, "worker-src 'self'", "manifest-src 'self'",
    "object-src 'none'", "base-uri 'self'", "frame-src 'none'",
  ].join('; ');
  return { name: 'eventars-csp', apply: 'build', transformIndexHtml: (html) => html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${policy}">`) };
}

// base './' — приложение работает и из корня домена, и из подпапки GitHub Pages (/EventArs/).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    csp(mode),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Свой service worker (src/sw.ts): офлайн-кэш + уведомления (фон на Android, push с сервера).
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      includeAssets: ['logo.png', 'favicon.png', 'apple-touch-icon.png', 'privacy.html'],
      manifest: {
        name: 'EventArs',
        short_name: 'EventArs',
        description: 'Venue booking calendar · Kalendarz rezerwacji sal · Календарь бронирования помещений',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#0A0E1F',
        theme_color: '#0A0E1F',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: { globPatterns: ['**/*.{js,css,html,png,svg,woff2}'] },
    }),
  ],
  test: { environment: 'node' },
}));
