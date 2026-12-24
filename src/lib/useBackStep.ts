import { useEffect, useRef } from 'react';
import { pushStep } from './backstack';

/** Пока open — «Назад» вызывает close, а не закрывает всю панель. */
export function useBackStep(open: boolean, close: () => void) {
  const fn = useRef(close);
  fn.current = close;
  useEffect(() => {
    if (!open) return;
    let closed = false;
    const done = pushStep(() => { closed = true; fn.current(); });
    return () => { if (!closed) done(); };
  }, [open]);
}
