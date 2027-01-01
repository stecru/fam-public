-- Fam — Supabase schema. Paste this whole file into
-- Supabase dashboard -> SQL Editor -> New query -> Run.

create extension if not exists pgcrypto;

create table if not exists public.fams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  fam_id uuid not null references public.fams(id) on delete cascade,
  name text not null,
  avatar_url text,
  birthday date,
  fav_colour text,
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  fam_id uuid not null references public.fams(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.message_reads (
  id uuid primary key default gen_random_uuid(),
  fam_id uuid not null references public.fams(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  read_at timestamptz not null default now(),
  unique (message_id, member_id)
);

create table if not exists public.albums (
  id uuid primary key default gen_random_uuid(),
  fam_id uuid not null references public.fams(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

-- MVP: photo url holds a compressed data URL. For scale, move uploads to a
-- Supabase Storage bucket named "fam-photos" and store the public URL here.
create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  fam_id uuid not null references public.fams(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  url text not null,
  one_time boolean not null default false,
  album_id uuid references public.albums(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.photo_views (
  id uuid primary key default gen_random_uuid(),
  fam_id uuid not null references public.fams(id) on delete cascade,
  photo_id uuid not null references public.photos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  unique (photo_id, member_id)
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  fam_id uuid not null references public.fams(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  location text,
  created_at timestamptz not null default now()
);

create table if not exists public.rsvps (
  id uuid primary key default gen_random_uuid(),
  fam_id uuid not null references public.fams(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  status text not null check (status in ('going','maybe','cant')),
  unique (event_id, member_id)
);

create table if not exists public.checkins (
  id uuid primary key default gen_random_uuid(),
  fam_id uuid not null references public.fams(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  week text not null,
  rating int not null check (rating between 1 and 10),
  struggle text,
  win text,
  created_at timestamptz not null default now(),
  unique (fam_id, member_id, week)
);

create index if not exists members_fam_idx on public.members(fam_id);
create index if not exists messages_fam_idx on public.messages(fam_id, created_at);
create index if not exists photos_fam_idx on public.photos(fam_id, created_at desc);
create index if not exists events_fam_idx on public.events(fam_id, starts_at);
create index if not exists checkins_fam_week_idx on public.checkins(fam_id, week);

-- Row Level Security: MVP policies.
-- Anyone holding the anon key (i.e. anyone who opens the site) can read/write.
-- The invite code is the gate in the UI. This is fine for a family test, but
-- before a public/App Store launch, add Supabase Auth and tighten these
-- policies so only members of a Fam can access that Fam's rows.
alter table public.fams enable row level security;
alter table public.members enable row level security;
alter table public.messages enable row level security;
alter table public.message_reads enable row level security;
alter table public.photos enable row level security;
alter table public.photo_views enable row level security;
alter table public.events enable row level security;
alter table public.rsvps enable row level security;
alter table public.checkins enable row level security;

do $$
declare t text;
begin
  foreach t in array array['fams','members','messages','message_reads','photos','photo_views','events','rsvps','checkins']
  loop
    execute format('drop policy if exists "fam mvp all" on public.%I', t);
    execute format('create policy "fam mvp all" on public.%I for all using (true) with check (true)', t);
  end loop;
end $$;

alter table public.albums enable row level security;
drop policy if exists "fam mvp all" on public.albums;
create policy "fam mvp all" on public.albums for all using (true) with check (true);
grant select, insert, update, delete on public.albums to anon, authenticated;
alter table public.photos add column if not exists album_id uuid references public.albums(id) on delete set null;

alter table public.members add column if not exists avatar_url text;
alter table public.members add column if not exists birthday date;
alter table public.members add column if not exists fav_colour text;
