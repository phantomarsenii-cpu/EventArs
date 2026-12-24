import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { useBackStep } from '../lib/useBackStep';

/** Свёрнутый раздел формы: заголовок с подписью, содержимое — по нажатию. «Назад» сворачивает раздел, а не закрывает форму.
 *  force — раскрыть самому (например, ошибка в поле внутри). */
export function Fold({ id, icon, title, sub, force, children }: { id: string; icon: IconName; title: string; sub: ReactNode; force?: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useBackStep(open, () => setOpen(false));
  useEffect(() => { if (force) setOpen(true); }, [force]);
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
