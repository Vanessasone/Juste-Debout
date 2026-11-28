-- Private, edition-scoped traveler details. No Passport data in offline snapshots.
create table jd_cruise_private.traveler_profiles (
  membership_id uuid primary key references public.cruise_memberships(id) on delete cascade,
  owner_email text not null,
  first_name text not null,
  last_name text not null,
  birth_date date,
  passport_number text,
  passport_expiry date,
  nationality text,
  phone text,
  address text,
  review_version uuid not null default gen_random_uuid(),
  confirmed_at timestamptz,
  correction_requested_at timestamptz
);
alter table jd_cruise_private.traveler_profiles enable row level security;
revoke all on jd_cruise_private.traveler_profiles from public, anon, authenticated;

create function jd_cruise_private.reset_traveler_review()
returns trigger language plpgsql set search_path = '' as $$
begin
  if row(new.owner_email,new.first_name,new.last_name,new.birth_date,new.passport_number,new.passport_expiry,new.nationality,new.phone,new.address)
     is distinct from row(old.owner_email,old.first_name,old.last_name,old.birth_date,old.passport_number,old.passport_expiry,old.nationality,old.phone,old.address) then
    new.review_version := gen_random_uuid();
    new.confirmed_at := null;
    new.correction_requested_at := null;
  end if;
  return new;
end;
$$;
create trigger cruise_reset_traveler_review before update on jd_cruise_private.traveler_profiles
for each row execute function jd_cruise_private.reset_traveler_review();

create function public.cruise_my_traveler_profile(edition uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(p) - 'membership_id' - 'owner_email'
  from jd_cruise_private.traveler_profiles p
  join public.cruise_memberships m on m.id = p.membership_id
  join public.cruise_editions e on e.id = m.edition_id
  where e.id = edition and e.published and m.status = 'confirmed'
    and m.email = p.owner_email and m.email = jd_cruise_private.verified_email()
    and (m.user_id is null or m.user_id = auth.uid());
$$;
create function public.cruise_review_traveler_profile(edition uuid, version uuid, accept boolean)
returns boolean language sql volatile security definer set search_path = '' as $$
  with changed as (
    update jd_cruise_private.traveler_profiles p
    set confirmed_at = case when accept then coalesce(p.confirmed_at, now()) end,
        correction_requested_at = case when not accept then coalesce(p.correction_requested_at, now()) end
    from public.cruise_memberships m join public.cruise_editions e on e.id = m.edition_id
    where m.id = p.membership_id and e.id = edition and e.published and m.status = 'confirmed'
      and p.review_version = version and accept is not null
      and m.email = p.owner_email and m.email = jd_cruise_private.verified_email()
      and (m.user_id is null or m.user_id = auth.uid())
      and (not accept or (nullif(btrim(p.first_name),'') is not null and nullif(btrim(p.last_name),'') is not null
        and p.birth_date is not null and (m.segment = 'land' or nullif(btrim(p.passport_number),'') is not null)))
    returning 1
  ) select exists(select 1 from changed);
$$;
revoke all on function public.cruise_my_traveler_profile(uuid), public.cruise_review_traveler_profile(uuid,uuid,boolean) from public, anon;
grant execute on function public.cruise_my_traveler_profile(uuid), public.cruise_review_traveler_profile(uuid,uuid,boolean) to authenticated;

-- Cruise managers see review status only; they cannot read passports through this RPC.
create function public.cruise_traveler_review_status()
returns table(membership_id uuid, review_status text)
language sql stable security definer set search_path = '' as $$
  select p.membership_id, case when p.correction_requested_at is not null then 'correction'
    when p.confirmed_at is not null then 'confirmed' else 'pending' end
  from jd_cruise_private.traveler_profiles p
  join public.cruise_memberships m on m.id = p.membership_id and m.email = p.owner_email
  where jd_cruise_private.is_manager();
$$;
revoke all on function public.cruise_traveler_review_status() from public, anon;
grant execute on function public.cruise_traveler_review_status() to authenticated;
