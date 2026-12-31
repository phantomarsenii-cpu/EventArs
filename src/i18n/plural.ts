// Формы слов для Intl.PluralRules: [one, few (и two), остальные]. Где форм две — вторая и третья совпадают.
type F = readonly [string, string, string];
interface Forms { guest: F; booking: F; venue: F; day24: F }
const two = (a: string, b: string): F => [a, b, b];

export const PLR = {
  ru: { guest: ['гость', 'гостя', 'гостей'], booking: ['бронь', 'брони', 'броней'], venue: ['помещение', 'помещения', 'помещений'], day24: ['сутки', 'суток', 'суток'] },
  uk: { guest: ['гість', 'гості', 'гостей'], booking: ['бронювання', 'бронювання', 'бронювань'], venue: ['приміщення', 'приміщення', 'приміщень'], day24: ['доба', 'доби', 'діб'] },
  pl: { guest: ['gość', 'goście', 'gości'], booking: ['rezerwacja', 'rezerwacje', 'rezerwacji'], venue: ['sala', 'sale', 'sal'], day24: ['doba', 'doby', 'dób'] },
  cs: { guest: ['host', 'hosté', 'hostů'], booking: ['rezervace', 'rezervace', 'rezervací'], venue: ['prostor', 'prostory', 'prostorů'], day24: ['den', 'dny', 'dní'] },
  en: { guest: two('guest', 'guests'), booking: two('booking', 'bookings'), venue: two('venue', 'venues'), day24: two('day', 'days') },
  de: { guest: two('Gast', 'Gäste'), booking: two('Buchung', 'Buchungen'), venue: two('Raum', 'Räume'), day24: two('Tag', 'Tage') },
  es: { guest: two('invitado', 'invitados'), booking: two('reserva', 'reservas'), venue: two('espacio', 'espacios'), day24: two('día', 'días') },
  fr: { guest: two('invité', 'invités'), booking: two('réservation', 'réservations'), venue: two('salle', 'salles'), day24: two('jour', 'jours') },
  it: { guest: two('ospite', 'ospiti'), booking: two('prenotazione', 'prenotazioni'), venue: two('sala', 'sale'), day24: two('giorno', 'giorni') },
  nl: { guest: two('gast', 'gasten'), booking: two('boeking', 'boekingen'), venue: two('zaal', 'zalen'), day24: two('dag', 'dagen') },
  pt: { guest: two('convidado', 'convidados'), booking: two('reserva', 'reservas'), venue: two('espaço', 'espaços'), day24: two('dia', 'dias') },
  // 20 и больше — с «de»: 5 rezervări, 20 de rezervări
  ro: { guest: ['invitat', 'invitați', 'de invitați'], booking: ['rezervare', 'rezervări', 'de rezervări'], venue: ['sală', 'săli', 'de săli'], day24: ['zi', 'zile', 'de zile'] },
  tr: { guest: two('misafir', 'misafir'), booking: two('rezervasyon', 'rezervasyon'), venue: two('mekân', 'mekân'), day24: two('gün', 'gün') },
} satisfies Record<string, Forms>;

export type PluralKey = keyof Forms;
