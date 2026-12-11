// Формы слов для Intl.PluralRules: one / few / many.
export const PLR = {
 "ru": {
  "guest": [
   "гость",
   "гостя",
   "гостей"
  ],
  "booking": [
   "бронь",
   "брони",
   "броней"
  ],
  "venue": [
   "помещение",
   "помещения",
   "помещений"
  ],
  "day24": [
   "сутки",
   "суток",
   "суток"
  ]
 },
 "pl": {
  "guest": [
   "gość",
   "goście",
   "gości"
  ],
  "booking": [
   "rezerwacja",
   "rezerwacje",
   "rezerwacji"
  ],
  "venue": [
   "sala",
   "sale",
   "sal"
  ],
  "day24": [
   "doba",
   "doby",
   "dób"
  ]
 }
} as const;

export type PluralKey = keyof typeof PLR.ru;
