create table public.cruise_media_submissions (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.cruise_editions(id),
  owner_id uuid not null default auth.uid(),
  segment text not null check (segment in ('land','sea')),
  category text not null check (category in ('food','visit','lifestyle','portrait','dance','behind_scenes','other')),
  file_name text not null check (char_length(file_name) between 1 and 150),
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime','video/webm')),
  consent_version smallint not null check (consent_version = 1),
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  withdrawn_at timestamptz
);
alter table public.cruise_media_submissions enable row level security;
revoke all on public.cruise_media_submissions from public, anon, authenticated;
grant select on public.cruise_media_submissions to authenticated;
create index cruise_media_owner_idx on public.cruise_media_submissions (owner_id, edition_id, created_at desc);
create index cruise_media_team_idx on public.cruise_media_submissions (edition_id, created_at desc, id) where ready_at is not null and withdrawn_at is null;

create policy cruise_media_read on public.cruise_media_submissions for select to authenticated using (
  owner_id = (select auth.uid()) or
  (ready_at is not null and withdrawn_at is null and (select public.cruise_is_manager()))
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values (
  'cruise-submissions','cruise-submissions',false,52428800,
  array['image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime','video/webm']
);

create function jd_cruise_private.media_has_access(edition uuid, section text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select from public.cruise_memberships m join public.cruise_editions e on e.id=m.edition_id
    where e.id=edition and e.published and section in ('land','sea')
      and m.segment in (section,'both') and jd_cruise_private.owns_membership(m)
  );
$$;
revoke all on function jd_cruise_private.media_has_access(uuid,text) from public, anon, authenticated;
grant execute on function jd_cruise_private.media_has_access(uuid,text) to authenticated;

create policy cruise_media_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'cruise-submissions' and exists (
    select from public.cruise_media_submissions m where name=m.id::text and m.owner_id=(select auth.uid())
      and m.ready_at is null and m.withdrawn_at is null
      and m.created_at > now() - interval '1 hour'
      and jd_cruise_private.media_has_access(m.edition_id,m.segment)
  )
);
create policy cruise_media_read_file on storage.objects for select to authenticated using (
  bucket_id = 'cruise-submissions' and exists (
    select from public.cruise_media_submissions m where name=m.id::text
      and (m.owner_id=(select auth.uid()) or
        (m.ready_at is not null and m.withdrawn_at is null and (select public.cruise_is_manager())))
  )
);
create policy cruise_media_delete_file on storage.objects for delete to authenticated using (
  bucket_id = 'cruise-submissions' and exists (
    select from public.cruise_media_submissions m where name=m.id::text
      and m.owner_id=(select auth.uid()) and m.withdrawn_at is not null
  )
);

create function public.cruise_media_begin(edition uuid, section text, theme text, filename text, mime text, consent boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result uuid;
begin
  if consent is distinct from true or not jd_cruise_private.media_has_access(edition, section) then
    raise exception 'Cruise access or consent required' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  if (select count(*) from public.cruise_media_submissions
      where owner_id=auth.uid() and created_at > now() - interval '1 hour') >= 24 then
    raise exception 'Cruise media upload limit reached' using errcode='P0001';
  end if;
  insert into public.cruise_media_submissions (edition_id,segment,category,file_name,mime_type,consent_version)
    values (edition,section,theme,filename,mime,1) returning id into result;
  return result;
end; $$;

create function public.cruise_media_finish(submission uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.cruise_media_submissions m set ready_at=coalesce(m.ready_at,now())
    where m.id=submission and m.owner_id=auth.uid() and m.withdrawn_at is null
      and jd_cruise_private.media_has_access(m.edition_id,m.segment)
      and exists (select from storage.objects o where o.bucket_id='cruise-submissions' and o.name=m.id::text
          and o.metadata->>'mimetype'=m.mime_type and coalesce((o.metadata->>'size')::bigint,0)>0);
  return found;
end; $$;

create function public.cruise_media_withdraw(submission uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.cruise_media_submissions set withdrawn_at=coalesce(withdrawn_at,now())
    where id=submission and owner_id=auth.uid();
  return found;
end; $$;

revoke all on function public.cruise_media_begin(uuid,text,text,text,text,boolean), public.cruise_media_finish(uuid), public.cruise_media_withdraw(uuid) from public, anon, authenticated;
grant execute on function public.cruise_media_begin(uuid,text,text,text,text,boolean), public.cruise_media_finish(uuid), public.cruise_media_withdraw(uuid) to authenticated;
