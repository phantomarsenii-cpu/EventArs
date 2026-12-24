import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { EvCard, typeLabel } from '../components/EvCard';
import { byStart, covers, endD, multi, occDays, span, venueOf } from '../lib/booking';
import { addD, ddmm, monday, pad, pd, pdT, ymd } from '../lib/dates';
import { EZ, motion, stagger } from '../lib/motion';
import { useMedia } from '../lib/useMedia';
import { BookingForm } from '../sheets/BookingForm';
import { WaitChip } from '../sheets/Waitlist';
import { waitsOn } from '../lib/waits';
import { DaySheet, MonthPicker } from '../sheets/Small';
import { BookingView } from '../sheets/BookingView';
import type { Booking } from '../lib/types';
import { isExt } from '../lib/ical';

const H0 = 480, HN = 20, HH = 36;

export function Calendar() {
  const app = useApp();
  const { t, plural, fmtLong, wdS, monthName } = useI18n();
  const { data, cur, R, wk, sel, selD, today, now } = app;
  const wide = useMedia('(min-width:700px)'), desk = useMedia('(min-width:900px)');
  const week = app.mode === 'week' && wide;
  const y = Math.floor(cur / 12), m = cur % 12;
  const V = (id: string) => venueOf(data.venues, id);
  const vis = (b: Booking) => b.status !== 'cancelled' && (!sel.size || sel.has(b.venue));
  // брони с других площадок (iCal) — в календаре рядом со своими, но только для чтения
  const all = app.ext.length ? [...data.bookings, ...app.ext] : data.bookings;
  const extTip = (b: Booking) => app.toast(t('ic_extInfo', { n: isExt(b) ? b.ext : '' }));
  const grid = useRef<HTMLDivElement>(null);
  const dayRef = useRef<HTMLDivElement>(null);
  const [dayAll, setDayAll] = useState(''); // день, где раскрыли все брони

  // анимация перелистывания
  useLayoutEffect(() => {
    const d = app.dir.current;
    app.dir.current = 0;
    if (!d || !motion()) return;
    grid.current?.animate([{ opacity: 0, transform: `translateX(${d * 44}px)` }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EZ });
    for (const s of document.querySelectorAll('.calbox .mt span'))
      s.animate([{ opacity: 0, transform: `translateY(${d * 8}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EZ });
  }, [cur, wk, week]); // eslint-disable-line react-hooks/exhaustive-deps

  // подсветка только что сохранённой брони — делается в форме
  useEffect(() => {
    const wb = document.querySelector('.wkb');
    if (wb) wb.scrollTop = Math.max(0, (Math.min(Math.max(now.getHours(), 8), 20) - 9) * HH);
  }, [week]); // eslint-disable-line react-hooks/exhaustive-deps

  const shift = (n: number) => {
    if (week) {
      const w = addD(wk, 7 * n);
      if ((ymd(w) < R.minD && n < 0) || (ymd(addD(w, 6)) > R.maxD && n > 0)) return;
      app.dir.current = n;
      app.setWk(w);
      const mid = addD(w, 3);
      app.setCur(mid.getFullYear() * 12 + mid.getMonth(), n);
      return;
    }
    const c = Math.min(R.maxI, Math.max(R.minI, cur + n));
    if (c !== cur) app.setCur(c, n);
  };

  // стрелки на клавиатуре и свайп по календарю
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (app.sheet.open || document.querySelector('.tour.on') || /INPUT|SELECT|TEXTAREA/.test((e.target as Element).tagName)) return;
      if (e.key === 'ArrowLeft') shift(-1);
      if (e.key === 'ArrowRight') shift(1);
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  });
  const touch = useRef<{ x: number; y: number } | null>(null);

  const pickDay = (ds: string) => {
    app.setSelD(ds);
    if (desk) return app.openSheet(<DaySheet ds={ds} />, 'day');
    // день соседнего месяца (серые числа по краям) — показываем его брони здесь же, месяц не перелистываем
    requestAnimationFrame(() => {
      const p = dayRef.current;
      if (!p) return;
      if (motion()) p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: EZ });
      stagger(p);
      p.scrollIntoView({ behavior: motion() ? 'smooth' : 'auto', block: 'nearest' });
    });
  };

  const title = week ? `${monthName(wk.getFullYear(), wk.getMonth())} ${wk.getFullYear()}` : `${monthName(y, m)} ${y}`;
  const atMin = week ? ymd(addD(wk, -1)) < R.minD : cur <= R.minI, atMax = week ? ymd(addD(wk, 7)) > R.maxD : cur >= R.maxI;
  const navBtns = (
    <>
      <button className="ib" aria-label={t('prevM')} disabled={atMin} onClick={() => shift(-1)}><Icon n="l" /></button>
      <button className="mt" aria-haspopup="dialog" onClick={() => app.openSheet(<MonthPicker />, 'picker')}><Icon n="cal" /><span>{title}</span></button>
      <button className="ib" aria-label={t('nextM')} disabled={atMax} onClick={() => shift(1)}><Icon n="r" /></button>
    </>
  );
  const dim = new Date(y, m + 1, 0).getDate();
  const newB = () => (app.can.create ? app.openSheet(<BookingForm />, 'form-new') : app.deny());

  // ---- месяц ----
  const monthGrid = () => {
    const st = monday(new Date(y, m, 1)), cells = [];
    for (let i = 0; i < 42; i++) {
      const d = addD(st, i), ds = ymd(d);
      const own = all.filter((b) => vis(b) && b.date === ds).sort(byStart);
      const cont = all.filter((b) => vis(b) && covers(b, ds));
      const it: [Booking, boolean][] = [...cont.map((b) => [b, true] as [Booking, boolean]), ...own.map((b) => [b, false] as [Booking, boolean])];
      const dots = it.map(([b, o]) => [V(b.venue).color, o] as const);
      const cls = 'day' + (d.getMonth() !== m ? ' out' : '') + (ds === today ? ' today' : '') + (own.length ? ' busy' : '') + (ds === selD ? ' sel' : '') + (d.getDay() % 6 === 0 ? ' we' : '');
      cells.push(
        <div key={ds} className={cls} role="button" tabIndex={0} data-d={ds} aria-label={fmtLong(d) + (it.length ? ', ' + plural(it.length, 'booking') : '')}
          onClick={() => pickDay(ds)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickDay(ds); } }}>
          <b className="n">{d.getDate()}</b>
          <span className="dots">
            {(dots.length > 5 ? dots.slice(0, 4) : dots).map(([c, o], j) => <i key={j} className={o ? 'o' : undefined} style={{ '--c': c } as CSSProperties} />)}
            {dots.length > 5 && <em>+{dots.length - 4}</em>}
          </span>
          <span className="evs">
            {it.slice(0, 3).map(([b, c]) => (
              <span key={b.id} className={'ev' + (c ? ' cont' : '') + (b.status === 'pending' ? ' pend' : '') + (isExt(b) ? ' ext' : '')} style={{ '--c': V(b.venue).color } as CSSProperties}>
                {isExt(b) ? (b.allDay ? '' : c ? (endD(b) === ds ? '→ ' + b.end + ' ' : '↔ ') : b.start + ' ') + b.ext : <>{c ? (endD(b) === ds ? '→ ' + b.end + ' ' : '↔ ') : b.start + ' '}{c ? V(b.venue).name : typeLabel(t, b)}</>}
              </span>
            ))}
            {it.length > 3 && <span className="more">+{it.length - 3}</span>}
          </span>
        </div>,
      );
    }
    return (
      <>
        <div className="wd">{[...Array(7)].map((_, i) => <span key={i}>{wdS(new Date(2024, 0, 1 + i))}</span>)}</div>
        <div className="mg" id="mg" ref={grid}>{cells}</div>
      </>
    );
  };

  // ---- неделя ----
  const weekGrid = () => {
    const days = [...Array(7)].map((_, i) => addD(wk, i));
    const ti = days.findIndex((d) => ymd(d) === today), nm = now.getHours() * 60 + now.getMinutes();
    const hrs = [];
    for (let i = 0; i < HN; i += 2) hrs.push(<span key={i}>{pad((8 + i) % 24)}:00</span>);
    return (
      <div className="wk" ref={grid}>
        <div className="wkh"><span />{days.map((d) => <span key={ymd(d)} className={ymd(d) === today ? 'tdy' : ''}>{wdS(d)}<small>{ddmm(d)}</small></span>)}</div>
        <div className="wkb">
          <div className="tcol">{hrs}</div>
          {days.map((d) => {
            const ds = ymd(d), a0 = pdT(ds, '08:00'), z0 = a0 + HN * 36e5, lanes: number[] = [];
            const pos = all.filter((b) => { if (!vis(b)) return false; const [x, yy] = span(b); return x < z0 && yy > a0; })
              .map((b) => { const [x, yy] = span(b); return { b, a: Math.max(x, a0), z: Math.min(yy, z0), c: x < a0, L: 0 }; })
              .sort((p, q) => p.a - q.a)
              .map((p) => { let L = lanes.findIndex((q) => q <= p.a); if (L < 0) { L = lanes.length; lanes.push(p.z); } else lanes[L] = p.z; return { ...p, L }; });
            const n = Math.max(1, lanes.length);
            return (
              <div className="dcol" key={ds} data-wd={ds} onClick={(e) => {
                if (e.target !== e.currentTarget || !app.can.create) return;
                const mm = H0 + Math.floor((e.nativeEvent.offsetY / HH) * 2) * 30;
                app.openSheet(<BookingForm date={ds} startT={pad(Math.floor(mm / 60) % 24) + ':' + pad(mm % 60)} />, 'form-new');
              }}>
                {pos.map(({ b, a, z, c, L }) => {
                  const v = V(b.venue);
                  if (isExt(b)) return (
                    <button key={b.id} className={'blk2 ext' + (c ? ' cont' : '')} data-b={b.id}
                      style={{ '--c': v.color, top: ((a - a0) / 36e5) * HH, height: Math.max(30, ((z - a) / 36e5) * HH - 3), left: `calc(${(L / n) * 100}% + 3px)`, width: `calc(${100 / n}% - 6px)` } as CSSProperties}
                      onClick={() => extTip(b)}>
                      <b>{v.name}</b>
                      <span><Icon n="sync" />{b.ext}</span>
                      {!b.allDay && <span>{c ? '→ ' : ''}{b.start}–{multi(b) ? ddmm(pd(endD(b))) + ' ' : ''}{b.end}</span>}
                    </button>
                  );
                  return (
                    <button key={b.id} className={'blk2' + (b.status === 'pending' ? ' pend' : '') + (c ? ' cont' : '')} data-b={b.id}
                      style={{ '--c': v.color, top: ((a - a0) / 36e5) * HH, height: Math.max(30, ((z - a) / 36e5) * HH - 3), left: `calc(${(L / n) * 100}% + 3px)`, width: `calc(${100 / n}% - 6px)` } as CSSProperties}
                      onClick={() => app.openSheet(<BookingView id={b.id} />, 'booking')}>
                      <b>{v.name}{b.status === 'confirmed' && <Icon n="check" />}</b>
                      <span><Icon n="users" />{+b.guests || 0}</span>
                      <span>{c ? '→ ' : ''}{b.start}–{multi(b) ? ddmm(pd(endD(b))) + ' ' : ''}{b.end}</span>
                      {+b.deposit > 0 && (+b.paid >= +b.deposit ? <span><Icon n="check" />{t('deposit')}</span> : <span style={{ color: '#FFD08A' }}>{t('remNoDeposit')}</span>)}
                      {b.receipt && <span><Icon n="clip" />{t('receipt')}</span>}
                    </button>
                  );
                })}
              </div>
            );
          })}
          {ti >= 0 && nm >= H0 && <div className="nowl" style={{ top: ((nm - H0) / 60) * HH }}><b>{pad(now.getHours())}:{pad(now.getMinutes())}</b></div>}
        </div>
      </div>
    );
  };

  // ---- панель дня ----
  const dayPanel = () => {
    const dayL = all.filter((b) => b.date === selD).sort(byStart);
    const contL = all.filter((b) => covers(b, selD) && b.status !== 'cancelled');
    const card = (b: Booking, cont?: boolean) => (isExt(b)
      ? <EvCard key={(cont ? 'c' : '') + b.id} b={b} cont={cont} badge={<span className="sub ext-b"><Icon n="sync" />{t('ic_fromFeed')}</span>} onOpen={() => extTip(b)} />
      : <EvCard key={(cont ? 'c' : '') + b.id} b={b} cont={cont} />);
    const nextB = data.bookings.filter((b) => b.status !== 'cancelled' && span(b)[1] >= Date.now()).sort(byStart)[0];
    const nearest = (
      <>
        <h3 style={selD === today && !dayL.length && !contL.length ? undefined : { marginTop: 16 }}><Icon n="clock" />{t('nearest')}</h3>
        {nextB ? <EvCard b={nextB} /> : <p className="empty">{t(data.venues.length ? 'nothingUpcoming' : 'emptyCal')}</p>}
      </>
    );
    if (selD === today && !dayL.length && !contL.length && !waitsOn(data.waits, selD).length) return nearest;
    return (
      <>
        <h3><Icon n="cal" />{fmtLong(pd(selD))}</h3>
        {dayL.length || contL.length ? (() => {
          // много броней в день — первые 3 и «Показать все», чтобы не листать длинный список
          const cards = [...contL.map((b) => card(b, true)), ...dayL.map((b) => card(b))];
          const open = dayAll === selD || cards.length <= 3;
          return <>{open ? cards : cards.slice(0, 3)}{!open && <button className="btn ghost" id="day-all" style={{ width: '100%', marginBottom: 8 }} onClick={() => setDayAll(selD)}>{t('cl_all', { n: cards.length })}</button>}</>;
        })() : <p className="empty">{t('freeDay')}</p>}
        {app.can.clients && (contL.length > 0 || dayL.some((b) => b.status !== 'cancelled') || waitsOn(data.waits, selD).length > 0) && <WaitChip date={selD} style={{ marginTop: 4 }} />}
        {selD !== today && nearest}
      </>
    );
  };

  return (
    <>
      {app.can.clients && <div className="seg2"><button className="on" onClick={() => app.go('cal')}><Icon n="cal" />{t('nav_cal')}</button><button onClick={() => app.go('stats')}><Icon n="stats" />{t('nav_stats')}</button></div>}
      <div className={'vcards' + (data.venues.length ? '' : ' none')}>
        {data.venues.map((v) => {
          const n = occDays(data.bookings, v.id, y, m);
          return (
            <button key={v.id} className={'vc' + (sel.size && !sel.has(v.id) ? ' dim' : '') + (v.on ? '' : ' off')} data-f={v.id} aria-pressed={sel.has(v.id)}
              style={{ '--c': v.color } as CSSProperties} onClick={() => app.toggleSel(v.id)}>
              <Icon n={v.icon || 'venues'} /><b>{v.name}</b><small className="ct">{t('busyN', { n })}</small><small className="cp">({t('upTo', { n: v.cap })})</small>
              <span className="pr"><i style={{ width: Math.round((n / dim) * 100) + '%' }} /></span>
            </button>
          );
        })}
      </div>
      <div className="navx">{navBtns}</div>
      {app.can.clients && <button className="btn pri newb top-only" onClick={newB}><Icon n="plus" />{t('newBooking')}</button>}
      <div className="calbox"
        onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchEnd={(e) => {
          if (!touch.current) return;
          const dx = e.changedTouches[0].clientX - touch.current.x, dy = e.changedTouches[0].clientY - touch.current.y;
          touch.current = null;
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) shift(dx < 0 ? 1 : -1);
        }}>
        <div className="navp">{navBtns}</div>
        {week ? weekGrid() : monthGrid()}
      </div>
      <div className="dayp" ref={dayRef}>{dayPanel()}</div>
      {app.can.clients && <button className="btn pri newb bot-only" onClick={newB}><Icon n="plus" />{t('newBooking')}</button>}
      <div className="legend">
        {/* цвета помещений видны на карточках сверху — здесь только значки статусов */}
        <span className="ok"><Icon n="check" /><span style={{ color: 'var(--mute)' }}>{t('confirmed')}</span></span>
        <span><i style={{ '--c': 'transparent', boxShadow: 'inset 0 0 0 2px var(--warn)' } as CSSProperties} />{t('legendPend')}</span>
        <span><i style={{ '--c': 'transparent', boxShadow: 'inset 0 0 0 2px #8F6BFF', borderRadius: '50%' } as CSSProperties} />{t('legendNight')}</span>
        {app.ext.length > 0 && <span><i className="ext-i" />{t('ic_ext')}</span>}
        <span className="sp" />
        <span className="vt">
          <button aria-pressed={!week} onClick={() => app.setMode('month')}><Icon n="grid" />{t('month')}</button>
          <button aria-pressed={week} onClick={() => {
            const s = pd(selD);
            app.setWk(monday(s.getFullYear() === y && s.getMonth() === m ? s : new Date(y, m, 1)));
            app.setMode('week');
          }}><Icon n="list" />{t('week')}</button>
        </span>
      </div>
    </>
  );
}

