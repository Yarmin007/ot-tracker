# Hamad School OT Sheet

Staff record their overtime; the app works out the overtime hours and produces
the school's OT sheet (Dhivehi or English) as a PDF. Installable as an app on
phones (PWA). Dhivehi first, English one tap away.

Built with Next.js 16 (App Router), Supabase (sign-in, database) and Tailwind CSS 4.
Hosted on Vercel.

## Who sees what

| Role | How | Sees |
|---|---|---|
| Teacher | Anyone with a school email | Their own entries, totals and OT sheet |
| LT (leading teacher) | Set by the admin | Same as a teacher; staff choose their LT in Settings |
| Admin (office) | Set by the admin | Everyone's totals, sheets, LT teams, roles and school holidays. No personal sheet |

Roles live in the `user_roles` table and are changed from the Admin screen.

## Overtime rules (`src/lib/ot.ts`)

- Sheet month: 16th of one month to the 15th of the next.
- Working days: the first 2 hours of each day (6 on Saturdays) complete the
  normal hours; only the time after that is overtime.
- Fridays and school holidays (set by the admin): the whole session is overtime.

## Run locally

```bash
npm install
npm run dev
```

`.env.local` needs:

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=        # server only, never commit
NEXT_PUBLIC_VAPID_PUBLIC_KEY=     # monthly reminder notifications
VAPID_PRIVATE_KEY=
CRON_SECRET=                      # protects /api/cron/monthly-reminder
ALLOWED_EXTRA_EMAILS=             # optional: non-school addresses allowed to sign in
```

## Database changes

SQL files in `supabase/migrations/` are run by hand, in order, in the Supabase
dashboard (SQL Editor). The app keeps working before the newest ones are run.

## Fonts

English uses the device's own app font. Fonts that ship with the app (no font
downloads at build time): Faruma and MV Waheed (Dhivehi) and Caladea (the English
PDF sheet). Their licences are next to them in `src/app/fonts/`.
