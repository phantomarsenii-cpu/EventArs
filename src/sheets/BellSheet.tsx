import { useEffect, useRef, useState } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { EvCard } from '../components/EvCard';
import { reminders } from '../lib/booking';
import { prefs } from '../lib/prefs';
import { EZ, gesture, motion } from '../lib/motion';
import { goBackup } from './Small';
import { ClientMsg } from './ClientMsg';
import { WaitList } from './Waitlist';
import { freeWaits } from '../lib/waits';
import { pd } from '../lib/dates';

/** Напоминания. Каждое можно смахнуть в сторону (или нажать × на компьютере), есть «Вернуть». */
export function BellSheet() {
  const app = useApp();
  const { t, money, fmtDay } = useI18n();
  const list = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set()); // группы, где нажали «Показать все»
  const r = reminders(app.data.bookings, Date.now(), app.dismissed).filter((x) => !gone.has(x.key));
  const bk = app.bkRem && !gone.has('backup');
  const fw = freeWaits(app.data.waits || [], app.data.bookings, app.data.venues, app.today, app.dismissed).filter((x) => !gone.has(x.key));
  const n = r.length + fw.length + (bk ? 1 : 0);
  const label = (k: string, amount: number) => (k === 'nodep' ? t('remNoDeposit') : k === 'pending' ? t('remPending') : t('remUnpaid', { s: money(amount) }));

  /** Карточка улетает, место плавно схлопывается, потом напоминание скрывается насовсем. */
  const flyOut = (sw: HTMLElement, dir: number) =>
    new Promise<void>((res) => {
      const it = sw.querySelector<HTMLElement>('.nt-i')!, w = sw.offsetWidth, h = sw.offsetHeight;
      if (!motion()) return res();
      sw.dataset.dir = dir > 0 ? 'r' : 'l';
      sw.classList.add('arm');
      it.style.transition = 'transform .26s cubic-bezier(.4,0,1,1)';
      it.style.transform = `translateX(${dir * (w + 40)}px)`;
      setTimeout(() => {
        sw.querySelector('.nt-bg')!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' });
        sw.animate([{ height: h + 'px', marginBottom: '8px' }, { height: '0px', marginBottom: '0px' }], { duration: 300, easing: EZ, fill: 'forwards' }).finished.then(() => res(), () => res());
      }, 230);
    });

  const remove = (keys: string[], msg: string) => {
    setGone((g) => new Set([...g, ...keys]));
    const undo = app.dismiss(keys);
    app.toast(msg, () => { undo(); setGone((g) => { const x = new Set(g); keys.forEach((k) => x.delete(k)); return x; }); });
  };
  const removeOne = (sw: HTMLElement, dir: number) => { const k = sw.dataset.k!; flyOut(sw, dir).then(() => remove([k], t('rm_del'))); };
  const removeAll = () => {
    const all = [...(list.current?.querySelectorAll<HTMLElement>('.nt') || [])];
    // и те, что скрыты под «Показать все»
    const keys = [...(bk ? ['backup'] : []), ...fw.map((x) => x.key), ...r.map((x) => x.key)];
    Promise.all(all.map((x, i) => new Promise<void>((res) => setTimeout(() => flyOut(x, 1).then(res), motion() ? i * 60 : 0)))).then(() => remove(keys, t('rm_cleared')));
  };

  // жест: смахнуть карточку
  useEffect(() => {
    const root = list.current;
    if (!root) return;
    let s: { it: HTMLElement; sw: HTMLElement; x: number; y: number; dx: number; on: boolean; id: number; arm: boolean } | null = null;
    let block = 0;
    const down = (e: PointerEvent) => {
      const it = (e.target as Element).closest<HTMLElement>('.nt-i');
      if (!it || e.button > 0) return;
      s = { it, sw: it.parentElement!, x: e.clientX, y: e.clientY, dx: 0, on: false, id: e.pointerId, arm: false };
    };
    const move = (e: PointerEvent) => {
      if (!s || e.pointerId !== s.id) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (!s.on) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          s.on = true; gesture.horizontal = true;
          try { s.it.setPointerCapture(s.id); } catch { /* ignore */ }
          s.it.style.transition = 'none';
        } else if (Math.abs(dy) > 12) s = null;
        return;
      }
      e.preventDefault();
      s.dx = dx;
      const arm = Math.abs(dx) > s.sw.offsetWidth * 0.33;
      s.it.style.transform = `translateX(${dx}px)`;
      s.sw.dataset.dir = dx > 0 ? 'r' : 'l';
      (s.sw.querySelector('.nt-bg') as HTMLElement).style.opacity = String(Math.min(1, Math.abs(dx) / 56));
      if (arm !== s.arm) { s.arm = arm; s.sw.classList.toggle('arm', arm); if (arm) try { navigator.vibrate?.(8); } catch { /* ignore */ } }
    };
    const end = (e: PointerEvent) => {
      if (!s || e.pointerId !== s.id) return;
      const s0 = s; s = null;
      if (!s0.on) return;
      block = Date.now();
      setTimeout(() => { gesture.horizontal = false; }, 0);
      if (e.type === 'pointerup' && s0.arm) { (s0.sw.querySelector('.nt-bg') as HTMLElement).style.opacity = '1'; removeOne(s0.sw, s0.dx > 0 ? 1 : -1); return; }
      s0.it.style.transition = 'transform .42s var(--e)';
      s0.it.style.transform = '';
      s0.sw.classList.remove('arm');
      const bg = s0.sw.querySelector('.nt-bg') as HTMLElement;
      bg.style.transition = 'opacity .3s';
      bg.style.opacity = '0';
    };
    const click = (e: MouseEvent) => { if (Date.now() - block < 400 && (e.target as Element).closest('.nt')) { e.stopPropagation(); e.preventDefault(); } };
    root.addEventListener('pointerdown', down);
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('click', click, true);
    return () => {
      root.removeEventListener('pointerdown', down); root.removeEventListener('pointermove', move);
      root.removeEventListener('pointerup', end); root.removeEventListener('pointercancel', end); root.removeEventListener('click', click, true);
    };
  });

  // подсказка при первом открытии: верхняя карточка слегка отъезжает и показывает корзину
  useEffect(() => {
    if (!n || prefs.get('swHint') || !motion()) return;
    prefs.set('swHint', '1');
    const f = list.current?.querySelector<HTMLElement>('.nt');
    if (!f) return;
    const it = f.querySelector('.nt-i')!, bg = f.querySelector('.nt-bg')!;
    f.dataset.dir = 'r';
    const id = setTimeout(() => {
      it.animate([{ transform: 'none' }, { transform: 'translateX(64px)', offset: 0.4 }, { transform: 'translateX(64px)', offset: 0.6 }, { transform: 'none' }], { duration: 1300, easing: EZ });
      bg.animate([{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: 1300, easing: EZ });
    }, 650);
    return () => clearTimeout(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const wrap = (k: string, inner: React.ReactNode) => (
    <div className="nt" data-k={k} key={k}>
      <div className="nt-bg" aria-hidden="true"><Icon n="trash" className="tl" /><Icon n="trash" className="tr" /></div>
      <div className="nt-i">{inner}</div>
      <button className="nt-x" aria-label={t('rm_x')} onClick={(e) => removeOne((e.currentTarget.parentElement as HTMLElement), 1)}><Icon n="x" /></button>
    </div>
  );

  /** Группа напоминаний одного вида: заголовок с числом, первые 3, остальные по «Показать все». */
  const group = (k: string, title: string, items: React.ReactNode[]) => !items.length ? null : (
    <div className="nt-g" key={k} data-g={k}>
      <h3 className="sec set-g">{title} · {items.length}</h3>
      {open.has(k) ? items : items.slice(0, 3)}
      {!open.has(k) && items.length > 3 && <button className="btn ghost nt-all" style={{ width: '100%', marginBottom: 8 }} onClick={() => setOpen((o) => new Set([...o, k]))}>{t('cl_all', { n: items.length })}</button>}
    </div>
  );
  return (
    <>
      <h2>{t('reminders')}</h2>
      <div id="bellL" ref={list}>
        {n ? (
          <>
            <div className="nt-hd"><p>{t('rm_hint')}</p>{n > 1 && <button onClick={removeAll}><Icon n="trash" />{t('rm_clear')}</button>}</div>
            {bk && wrap('backup', (
              <button className="li" onClick={() => { app.closeSheet(); goBackup(app); }}>
                <span className="av"><Icon n="backup" /></span>
                <span><b>{t('remBackup')}</b><small>{t('lastBackup', { d: app.lastBackup ? fmtDay(new Date(app.lastBackup)) : t('never') })}</small></span>
                <Icon n="r" />
              </button>
            ))}
            {group('wait', t('rm_gWait'), fw.map((x) => wrap(x.key, (
              <button className="li" data-wait={x.date} onClick={() => app.openSheet(<WaitList date={x.date} freed />, 'waitlist')}>
                <span className="av"><Icon n="users" /></span>
                <span><b>{t('remWait', { d: fmtDay(pd(x.date)) })}</b><small>{t('wl_n', { n: x.list.length })} · {x.list.map((w) => w.client).filter(Boolean).join(', ')}</small></span>
                <Icon n="r" />
              </button>
            ))))}
            {(['nodep', 'pending', 'unpaid'] as const).map((kind) => group(kind, t(kind === 'nodep' ? 'rm_gNodep' : kind === 'pending' ? 'rm_gPend' : 'rm_gUnpaid'), r.filter((x) => x.kind === kind).map((x) => wrap(x.key, (
              <>
                <EvCard b={x.b} badge={<span className={'st ' + (x.kind === 'pending' ? 'pending' : 'cancelled')} style={{ marginTop: 4 }}>{label(x.kind, x.amount)}</span>} />
                {x.kind !== 'pending' && <button className="chipb nt-msg" data-msg={x.b.id} onClick={() => app.openSheet(<ClientMsg id={x.b.id} kind="remind" />, 'msg')}><Icon n="chat" />{t('msg_remindBtn')}</button>}
              </>
            )))))}
          </>
        ) : <p className="empty">{t('noReminders')}</p>}
      </div>
    </>
  );
}
