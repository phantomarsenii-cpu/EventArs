import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state';
import { LANGS, browserLang, useI18n, type Key } from '../i18n';
import { prefs } from '../lib/prefs';
import { isDemo } from '../lib/demo';
import { EZ, motion } from '../lib/motion';
import { VenueForm } from '../sheets/VenueForm';
import { cloudOn } from '../lib/api';
import { installed } from '../lib/install';
import { InstallHelp } from './InstallHelp';
import { TransferIn } from './Transfer';
import { speechApi } from '../lib/voice';

type Step = { k: string; sel?: string[]; cal?: boolean; when?: () => boolean; news?: boolean };
const ALL_STEPS: Step[] = [
  { k: 'welcome' },
  { k: 'install', when: () => !installed() }, // сразу: на iPhone у приложения на главном экране своё хранилище
  // помещений ещё нет — карточек над календарём нет, показываем раздел «Помещения»
  { k: 'venues', sel: ['#v-cal .vcards:not(.none)', '#tabs button:nth-child(4)', '#snav [data-v=venues]'], cal: true },
  { k: 'cal', sel: ['#v-cal .calbox'], cal: true },
  { k: 'day', sel: ['#v-cal .dayp', '#v-cal .calbox'], cal: true },
  { k: 'news', news: true, when: () => false }, // только в «Что нового»
  { k: 'add', sel: ['#tabs .tadd', '#v-cal .newb.top-only'], cal: true },
  { k: 'voice', sel: ['#tabs .tadd', '#v-cal .newb.top-only'], cal: true, news: true, when: () => !!speechApi() },
  { k: 'confirm', sel: ['#v-cal .dayp', '#v-cal .calbox'], cal: true, news: true },
  { k: 'pays', sel: ['#v-cal .dayp', '#v-cal .calbox'], cal: true, news: true },
  { k: 'wait', sel: ['#v-cal .dayp', '#v-cal .calbox'], cal: true, news: true },
  { k: 'lang', sel: ['#lngB'] },
  { k: 'bell', sel: ['#bell'] },
  { k: 'nav', sel: ['#tabs', '#snav'] },
  { k: 'tips', sel: ['#v-cal .seg2 button:nth-child(2)', '#snav [data-v=stats]'], cal: true, news: true },
  { k: 'account', sel: ['#tabs [data-act=more]', '#snav [data-v=account]'], when: cloudOn },
  { k: 'team', sel: ['#tabs [data-act=more]', '#snav [data-v=team]'], when: cloudOn },
  { k: 'backup', sel: ['#tabs [data-act=more]', '.side .user'], when: () => !cloudOn() },
  { k: 'final' },
];
/** Отметка, что «Что нового» про оплаты, подтверждение, голос и т. д. уже показано. */
export const NEWS = 'news1';
const shown = (el: Element | null): el is HTMLElement => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 2 && r.height > 2 && getComputedStyle(el).visibility !== 'hidden';
};

/**
 * Видимая область элемента вместе с содержимым, которое выступает за его края
 * (например, круглый «+» над кнопкой «Бронь»). В прокручиваемые и обрезанные блоки
 * не заглядываем: то, что за их краем, на экране не видно.
 */
function box(el: HTMLElement) {
  const b = el.getBoundingClientRect();
  const u = { l: b.left, t: b.top, r: b.right, b: b.bottom };
  const walk = (n: Element, depth: number) => {
    const cs = getComputedStyle(n);
    if (depth > 6 || cs.overflowX !== 'visible' || cs.overflowY !== 'visible') return;
    for (const c of n.children) {
      const cc = getComputedStyle(c);
      if (cc.display === 'none' || cc.visibility === 'hidden' || +cc.opacity === 0 || cc.position === 'fixed') continue;
      const x = c.getBoundingClientRect();
      if (x.width > 1 && x.height > 1) { u.l = Math.min(u.l, x.left); u.t = Math.min(u.t, x.top); u.r = Math.max(u.r, x.right); u.b = Math.max(u.b, x.bottom); }
      walk(c, depth + 1);
    }
  };
  walk(el, 0);
  return u;
}

/** Отступы под вырез/статус-бар и полоску «домой» (iPhone, iPad в режиме приложения). */
function safeArea() {
  const p = document.createElement('div');
  p.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-top:var(--sat);padding-bottom:var(--sab)';
  document.body.appendChild(p);
  const cs = getComputedStyle(p), r = { top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0 };
  p.remove();
  return r;
}

/** Обучение при первом запуске: затемнение, подсветка элемента и окошко с шагами (как в WayArs). */
export function Tour() {
  const app = useApp();
  const { t } = useI18n();
  const [i, setI] = useState(0);
  const [on, setOn] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [choice, setChoice] = useState<'clean' | 'demo' | 'login'>('clean');
  const hole = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLElement | null>(null);
  const prev = useRef(0);
  const focusBack = useRef<Element | null>(null);
  // шаги выбираются при запуске: установка — если ещё не установлено, облако — если оно подключено.
  // «Что нового» (tourOn === 'news') — для тех, кто обучение уже прошёл: только новые функции.
  const news = useRef(false);
  const STEPS = useMemo(() => news.current
    ? ALL_STEPS.filter((s) => s.news && (s.k === 'news' || !s.when || s.when())).concat({ k: 'final' })
    : ALL_STEPS.filter((s) => !s.when || s.when()), [mounted]); // eslint-disable-line react-hooks/exhaustive-deps
  const empty = !app.data.venues.length && !app.data.bookings.length;
  const last = i === STEPS.length - 1;

  // старт и финиш
  useEffect(() => {
    if (app.tourOn) {
      focusBack.current = document.activeElement;
      news.current = app.tourOn === 'news';
      setI(0); prev.current = 0; setChoice('clean'); setMounted(true);
      app.closeSheet();
      requestAnimationFrame(() => requestAnimationFrame(() => setOn(true)));
    } else if (mounted) {
      setOn(false);
      const id = setTimeout(() => setMounted(false), motion() ? 460 : 0);
      return () => clearTimeout(id);
    }
  }, [app.tourOn]); // eslint-disable-line react-hooks/exhaustive-deps

  const place = useCallback(() => {
    const h = hole.current, c = card.current;
    if (!h || !c) return;
    const vw = innerWidth, vh = innerHeight, pad = 6, cw = c.offsetWidth, ch = c.offsetHeight, gap = 14;
    const sa = safeArea(), bar = document.querySelector<HTMLElement>('.demo-bar')?.offsetHeight || 0; // карточка не заезжает под верхнюю полосу
    const top = 12 + Math.max(sa.top, bar), bottom = 12 + sa.bottom;
    let r: { l: number; t: number; w: number; h: number } | null = null;
    const el = target.current;
    if (shown(el)) {
      const b = box(el);
      const l = Math.max(4, b.l - pad), tp = Math.max(4, b.t - pad), rr = Math.min(vw - 4, b.r + pad), bb = Math.min(vh - 4, b.b + pad);
      if (rr - l > 4 && bb - tp > 4) r = { l, t: tp, w: rr - l, h: bb - tp };
    }
    if (r) { h.classList.remove('c'); Object.assign(h.style, { left: r.l + 'px', top: r.t + 'px', width: r.w + 'px', height: r.h + 'px', borderRadius: Math.min(18, r.h / 2, r.w / 2) + 'px' }); }
    else { h.classList.add('c'); Object.assign(h.style, { left: vw / 2 + 'px', top: vh / 2 + 'px', width: '0px', height: '0px' }); }
    let y: number;
    if (!r) y = (vh - ch) / 2;
    else { const below = vh - (r.t + r.h), above = r.t; y = below >= ch + gap || below >= above ? r.t + r.h + gap : r.t - gap - ch; }
    y = Math.min(Math.max(y, top), Math.max(top, vh - ch - bottom));
    let x = (vw - cw) / 2;
    if (r && vw >= 700) x = Math.min(Math.max(r.l + r.w / 2 - cw / 2, 16), vw - cw - 16);
    c.style.left = x + 'px';
    c.style.top = y + 'px';
  }, []);

  // переход к шагу
  useLayoutEffect(() => {
    if (!mounted) return;
    const s = STEPS[i];
    document.querySelector<HTMLElement>('#lngB.open .lbtn')?.click();
    if (s.cal && app.view !== 'cal') app.go('cal');
    let tm = 0;
    const run = () => {
      target.current = s.sel ? s.sel.map((q) => document.querySelector(q)).find(shown) || null : null;
      if (body.current && i !== prev.current && motion())
        body.current.animate([{ opacity: 0, transform: `translateX(${(i > prev.current ? 1 : -1) * 14}px)` }, { opacity: 1, transform: 'none' }], { duration: 340, easing: EZ });
      prev.current = i;
      card.current?.querySelector<HTMLElement>('[data-tr=next]')?.focus({ preventScroll: true });
      const el = target.current;
      let wait = 0;
      if (el) {
        const r = el.getBoundingClientRect(), vh = innerHeight;
        if ((r.top < 60 || r.bottom > vh - 90) && el.closest('#main')) {
          el.scrollIntoView({ block: r.height > vh * 0.5 ? 'start' : 'center', behavior: motion() ? 'smooth' : 'auto' });
          wait = motion() ? 420 : 30;
        }
      }
      if (wait) tm = window.setTimeout(place, wait); else place();
      // элемент или его содержимое ещё въезжает (анимация появления) — пересчитать рамку, когда закончится
      const anims = el?.getAnimations?.({ subtree: true }).filter((a) => a.playState === 'running') || [];
      if (anims.length) Promise.all(anims.map((a) => a.finished.catch(() => null))).then(() => { if (target.current === el) requestAnimationFrame(place); });
    };
    const id = requestAnimationFrame(run);
    return () => { cancelAnimationFrame(id); clearTimeout(tm); };
  }, [i, mounted, app.lang]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!mounted) return;
    let raf = 0;
    const re = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };
    addEventListener('resize', re);
    visualViewport?.addEventListener('resize', re);
    return () => { removeEventListener('resize', re); visualViewport?.removeEventListener('resize', re); };
  }, [mounted, place]);

  const finish = () => {
    prefs.set('tourDone', '1');
    prefs.set(NEWS, '1');
    app.setTourOn(false);
    const atEnd = last;
    if (atEnd && empty && choice === 'clean') {
      app.go('venues');
      setTimeout(() => app.openSheet(<VenueForm hint={t('tr_cleanDone')} />, 'venue'), motion() ? 520 : 0);
      return;
    }
    if (atEnd && empty && choice === 'login') {
      app.go('account');
      return;
    }
    if (atEnd && empty && choice === 'demo') { app.loadDemo().then(() => app.toast(t('resetDone'))); return; }
    const f = focusBack.current as HTMLElement | null;
    if (f?.focus && document.contains(f)) f.focus({ preventScroll: true });
  };
  const next = () => (last ? finish() : setI(i + 1));
  const back = () => i > 0 && setI(i - 1);

  // клавиатура: Esc — пропустить, стрелки — шаги, Tab — по кнопкам окошка
  useEffect(() => {
    if (!mounted) return;
    const k = (e: KeyboardEvent) => {
      const tg = e.target as Element;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return finish(); }
      if (e.key === 'ArrowRight' && !tg.closest('.tr-ch')) { e.preventDefault(); e.stopPropagation(); return next(); }
      if (e.key === 'ArrowLeft' && !tg.closest('.tr-ch')) { e.preventDefault(); e.stopPropagation(); return back(); }
      if (e.key === 'Tab') {
        const f = [...(card.current?.querySelectorAll<HTMLElement>('button,input') || [])];
        if (!f.length) return;
        const j = f.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        f[(j + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      } else if (!card.current?.contains(tg)) e.stopPropagation();
    };
    document.addEventListener('keydown', k, true);
    return () => document.removeEventListener('keydown', k, true);
  });

  if (!mounted) return null;
  const s = STEPS[i], n = STEPS.length;
  return (
    <div className={'tour' + (on ? ' on' : '')} id="tour" onClick={(e) => e.stopPropagation()}>
      <div className="tr-hole c" ref={hole} />
      <div className="tr-card" role="dialog" aria-modal="true" aria-labelledby="tr-h" tabIndex={-1} ref={card}>
        <div className="tr-top">
          {i === 0 ? <span className="lg"><img src="logo.png" alt="" /><span>Event<em>Ars</em></span></span> : <span />}
          <span>{i + 1} / {n}</span>
        </div>
        <div className="tr-bar"><i style={{ width: ((i + 1) / n) * 100 + '%' }} /></div>
        <div className="tr-body" aria-live="polite" ref={body}>
          <h3 id="tr-h">{t(('tr_' + s.k + '_t') as Key)}</h3>
          <p>{t(('tr_' + s.k + (s.k === 'venues' && !app.data.venues.length ? '0' : '')) as Key)}</p>
          {s.k === 'welcome' && installed() && empty && !app.auth && (
            <div className="tr-tf" id="tr-tf">
              <b style={{ display: 'block', margin: '12px 0 4px' }}>{t('tf_in')}</b>
              <span className="tr-small" style={{ marginTop: 0, marginBottom: 8 }}>{t('tf_inS')}</span>
              <TransferIn />
            </div>
          )}
          {s.k === 'welcome' && (
            <>
              <span className="tr-small">{t(app.langPref === 'auto' ? 'tr_langAuto' : 'tr_langManual')}</span>
              <div className="tr-lang">
                {[...LANGS].sort((a, b) => +(b[0] === app.lang) - +(a[0] === app.lang)).map(([k, nm, c]) => (
                  <button key={k} data-trl={k} aria-pressed={k === app.lang} onClick={() => app.setLang(k === browserLang() ? 'auto' : k)}>
                    <span className="cd">{c}</span>{nm}
                  </button>
                ))}
              </div>
            </>
          )}
          {s.k === 'install' && <InstallHelp compact />}
          {last && empty && (
            <>
              <span className="tr-small">{t('tr_how')}</span>
              <div className="tr-ch">
                <label><input type="radio" name="tr-d" checked={choice === 'clean'} onChange={() => setChoice('clean')} /><span><b>{t('tr_clean')}</b><small>{t('tr_cleanS')}</small></span></label>
                <label><input type="radio" name="tr-d" checked={choice === 'demo'} onChange={() => setChoice('demo')} /><span><b>{t('tr_keep')}</b><small>{t('tr_keepS')}</small></span></label>
                {cloudOn() && !app.auth && <label><input type="radio" name="tr-d" checked={choice === 'login'} onChange={() => setChoice('login')} /><span><b>{t('tr_login')}</b><small>{t('tr_loginS')}</small></span></label>}
              </div>
            </>
          )}
          {last && isDemo(app.data) && <span className="tr-small">{t('demoNow')}</span>}
        </div>
        <div className="tr-btns">
          {!last && <button className="skip" data-tr="skip" onClick={finish}>{t('tr_skip')}</button>}
          <span className="sp" />
          {i > 0 && <button data-tr="back" onClick={back}>{t('tr_back')}</button>}
          <button className="nx" data-tr="next" onClick={next}>{t(last ? 'tr_done' : i === 0 ? 'tr_start' : 'tr_next')}</button>
        </div>
      </div>
    </div>
  );
}
