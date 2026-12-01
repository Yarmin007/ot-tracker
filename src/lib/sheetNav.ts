/**
 * Remembers that the sheet viewer was opened from inside the app (not from a
 * notification or a fresh page load), so its Back button can simply go back in
 * history: instant, and the dashboard comes back as it was.
 */
const KEY = '__otSheetFromApp';

export function markSheetOpenedFromApp() {
  (window as unknown as Record<string, boolean>)[KEY] = true;
}

export function sheetOpenedFromApp() {
  return (window as unknown as Record<string, boolean>)[KEY] === true;
}
