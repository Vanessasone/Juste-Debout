alter table public.cruise_media_submissions
  alter column consent_version drop not null,
  add column gallery_shared_at timestamptz,
  add constraint cruise_gallery_images_only check (gallery_shared_at is null or mime_type like 'image/%');

create index cruise_gallery_photos_idx on public.cruise_media_submissions (edition_id, gallery_shared_at desc, id)
where gallery_shared_at is not null and ready_at is not null and withdrawn_at is null;

alter policy cruise_media_read on public.cruise_media_submissions using (
  owner_id=(select auth.uid()) or
  (consent_version is not null and ready_at is not null and withdrawn_at is null and (select public.cruise_is_manager()))
);

create function jd_cruise_private.can_view_gallery(edition uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select jd_cruise_private.media_has_access(edition,'land') or jd_cruise_private.media_has_access(edition,'sea');
$$;

create function jd_cruise_private.can_view_gallery_photo(object_name text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select from public.cruise_media_submissions m
    where m.id = case when object_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then object_name::uuid end
      and m.gallery_shared_at is not null and m.ready_at is not null and m.withdrawn_at is null
      and jd_cruise_private.can_view_gallery(m.edition_id)
  );
$$;
revoke all on function jd_cruise_private.can_view_gallery(uuid), jd_cruise_private.can_view_gallery_photo(text) from public, anon, authenticated;
grant execute on function jd_cruise_private.can_view_gallery_photo(text) to authenticated;

alter policy cruise_media_read_file on storage.objects using (
  bucket_id='cruise-submissions' and (
    jd_cruise_private.can_view_gallery_photo(name) or exists (
      select from public.cruise_media_submissions m where name=m.id::text
        and (m.owner_id=(select auth.uid()) or
          (m.consent_version is not null and m.ready_at is not null and m.withdrawn_at is null and (select public.cruise_is_manager())))
    )
  )
);

create function public.cruise_media_begin_v2(edition uuid, section text, theme text, filename text, mime text, consent boolean, gallery boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if not jd_cruise_private.media_has_access(edition, section) or
      (consent is distinct from true and gallery is distinct from true) or
      (gallery is true and mime not like 'image/%') then
    raise exception 'Cruise access or permission required' using errcode='42501';
  end if;
  if consent is true then
    result:=public.cruise_media_begin(edition,section,theme,filename,mime,true);
    if gallery is true then
      update public.cruise_media_submissions set gallery_shared_at=now() where id=result;
    end if;
    return result;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
  if (select count(*) from public.cruise_media_submissions where owner_id=auth.uid() and created_at > now() - interval '1 hour') >= 24 then
    raise exception 'Cruise media upload limit reached' using errcode='P0001';
  end if;
  insert into public.cruise_media_submissions (edition_id,segment,category,file_name,mime_type,gallery_shared_at)
    values (edition,section,theme,filename,mime,now()) returning id into result;
  return result;
end; $$;

create function public.cruise_media_set_gallery(submission uuid, share boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update public.cruise_media_submissions m
    set gallery_shared_at=case when share then coalesce(m.gallery_shared_at,now()) end
    where m.id=submission and m.owner_id=auth.uid() and share is not null and m.mime_type like 'image/%'
      and m.ready_at is not null and m.withdrawn_at is null
      and (not share or jd_cruise_private.media_has_access(m.edition_id,m.segment));
  return found;
end; $$;

create function public.cruise_gallery_photos(edition uuid, theme text default null, section text default null,
    before_at timestamptz default null, before_id uuid default null)
returns table(id uuid, segment text, category text, shared_at timestamptz)
language sql stable security definer set search_path='' as $$
  select m.id,m.segment,m.category,m.gallery_shared_at from public.cruise_media_submissions m
  where jd_cruise_private.can_view_gallery(edition) and m.edition_id=edition
    and m.gallery_shared_at is not null and m.ready_at is not null and m.withdrawn_at is null
    and (theme is null or m.category=theme) and (section is null or m.segment=section)
    and (before_at is null or (m.gallery_shared_at,m.id)<(before_at,before_id))
  order by m.gallery_shared_at desc,m.id desc limit 9;
$$;

revoke all on function public.cruise_media_begin_v2(uuid,text,text,text,text,boolean,boolean),
  public.cruise_media_set_gallery(uuid,boolean), public.cruise_gallery_photos(uuid,text,text,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.cruise_media_begin_v2(uuid,text,text,text,text,boolean,boolean),
  public.cruise_media_set_gallery(uuid,boolean), public.cruise_gallery_photos(uuid,text,text,timestamptz,uuid) to authenticated;
