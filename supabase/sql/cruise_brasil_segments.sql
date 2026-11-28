alter table public.cruise_memberships add column segment text check (segment in ('land','sea','both'));
alter table public.cruise_memberships add column participant_role text not null default 'traveler' check (participant_role in ('traveler','guest','artist','staff','companion'));
alter table public.cruise_content add column segment text not null default 'both' check (segment in ('land','sea','both'));
create function jd_cruise_private.can_read_segment(target uuid, required text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.cruise_memberships m
    where m.edition_id=target and m.status='confirmed' and
      (m.user_id=auth.uid() or m.email=jd_cruise_private.verified_email())
      and m.segment is not null and (required='both' or m.segment in ('both',required))
  );
$$;
revoke all on function jd_cruise_private.can_read_segment(uuid,text) from public, anon;
grant execute on function jd_cruise_private.can_read_segment(uuid,text) to authenticated;
alter policy cruise_editions_read on public.cruise_editions
  using (jd_cruise_private.is_manager() or (published and jd_cruise_private.can_read_segment(id,'both')));
alter policy cruise_content_read on public.cruise_content
  using (jd_cruise_private.is_manager() or (published and jd_cruise_private.can_read_segment(edition_id,segment)
    and exists (select 1 from public.cruise_editions e where e.id=edition_id and e.published)));
create function public.cruise_my_segments() returns table(edition_id uuid, segment text)
language sql stable security invoker set search_path = '' as $$
  select m.edition_id,m.segment from public.cruise_memberships m
  where m.status='confirmed' and m.segment is not null
  and (m.user_id=auth.uid() or m.email=jd_cruise_private.verified_email());
$$;
revoke all on function public.cruise_my_segments() from public, anon;
grant execute on function public.cruise_my_segments() to authenticated;
update public.cruise_editions set title='Juste Debout Cruise III · Brasil 2026', starts_on='2026-11-30',
introduction='Deux volets, une aventure : Rio de Janeiro à terre, puis le MSC Virtuosa au départ de Santos.',
introduction_en='Two chapters, one adventure: Rio de Janeiro on land, then MSC Virtuosa from Santos.'
where id='bda4d5d0-3378-4864-aeee-202600000001';
insert into public.cruise_content(edition_id,kind,segment,title,title_en,body,body_en,location,published)
values
('bda4d5d0-3378-4864-aeee-202600000001','journey','land','Terre · Rio de Janeiro','Land · Rio de Janeiro','Du 30 novembre au 5 décembre. Les workshops et l’événement Juste Debout Brasil se déroulent à l’Arena Dicró. Les consignes propres à votre formule seront ajoutées ici.','30 November to 5 December. Workshops and Juste Debout Brasil take place at Arena Dicró. Instructions specific to your package will be posted here.','Rio de Janeiro',true),
('bda4d5d0-3378-4864-aeee-202600000001','journey','sea','Mer · MSC Virtuosa','Sea · MSC Virtuosa','Du 5 au 12 décembre, au départ de Santos. Les consignes d’embarquement et le programme à bord seront publiés ici une fois finalisés.','5 to 12 December, departing from Santos. Boarding information and the on-board programme will be posted here once finalised.','Santos',true);
