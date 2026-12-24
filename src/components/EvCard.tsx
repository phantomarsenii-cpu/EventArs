import type { CSSProperties, ReactNode } from 'react';
import { useI18n } from '../i18n';
import { endD, multi, venueOf } from '../lib/booking';
import { ddmm, pd } from '../lib/dates';
import type { Booking } from '../lib/types';
import { useApp } from '../state';
import { Icon } from './Icon';
import { BookingView } from '../sheets/BookingView';

/** Карточка брони. cont — бронь продолжается с прошлого дня. badge — вместо телефона показать метку. */
export function EvCard({ b, cont, badge, onOpen }: { b: Booking; cont?: boolean; badge?: ReactNode; onOpen?: () => void }) {
  const { t, wdS } = useI18n();
  const { data, openSheet, can } = useApp();
  const v = venueOf(data.venues, b.venue), d = pd(b.date);
  const typeName = b.title || t(('ty_' + b.type) as 'ty_other');
  return (
    <button className={'ev-card' + (b.status === 'cancelled' ? ' x' : '')} data-b={b.id} style={{ '--c': v.color } as CSSProperties}
      onClick={onOpen || (() => openSheet(<BookingView id={b.id} />, 'booking'))}>
      <span className="dt">{wdS(d)}<small>{ddmm(d)}</small></span>
      <span>
        <b>{v.name}{b.status === 'confirmed' && <span className="ok"><Icon n="check" /></span>}</b>
        {/* «Только календарь»: имени и телефона клиента нет (сервер их не присылает) */}
        <span className="sub">{can.clients ? b.client + ' · ' + typeName : typeName}</span>
        {can.clients && (badge || <span className="sub">{b.phone}</span>)}
      </span>
      <span className="tm">
        {cont ? '→ ' + b.end : b.start}
        <small>{cont ? ddmm(pd(endD(b))) : '– ' + (multi(b) ? ddmm(pd(endD(b))) + ' ' : '') + b.end}</small>
      </span>
    </button>
  );
}

export const typeLabel = (t: ReturnType<typeof useI18n>['t'], b: Booking) => b.title || t(('ty_' + b.type) as 'ty_other');
