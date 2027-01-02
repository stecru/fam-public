# Fam — public version

Your people, in one place. Messages, photos (including one-time photos),
a shared calendar with RSVPs, who's plugged in / last seen, seen-by read
receipts, and a weekly check-in (1–10, struggle, win) — for family on any
phone, no iMessage/WhatsApp/Telegram/Messenger needed.

Stack: **Next.js (React) on Vercel (free) + Supabase (free)** for the database.
Only you, the owner, need accounts. Family just opens the link and joins
with the invite code.

Without Supabase keys the app runs in **preview mode** (data stays in that
one browser) so you can click through it first. Add the keys and redeploy
for the real multi-phone version.

## Deploy for free — exact steps

### 1. Supabase (database) — ~5 minutes
1. Go to https://supabase.com → **Start your project** → sign up (free).
2. **New project**: name it `fam`, pick a strong database password
   (save it in your password manager), choose the region closest to you,
   Free plan → **Create new project**. Wait ~2 minutes for it to spin up.
3. Left sidebar → **SQL Editor** → **New query**.
4. Open `supabase/schema.sql` from this folder, copy the whole file,
   paste it in, click **Run**. You should see "Success".
5. Left sidebar → **Project Settings** (gear) → **API**. Copy two values:
   - **Project URL** (looks like `https://abcd1234.supabase.co`)
   - **anon public** key (long string under "Project API keys")
   Keep these handy for step 3. Never share the `service_role` key.

### 2. Put the code on GitHub (so Vercel can deploy it)
1. Go to https://github.com → sign up / sign in (free).
2. **New repository** → name it `fam` → Private is fine → **Create**.
3. Upload this folder's contents (GitHub web: **uploading an existing file**,
   drag everything in, commit) — or with git:
   ```bash
   cd fam-public
   git init && git add . && git commit -m "Fam v1"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/fam.git
   git push -u origin main
   ```

### 3. Vercel (hosting) — ~3 minutes
1. Go to https://vercel.com → **Sign Up** → **Continue with GitHub** (free Hobby plan).
2. **Add New… → Project** → import your `fam` repo.
3. Framework preset should auto-detect **Next.js**. Before deploying,
   open **Environment Variables** and add both:
   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | your Supabase Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | your Supabase anon public key |
4. Click **Deploy**. In ~1 minute you get a public link like
   `https://fam-yourname.vercel.app`.

### 4. Try it like family would
1. Open the Vercel link on your phone → **Start a Fam** → you get a
   6-character invite code.
2. Tap **Text invite** (or Copy invite) and send it to someone.
3. They open the link on any phone, tap **Join a Fam**, enter the code
   and their name. Done — chat, photos, calendar, check-ins all shared.

Every future `git push` auto-redeploys on Vercel.

## Run locally
```bash
cd fam-public
npm install
cp .env.example .env.local   # fill in your two Supabase values (optional)
npm run dev                  # http://localhost:3000
npm run build                # production build check
```

## Environment variables
| Name | Where it comes from |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API → anon public key |

These are safe to expose in the browser (that's what "anon public" means);
access is controlled by the Row Level Security policies in the schema.

## Honest MVP limits (fix before App Store / public launch)
- **No accounts/passwords yet** — the invite code is the gate, and the
  database policies currently allow anyone with the anon key to read/write.
  Fine for a family test; before launching publicly, add Supabase Auth
  (phone/email sign-in) and tighten the RLS policies in `schema.sql` so
  only members can see their own Fam.
- **Photos** are compressed in the browser and stored as data URLs in the
  `photos` table. Works for family volumes; at scale move them to a
  Supabase Storage bucket (`fam-photos`) and store the file URL instead.
- **No push notifications yet** — presence/last-seen updates by polling
  every 30 seconds while the app is open. Push comes with the native
  (App Store) wrap or web-push setup.
- Free tiers: Supabase free pauses a project after ~1 week of no activity
  (one click to restore); Vercel Hobby is free for personal projects.

## Project layout
```
app/page.js        the whole app UI (home, chat, photos, calendar, check-in)
app/globals.css    flat black + blue design
app/layout.js      page title/metadata
lib/supabase.js    Supabase client (null in preview mode)
supabase/schema.sql  database tables + policies — run once in Supabase
.env.example       the two env vars to fill in
```

Note: push only changed files — Vercel Hobby hit 100 deployments/day on 2026-12-31 from pushing all files each edit.
