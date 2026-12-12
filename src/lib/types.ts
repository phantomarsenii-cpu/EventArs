export type Status = 'pending' | 'confirmed' | 'cancelled';
export type VenueIcon = 'glass' | 'sofa' | 'star' | 'venues';
/** Пустая строка — поле не заполнено. */
export type Num = number | '';

export interface Venue {
  id: string;
  name: string;
  cap: number;
  color: string;
  icon: VenueIcon;
  feat: string[];
  desc: string;
  /** data:image/jpeg;base64,… или пусто */
  photo: string;
  /** Принимает брони */
  on: boolean;
  /** Время последнего изменения (для синхронизации между устройствами) */
  updatedAt?: number;
}

export interface Booking {
  id: string;
  venue: string;
  /** Дата начала, YYYY-MM-DD */
  date: string;
  /** Дата окончания, YYYY-MM-DD (может быть позже date: аренда на сутки и дольше) */
  endDate: string;
  /** HH:MM */
  start: string;
  /** HH:MM */
  end: string;
  client: string;
  phone: string;
  guests: Num;
  type: string;
  title: string;
  total: Num;
  deposit: Num;
  paid: Num;
  status: Status;
  note: string;
  receipt: string;
  /**
   * Оплаты по одной (задаток, доплата, остаток) — у каждой своя дата. Если список есть, paid = сумма оплат.
   * У старых броней списка нет: только paid одной суммой без даты. Пустой список не хранится (ключа нет).
   */
  payments?: Payment[];
  /** Время последнего изменения (для синхронизации между устройствами) */
  updatedAt?: number;
}

export type PayMethod = 'cash' | 'card' | 'transfer' | 'other';
export const PAY_METHODS: PayMethod[] = ['cash', 'card', 'transfer', 'other'];
export interface Payment {
  id: string;
  /** YYYY-MM-DD — когда пришли деньги */
  date: string;
  amount: number;
  method: PayMethod;
}

/** Лист ожидания: клиент хочет занятую дату. Освободится — приложение напомнит. venue = '' — подойдёт любой зал. */
export interface Wait {
  id: string;
  date: string;
  venue: string;
  client: string;
  phone: string;
  guests: Num;
  note: string;
  updatedAt?: number;
}

export interface Data {
  venues: Venue[];
  bookings: Booking[];
  /** Лист ожидания. В старых бэкапах и у примеров его нет. */
  waits?: Wait[];
}

export const TYPES = ['wedding', 'birthday', 'corporate', 'anniversary', 'christening', 'prom', 'other'] as const;
export const FEATS = ['tables', 'sofas', 'lights', 'projector', 'sound', 'stage', 'kitchen', 'parking'] as const;
export const COLORS = ['#6738F5', '#168BFF', '#E0479E', '#14B8A6', '#F59E0B', '#A855F7', '#EF4444', '#64748B'] as const;
export const VICONS: VenueIcon[] = ['glass', 'sofa', 'star', 'venues'];
