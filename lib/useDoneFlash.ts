import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * For a Button's `done`: call flash() once a save has worked, and the button
 * shows its tick for a moment, then goes back to its label by itself.
 */
export function useDoneFlash(ms = 1600): [done: boolean, flash: () => void] {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const flash = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setDone(true);
    timer.current = setTimeout(() => setDone(false), ms);
  }, [ms]);

  return [done, flash];
}
