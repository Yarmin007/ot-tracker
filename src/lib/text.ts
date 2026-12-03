/**
 * "PRIMARY TEACHER" / "primary teacher" -> "Primary Teacher": first letter of
 * each word capital, the rest small. Short all-caps words (LT, ICT, HR) stay as
 * they are, unless the whole text was typed in capitals. Dhivehi is untouched.
 */
export function titleCase(value: string | null | undefined) {
  const text = (value ?? '').trim().replace(/\s+/g, ' ');
  const allCaps = text === text.toUpperCase();
  return text
    .split(' ')
    .map((word) =>
      !allCaps && word.length <= 3 && word === word.toUpperCase()
        ? word
        : word.toLowerCase().replace(/(^|[-/(])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase()),
    )
    .join(' ');
}
