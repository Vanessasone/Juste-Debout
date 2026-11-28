create table jd_cruise_private.companion_slots (
  id uuid primary key default gen_random_uuid(),
  host_membership_id uuid not null references public.cruise_memberships(id) on delete cascade,
  recipient_email text not null check (recipient_email = lower(btrim(recipient_email))),
  invited_at timestamptz,
  companion_membership_id uuid references public.cruise_memberships(id) on delete set null,
  unique(host_membership_id, recipient_email)
);
alter table jd_cruise_private.companion_slots enable row level security;
revoke all on jd_cruise_private.companion_slots from public, anon, authenticated;

create function jd_cruise_private.owns_membership(m public.cruise_memberships)
returns boolean language sql stable security definer set search_path='' as $$
  select m.status='confirmed' and m.email=jd_cruise_private.verified_email() and (m.user_id is null or m.user_id=auth.uid());
$$;
revoke all on function jd_cruise_private.owns_membership(public.cruise_memberships) from public, anon, authenticated;

create function public.cruise_save_my_traveler_profile(edition uuid, details jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare m public.cruise_memberships; dob date; expiry date;
begin
  select cm.* into m from public.cruise_memberships cm join public.cruise_editions e on e.id=cm.edition_id
  where e.id=edition and e.published and jd_cruise_private.owns_membership(cm);
  if not found or details is null or octet_length(details::text)>8192 then return false; end if;
  dob := nullif(btrim(details->>'birth_date'),'')::date;
  expiry := nullif(btrim(details->>'passport_expiry'),'')::date;
  if dob is null or dob>current_date or dob<'1900-01-01' or nullif(btrim(details->>'first_name'),'') is null
    or nullif(btrim(details->>'last_name'),'') is null or nullif(btrim(details->>'passport_number'),'') is null then return false; end if;
  insert into jd_cruise_private.traveler_profiles as p
    (membership_id,owner_email,first_name,last_name,birth_date,passport_number,passport_expiry,nationality,phone,address)
  values (m.id,m.email,btrim(details->>'first_name'),btrim(details->>'last_name'),dob,btrim(details->>'passport_number'),expiry,
    nullif(btrim(details->>'nationality'),''),nullif(btrim(details->>'phone'),''),nullif(btrim(details->>'address'),''))
  on conflict (membership_id) do update set first_name=excluded.first_name,last_name=excluded.last_name,birth_date=excluded.birth_date,
    passport_number=excluded.passport_number,passport_expiry=excluded.passport_expiry,nationality=excluded.nationality,phone=excluded.phone,address=excluded.address
  where p.owner_email=m.email;
  return found;
exception when invalid_datetime_format or datetime_field_overflow then return false;
end
$$;

create function public.cruise_my_companion_slots(edition uuid)
returns table(id uuid, email text, status text) language sql stable security definer set search_path='' as $$
  select s.id,s.recipient_email,case when p.confirmed_at is not null and p.correction_requested_at is null and p.owner_email=s.recipient_email and nullif(btrim(p.passport_number),'') is not null then 'confirmed'
    when s.invited_at is not null then 'pending' else 'required' end
  from jd_cruise_private.companion_slots s join public.cruise_memberships m on m.id=s.host_membership_id
  join public.cruise_editions e on e.id=m.edition_id
  left join public.cruise_memberships cm on cm.id=s.companion_membership_id and cm.status='confirmed' and cm.email=s.recipient_email
  left join jd_cruise_private.traveler_profiles p on p.membership_id=cm.id
  where e.id=edition and e.published and jd_cruise_private.owns_membership(m);
$$;

create function public.cruise_prepare_companion_invite(slot uuid)
returns boolean language sql security definer set search_path='' as $$
  with invited as (
    update jd_cruise_private.companion_slots s set invited_at=coalesce(invited_at,now())
    from public.cruise_memberships m join public.cruise_editions e on e.id=m.edition_id
    where s.id=slot and m.id=s.host_membership_id and e.published and s.recipient_email<>m.email and jd_cruise_private.owns_membership(m)
    returning 1
  ) select exists(select from invited);
$$;

create function public.cruise_claim_my_companion_access()
returns void language plpgsql security definer set search_path='' as $$
declare s record; linked uuid; own_email text := jd_cruise_private.verified_email();
begin
  if own_email is null then return; end if;
  for s in select cs.id,host.edition_id,host.segment from jd_cruise_private.companion_slots cs
    join public.cruise_memberships host on host.id=cs.host_membership_id
    join public.cruise_editions e on e.id=host.edition_id
    where cs.recipient_email=own_email and host.email<>own_email and cs.invited_at is not null and cs.companion_membership_id is null
      and host.status='confirmed' and host.segment in ('land','sea','both') and e.published for update of cs
  loop
    insert into public.cruise_memberships(edition_id,email,user_id,segment,participant_role)
      values(s.edition_id,own_email,auth.uid(),s.segment,'companion')
      on conflict (edition_id,email) do nothing;
    select m.id into linked from public.cruise_memberships m
      where m.edition_id=s.edition_id and m.email=own_email and jd_cruise_private.owns_membership(m);
    if linked is not null then update jd_cruise_private.companion_slots set companion_membership_id=linked where id=s.id; end if;
  end loop;
end
$$;

-- The dossier status never exposes document numbers.
create function public.cruise_my_dossier_complete(edition uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select from public.cruise_memberships m join public.cruise_editions e on e.id=m.edition_id
    join jd_cruise_private.traveler_profiles p on p.membership_id=m.id and p.owner_email=m.email
    where e.id=edition and e.published and jd_cruise_private.owns_membership(m)
      and p.confirmed_at is not null and p.correction_requested_at is null and nullif(btrim(p.passport_number),'') is not null
      and not exists (select from public.cruise_my_companion_slots(edition) s where s.status<>'confirmed')
  );
$$;

revoke all on function public.cruise_save_my_traveler_profile(uuid,jsonb),public.cruise_my_companion_slots(uuid),public.cruise_prepare_companion_invite(uuid),public.cruise_claim_my_companion_access(),public.cruise_my_dossier_complete(uuid) from public, anon;
grant execute on function public.cruise_save_my_traveler_profile(uuid,jsonb),public.cruise_my_companion_slots(uuid),public.cruise_prepare_companion_invite(uuid),public.cruise_claim_my_companion_access(),public.cruise_my_dossier_complete(uuid) to authenticated;

-- A voyage dossier always requires a passport number, regardless of segment.
create or replace function public.cruise_review_traveler_profile(edition uuid, version uuid, accept boolean)
returns boolean language sql volatile security definer set search_path = '' as $$
  with changed as (
    update jd_cruise_private.traveler_profiles p
    set confirmed_at = case when accept then coalesce(p.confirmed_at, now()) end,
        correction_requested_at = case when not accept then coalesce(p.correction_requested_at, now()) end
    from public.cruise_memberships m join public.cruise_editions e on e.id = m.edition_id
    where m.id=p.membership_id and e.id=edition and e.published
      and p.review_version=version and accept is not null and m.email=p.owner_email and jd_cruise_private.owns_membership(m)
      and (not accept or (nullif(btrim(p.first_name),'') is not null and nullif(btrim(p.last_name),'') is not null
        and p.birth_date is not null and nullif(btrim(p.passport_number),'') is not null))
    returning 1
  ) select exists(select from changed);
$$;

create function public.cruise_register_companion(host_id uuid, email_address text)
returns boolean language plpgsql security definer set search_path='' as $$
declare target text:=lower(btrim(email_address));
begin
  if not jd_cruise_private.is_manager() or target is null or length(target)>254 or target !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then return false; end if;
  insert into jd_cruise_private.companion_slots(host_membership_id,recipient_email)
  select m.id,target from public.cruise_memberships m join public.cruise_editions e on e.id=m.edition_id
  where m.id=host_id and m.status='confirmed' and e.published and m.email<>target and m.segment is not null
  on conflict (host_membership_id,recipient_email) do nothing;
  return found;
end
$$;
revoke all on function public.cruise_register_companion(uuid,text) from public, anon;
grant execute on function public.cruise_register_companion(uuid,text) to authenticated;
