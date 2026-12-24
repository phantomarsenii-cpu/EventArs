import { useState, type CSSProperties, type ReactNode } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon, type IconName } from '../components/Icon';
import { newId, venueOf } from '../lib/booking';
import { shrink } from '../lib/image';
import { EZ, motion } from '../lib/motion';
import { COLORS, FEATS, VICONS, type Venue } from '../lib/types';
import { IcalPanel } from '../components/IcalPanel';
import { useBackStep } from '../lib/useBackStep';

/** Добавить или изменить помещение. hint — подсказка над формой (например, после обучения). */
export function VenueForm({ id, hint }: { id?: string; hint?: string }) {
  const app = useApp();
  const { t, plural } = useI18n();
  const { data } = app;
  const [v, setV] = useState<Venue>(() => (id ? { ...venueOf(data.venues, id) } : {
    id: '', name: '', cap: 50, color: COLORS[data.venues.length % COLORS.length], icon: 'venues', feat: [], desc: '', photo: '', on: true,
  }));
  const [cap, setCap] = useState(String(v.cap));
  const [err, setErr] = useState('');
  const [arm, setArm] = useState(false);
  const n = id ? data.bookings.filter((b) => b.venue === id).length : 0;
  const set = <K extends keyof Venue>(k: K, val: Venue[K]) => setV((p) => ({ ...p, [k]: val }));

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const name = v.name.trim();
    if (!name) return setErr(t('needVname'));
    const nv: Venue = { ...v, name, cap: Math.max(1, +cap || 1), desc: v.desc.trim(), id: v.id || newId('v') };
    app.saveVenue(nv).then(() => { app.sheetBack(); app.toast(t('venueSaved')); }, (e) => { if ((e as Error)?.message !== 'noRights') app.toast(t('noSave')); });
  };
  const del = () => {
    if (!arm) return setArm(true);
    app.closeSheet();
    app.setSel((s) => { const x = new Set(s); x.delete(id!); return x; });
    const card = document.querySelector(`#v-venues [data-id="${CSS.escape(id!)}"]`);
    const done = () => { app.removeVenue(id!); app.toast(t('venueDeleted')); };
    if (card && motion()) card.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.9) translateY(10px)' }], { duration: 420, easing: EZ, fill: 'forwards' }).finished.then(done, done);
    else done();
  };

  return (
    <>
      <h2>{id ? v.name || t('addVenue') : t('addVenue')}</h2>
      {hint && <p className="empty" style={{ margin: '-4px 0 12px' }}>{hint}</p>}
      <form id="vf" noValidate onSubmit={save}>
        <label className="fld"><span>{t('venueName')}</span><input id="v-name" value={v.name} onChange={(e) => { set('name', e.target.value); setErr(''); }} /></label>
        <label className="fld"><span>{t('capacity')}</span><input id="v-cap" type="number" min={1} inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value)} /></label>
        <div className="checks"><label><input type="checkbox" id="v-on" checked={v.on} onChange={(e) => set('on', e.target.checked)} />{t('activeVenue')}</label></div>
        <Fold id="v-look" icon="star" title={t('vf_look')} sub={t('vf_lookS')}>
        <div className="fld"><span>{t('color')}</span><div className="sw">
          {COLORS.map((c) => <label key={c}><input type="radio" name="v-color" value={c} checked={c === v.color} aria-label={c} onChange={() => set('color', c)} /><span style={{ '--c': c } as CSSProperties} /></label>)}
        </div></div>
        <div className="fld"><span>{t('vicon')}</span><div className="sw">
          {VICONS.map((k) => <label key={k}><input type="radio" name="v-icon" value={k} checked={k === v.icon} aria-label={k} onChange={() => set('icon', k)} /><span><Icon n={k} /></span></label>)}
        </div></div>
        <label className="fld"><span>{t('photo')}</span><input id="v-photo" type="file" accept="image/*" onChange={(e) => shrink(e.target.files?.[0], 1200).then((u) => u && set('photo', u))} /></label>
        <div id="v-pp">{/^data:image\//.test(v.photo) && <img className="bigimg" src={v.photo} alt="" />}</div>
        </Fold>
        <Fold id="v-more" icon="list" title={t('vf_more')} sub={v.feat.length ? v.feat.map((f) => t(('fe_' + f) as 'fe_tables')).join(', ') : t('vf_moreS')}>
        <div className="fld"><span>{t('equipment')}</span><div className="checks">
          {FEATS.map((fe) => (
            <label key={fe}><input type="checkbox" name="v-feat" value={fe} checked={v.feat.includes(fe)}
              onChange={(e) => set('feat', e.target.checked ? [...v.feat, fe] : v.feat.filter((x) => x !== fe))} />{t(('fe_' + fe) as 'fe_tables')}</label>
          ))}
        </div></div>
        <label className="fld"><span>{t('description')}</span><textarea id="v-desc" value={v.desc} onChange={(e) => set('desc', e.target.value)} /></label>
        </Fold>
        {id && <IcalPanel venue={id} />}
        <p className="err" id="v-err" role="alert">{err}</p>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => app.sheetBack()}>{t('cancel')}</button>
          <button className="btn pri" type="submit">{t('save')}</button>
          {id && (
            <>
              {n > 0 && <p className="empty full" style={{ margin: '6px 0 0' }}>{t('delVenueWarn', { b: plural(n, 'booking') })}</p>}
              <button type="button" className="btn danger full" onClick={del}><Icon n="trash" /><span>{arm ? t('confirmDel') : t('delVenue')}</span></button>
            </>
          )}
        </div>
      </form>
    </>
  );
}

/** Свёрнутый раздел формы: заголовок с подписью, содержимое — по нажатию. */
function Fold({ id, icon, title, sub, children }: { id: string; icon: IconName; title: string; sub: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useBackStep(open, () => setOpen(false));
  return (
    <div className="ic fold">
      <button type="button" className="opt perm-tg" id={id} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon n={icon} />
        <span><b>{title}</b><small>{sub}</small></span>
        <i className="perm-chev" aria-hidden="true"><Icon n="r" /></i>
      </button>
      {open && <div className="fold-b">{children}</div>}
    </div>
  );
}
