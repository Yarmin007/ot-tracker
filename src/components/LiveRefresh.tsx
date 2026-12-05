"use client";

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { liveStamp } from '@/app/[locale]/(app)/live';

/** How often an open screen checks for news (only while it's on screen). */
const EVERY_MS = 15000;

/**
 * Keeps statuses and the supervisor's list up to date without reloading:
 * checks now and then (and when the app comes back to the front), and
 * refreshes the page data only when something changed.
 */
export function LiveRefresh() {
  const router = useRouter();
  const last = useRef<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let busy = false;
    const check = async () => {
      if (busy || stopped || document.visibilityState !== 'visible' || !navigator.onLine) return;
      busy = true;
      try {
        const stamp = await liveStamp();
        if (!stopped && stamp) {
          if (last.current !== null && stamp !== last.current) router.refresh();
          last.current = stamp;
        }
      } catch {
        // Offline or signed out: try again next time.
      } finally {
        busy = false;
      }
    };
    check();
    const timer = setInterval(check, EVERY_MS);
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [router]);

  return null;
}
