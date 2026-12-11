/** Контакты разработчика (AP Studio Mobile). Пустая ссылка — пункт не показывается. */
export const STUDIO_MAIL = 'apstudiomobile@gmail.com';
export const STUDIO_SITE = 'https://apstudiomobile.pl/';
export const STUDIO_PROJECTS = 'https://apstudiomobile.pl/#projects';
export const INSTAGRAM = 'https://www.instagram.com/apstudiomobile/';
export const FACEBOOK = 'https://www.facebook.com/share/155GZUDuysJ/';

/** Политика конфиденциальности (лежит в приложении, работает и без интернета). */
export const privacyHref = (lang: string) => 'privacy.html' + (lang === 'pl' ? '#pl' : '#ru');

export const mailHref = (subject: string) => `mailto:${STUDIO_MAIL}?subject=${encodeURIComponent(subject)}`;
