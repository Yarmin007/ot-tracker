'use client';

import { useEffect, useRef, useState } from 'react';

/** A number that runs up (or down) to its new value instead of jumping. */
export function useCountUp(target: number, ms = 800) {
  // Starts at 1 minute, not 0 (0 would flash "no overtime").
  const [shown, setShown] = useState(() => Math.min(target, 1));
  const from = useRef(shown);
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    const a = from.current;
    let id = 0;
    const tick = (now: number) => {
      const k = still ? 1 : Math.min(1, (now - start) / ms);
      const v = a + (target - a) * (1 - Math.pow(1 - k, 3));
      from.current = v;
      setShown(v);
      if (k < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [target, ms]);
  return Math.round(shown);
}
