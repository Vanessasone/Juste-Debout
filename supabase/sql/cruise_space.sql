-- Dedicated Cruise area. No passport, cabin or billing details are stored here.
create schema if not exists jd_cruise_private;
revoke all on schema jd_cruise_private from public, anon;
grant usage on schema jd_cruise_private to authenticated;

create table if not exists jd_cruise_private.managers (
  user_id uuid primary key references auth.users(id) on delete cascade
);
revoke all on jd_cruise_private.managers from public, anon, authenticated;

create or replace function jd_cruise_private.is_manager()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from jd_cruise_private.managers where user_id = auth.uid()
  );
$$;
create or replace function jd_cruise_private.verified_email()
returns text language sql stable security definer set search_path = '' as $$
  select lower(email) from auth.users
  where id = auth.uid() and email_confirmed_at is not null;
$$;
revoke all on function jd_cruise_private.is_manager(), jd_cruise_private.verified_email() from public, anon;
grant execute on function jd_cruise_private.is_manager(), jd_cruise_private.verified_email() to authenticated;

create table public.cruise_editions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 160),
  ship text not null default '',
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  timezone text not null default 'America/Sao_Paulo',
  introduction text not null default '',
  introduction_en text not null default '',
  published boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.cruise_memberships (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.cruise_editions(id) on delete cascade,
  email text not null check (email = lower(trim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  display_name text not null default '' check (char_length(display_name) <= 160),
  user_id uuid references auth.users(id) on delete set null,
  status text not null default 'confirmed' check (status in ('confirmed','cancelled')),
  created_at timestamptz not null default now(),
  unique (edition_id, email)
);
create index cruise_memberships_user on public.cruise_memberships(user_id);
create index cruise_memberships_email on public.cruise_memberships(email);
create table public.cruise_content (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.cruise_editions(id) on delete cascade,
  kind text not null check (kind in ('journey','schedule','practical','announcement')),
  title text not null check (char_length(trim(title)) between 1 and 160),
  body text not null default '' check (char_length(body) <= 20000),
  title_en text not null default '' check (char_length(title_en) <= 160),
  body_en text not null default '' check (char_length(body_en) <= 20000),
  starts_at timestamptz,
  ends_at timestamptz check (ends_at is null or (starts_at is not null and ends_at >= starts_at)),
  location text not null default '' check (char_length(location) <= 300),
  pinned boolean not null default false,
  published boolean not null default false,
  updated_at timestamptz not null default now()
);
create index cruise_content_edition on public.cruise_content(edition_id, kind);

create or replace function jd_cruise_private.can_access(target_edition uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    jd_cruise_private.is_manager() or exists (
      select 1 from public.cruise_memberships m
      where m.edition_id = target_edition and m.status = 'confirmed'
        and (m.user_id = auth.uid() or m.email = jd_cruise_private.verified_email())
    )
  );
$$;
revoke all on function jd_cruise_private.can_access(uuid) from public, anon;
grant execute on function jd_cruise_private.can_access(uuid) to authenticated;

alter table public.cruise_editions enable row level security;
alter table public.cruise_memberships enable row level security;
alter table public.cruise_content enable row level security;
revoke all on public.cruise_editions, public.cruise_memberships, public.cruise_content from anon, authenticated;
grant select, insert, update, delete on public.cruise_editions, public.cruise_memberships, public.cruise_content to authenticated;
create policy cruise_editions_read on public.cruise_editions for select to authenticated
  using (jd_cruise_private.is_manager() or (published and jd_cruise_private.can_access(id)));
create policy cruise_editions_manage on public.cruise_editions for all to authenticated
  using (jd_cruise_private.is_manager()) with check (jd_cruise_private.is_manager());
create policy cruise_memberships_read on public.cruise_memberships for select to authenticated
  using (jd_cruise_private.is_manager() or user_id = (select auth.uid()) or email = (select jd_cruise_private.verified_email()));
create policy cruise_memberships_manage on public.cruise_memberships for all to authenticated
  using (jd_cruise_private.is_manager()) with check (jd_cruise_private.is_manager());
create policy cruise_content_read on public.cruise_content for select to authenticated
  using (jd_cruise_private.is_manager() or (published and jd_cruise_private.can_access(edition_id)
    and exists (select 1 from public.cruise_editions e where e.id = edition_id and e.published)));
create policy cruise_content_manage on public.cruise_content for all to authenticated
  using (jd_cruise_private.is_manager()) with check (jd_cruise_private.is_manager());

-- A safe, read-only public RPC exposes only the caller's management permission.
create function public.cruise_is_manager() returns boolean
language sql stable security invoker set search_path = '' as $$
  select jd_cruise_private.is_manager();
$$;
revoke all on function public.cruise_is_manager() from public, anon;
grant execute on function public.cruise_is_manager() to authenticated;

-- Vanessa's existing official JD account; no editable profile/JWT metadata roles.
insert into jd_cruise_private.managers(user_id)
select id from auth.users where id = 'ff295506-ddb5-4147-b6d0-6723f73de670'
  and lower(email) = 'vanessa@juste-debout.com'
on conflict do nothing;
insert into public.cruise_editions(id,title,ship,starts_on,ends_on,introduction,introduction_en,published)
values ('bda4d5d0-3378-4864-aeee-202600000001', 'Juste Debout Cruise 2026', 'MSC Virtuosa',
  '2026-12-05', '2026-12-12',
  'Bienvenue dans votre espace Cruise. Retrouvez ici les informations officielles de votre voyage, au fil de leur publication par l’équipe Juste Debout.',
  'Welcome to your Cruise space. Find official travel information here as the Juste Debout team publishes it.', true);
