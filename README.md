# EventArs

Календарь бронирования помещений для владельцев залов: помещения, брони с задатком и оплатой, клиенты, статистика, напоминания.
Интерфейс на русском и польском, язык определяется автоматически.

## Как устроено

- **Без сервера и входа.** Все данные хранятся только на устройстве, в браузере (IndexedDB).
- **Бэкап одним файлом** через «Поделиться» → iCloud Drive / Google Диск; восстановление из этого файла.
  Подходит и бэкап из прототипа.
- **PWA:** ставится на главный экран телефона и работает без интернета.
- При первом запуске — обучение и выбор: начать с чистого листа или с примерами.

## Стек

React 19 + TypeScript, Vite, Tailwind CSS 4, Dexie (IndexedDB), vite-plugin-pwa, Vitest.

Стили экранов перенесены из прототипа как есть (`src/styles/proto.css`); новые экраны можно делать на утилитах Tailwind.

## Структура

```
src/
  lib/         логика без интерфейса: даты, пересечения броней, напоминания, бэкап, примеры (+ тесты)
  db/          хранилище IndexedDB
  i18n/        словари ru / pl, формы слов, форматирование дат и денег
  state.tsx    состояние приложения: данные, навигация, панели, сообщения
  views/       экраны: календарь, статистика, помещения, клиенты, настройки
  sheets/      панели: бронь, форма брони, помещение, день, выбор месяца, напоминания
  components/  иконки, рисунок зала, карточка брони, меню языка, обучение
```

## Команды

```bash
npm install
npm run dev        # разработка, http://localhost:5173
npm test           # тесты логики
npm run build      # сборка в dist/
npm run preview    # проверить сборку
```

## Публикация на GitHub Pages

Сайт: **https://apstudiomobile.pl/eventars/** (сайт студии AP Studio собирает приложение из этого репозитория). Старый адрес https://phantomarsenii-cpu.github.io/EventArs/ только переносит брони и уводит на новый.

Workflow `.github/workflows/pages.yml` собирает и публикует сайт при каждом push в `main`.
В Settings → Pages → Build and deployment → Source должно быть выбрано **GitHub Actions**
(не «Deploy from a branch»: тогда публикуются исходники без сборки и страница пустая).

## Облако (вход через Google, синхронизация, уведомления при закрытом приложении)

Сервер — в папке `server/` (Cloudflare Workers + D1, бесплатный тариф). Развёртывание:

```bash
cd server && npm ci
npx wrangler d1 create eventars --jurisdiction eu   # id базы — в wrangler.toml
npx wrangler d1 migrations apply eventars --remote
npx wrangler secret put VAPID_PRIVATE               # приватный ключ push (JWK)
npx wrangler deploy
```

В `wrangler.toml` (публичные значения): `GOOGLE_CLIENT_ID` (Google Cloud → OAuth client «Web application»; Authorized JavaScript origins: `https://apstudiomobile.pl` (и старый `https://phantomarsenii-cpu.github.io`); Authorized redirect URIs: `https://<адрес воркера>/auth/google`) и `VAPID_PUBLIC`.
Адрес воркера — в `.env.production` как `VITE_API_URL`.

Команда: в разделе «Команда» владелец приглашает сотрудников ссылкой или QR-кодом, выбирая роль и галочками — что человек может (создавать, изменять, отменять, удалять брони, помещения, команда). Права меняются в любой момент.
Сотрудник открывает ссылку, входит через свой Google и принимает приглашение. У каждой компании свои данные; переключение — там же, в «Мои компании».
При обновлении сервера сначала применить миграции (`npx wrangler d1 migrations apply eventars --remote`), затем `npx wrangler deploy`.

Локально: `server/.dev.vars` (APP_URL, GOOGLE_CLIENT_ID, GOOGLE_JWKS_URL, VAPID_*, PUSH_TEST_REWRITE, RATE_LIMIT=off — без ограничения частоты для тестов), `npm run dev`, затем `npm run test:api`.
