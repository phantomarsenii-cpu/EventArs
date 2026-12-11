import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// base './' — приложение работает и из корня домена, и из подпапки GitHub Pages (/EventArs/).
export default defineConfig({
  base: './',
  plugins: [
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
});
