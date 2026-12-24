import { useEffect, useRef, useState } from 'react';
import { LANGS, LNAME, browserLang, useI18n, type Lang } from '../i18n';
import { useBackStep } from '../lib/useBackStep';
import { useApp } from '../state';
import { EZ, motion } from '../lib/motion';
import { Chev, Icon } from './Icon';

/** Кнопка языка с выпадающим мини-меню. */
export function LangMenu() {
  const { lang, langPref, setLang } = useApp();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  useBackStep(open, () => setOpen(false));
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const LG = LANGS.find((x) => x[0] === lang) || LANGS[0];

  useEffect(() => {
    if (!open) return;
    const f = box.current?.querySelector<HTMLElement>('.lmenu [aria-checked=true]') || box.current?.querySelector<HTMLElement>('.lmenu button');
    // Список длинный и прокручивается: выбранный язык — в середину меню (страницу не двигаем).
    const m = box.current?.querySelector<HTMLElement>('.lmenu');
    if (m && f) m.scrollTop += f.getBoundingClientRect().top - m.getBoundingClientRect().top - (m.clientHeight - f.offsetHeight) / 2;
    const id = setTimeout(() => f?.focus({ preventScroll: true }), 40);
    const down = (e: PointerEvent) => { if (!(e.target as Element).closest('#lngB')) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); btn.current?.focus(); } };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key, true);
    return () => { clearTimeout(id); document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key, true); };
  }, [open]);

  const pick = (v: 'auto' | Lang) => {
    setOpen(false);
    btn.current?.focus({ preventScroll: true });
    if (v === langPref) return;
    setLang(v);
    if (motion()) {
      document.getElementById('main')?.animate([{ opacity: 0, filter: 'blur(4px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 380, easing: EZ });
      for (const x of document.querySelectorAll('.tabs span,.side nav span')) x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380 });
    }
  };

  return (
    <div className={'lsel' + (open ? ' open' : '')} id="lngB" ref={box}>
      <button className="lbtn" ref={btn} aria-haspopup="menu" aria-expanded={open} aria-label={t('langTitle') + ': ' + LG[1]} onClick={() => setOpen((o) => !o)}>
        <Icon n="globe" /><b>{LG[2]}</b><Chev />
      </button>
      <div className="lmenu" role="menu">
        <small>{t('langTitle')}</small>
        {LANGS.map(([k, n, c]) => (
          <button key={k} role="menuitemradio" data-lang={k} aria-checked={k === lang} onClick={() => pick(k)}>
            <span className="cd">{c}</span><span>{n}</span><Icon n="check" className="ck" />
          </button>
        ))}
        <hr />
        <button role="menuitemcheckbox" className="auto" data-lang="auto" aria-checked={langPref === 'auto'} onClick={() => pick('auto')}>
          <span className="cd"><Icon n="globe" /></span>
          <span>{t('auto')}<br /><small style={{ padding: 0 }}>{t('autoNote', { l: LNAME[browserLang()] })}</small></span>
          <Icon n="check" className="ck" />
        </button>
      </div>
    </div>
  );
}
