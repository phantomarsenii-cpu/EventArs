# EventArs — заметки для разработки

- Ответы пользователю — по-русски. Интерфейс — два языка: `src/i18n/ru.ts` (основной, задаёт ключи) и `src/i18n/pl.ts`. Новый текст добавлять в оба.
- Данные только локально (IndexedDB через Dexie, `src/db/db.ts`). Мелкие настройки — localStorage с префиксом `eventars.` (`src/lib/prefs.ts`).
- Формат бэкапа `{ app: 'EventArs', format: 1, exportedAt, data: { venues, bookings } }` совместим с прототипом — не ломать.
- Импорт всегда через `cleanData` (`src/lib/backup.ts`): проверка и очистка значений.
- Бронь: `date`+`start` → `endDate`+`end`; аренда на сутки и дольше — обычный случай. Пересечения — `conflicts()` в `src/lib/booking.ts`.
- Перед коммитом: `npm run typecheck && npm test && npx vite build`.
