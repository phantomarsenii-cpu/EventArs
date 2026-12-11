/** Адрес сервера EventArs (вход через Google, облако, push). Пусто — облачные функции скрыты, приложение работает локально. */
export const API: string = ((import.meta.env.VITE_API_URL as string | undefined) || '').replace(/\/$/, '');
