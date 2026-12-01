create table jd_cruise_private.shuttle_slots (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.cruise_editions(id) on delete cascade,
  service_date date not null,
  direction text not null check (direction in ('outbound','return')),
  departure timestamptz not null,
  origin text not null,
  destination text not null,
  capacity smallint not null check (capacity > 0),
  unique (edition_id, service_date, direction, departure),
  unique (id, edition_id, service_date, direction)
);
create table jd_cruise_private.shuttle_bookings (
  membership_id uuid not null references public.cruise_memberships(id) on delete cascade,
  edition_id uuid not null,
  service_date date not null,
  direction text not null,
  slot_id uuid not null,
  primary key (membership_id, edition_id, service_date, direction),
  foreign key (slot_id, edition_id, service_date, direction)
    references jd_cruise_private.shuttle_slots(id, edition_id, service_date, direction) on delete cascade
);
create index shuttle_bookings_by_slot on jd_cruise_private.shuttle_bookings(slot_id);
alter table jd_cruise_private.shuttle_slots enable row level security;
alter table jd_cruise_private.shuttle_bookings enable row level security;
revoke all on jd_cruise_private.shuttle_slots, jd_cruise_private.shuttle_bookings from public, anon, authenticated;

create function public.cruise_shuttle_slots(p_edition uuid)
returns table(id uuid, service_date date, direction text, departure timestamptz, origin text, destination text, capacity smallint, booked integer, mine boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, s.service_date, s.direction, s.departure, s.origin, s.destination, s.capacity,
    (select count(*)::int from jd_cruise_private.shuttle_bookings b join public.cruise_memberships m on m.id=b.membership_id
      where b.slot_id = s.id and m.status='confirmed' and m.segment in ('land','both')),
    exists (select 1 from jd_cruise_private.shuttle_bookings b join public.cruise_memberships m on m.id = b.membership_id
      where b.slot_id = s.id and jd_cruise_private.owns_membership(m))
  from jd_cruise_private.shuttle_slots s join public.cruise_editions e on e.id = s.edition_id
  where s.edition_id = p_edition and e.published
    and (jd_cruise_private.is_manager() or jd_cruise_private.can_read_segment(p_edition,'land'))
  order by s.departure;
$$;

create function public.cruise_set_shuttle(p_slot uuid, p_book boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare
  s jd_cruise_private.shuttle_slots%rowtype;
  member uuid;
  current_slot uuid;
begin
  select * into s from jd_cruise_private.shuttle_slots where id = p_slot;
  if not found or p_book is null then return 'unavailable'; end if;
  select m.id into member from public.cruise_memberships m join public.cruise_editions e on e.id=m.edition_id
    where m.edition_id=s.edition_id and e.published and m.segment in ('land','both') and jd_cruise_private.owns_membership(m);
  if not found then return 'unavailable'; end if;

  -- Serialize concurrent reservations and seat changes in a common lock order.
  perform 1 from jd_cruise_private.shuttle_slots x where x.edition_id=s.edition_id
    and x.service_date=s.service_date and x.direction=s.direction order by x.id for update;
  select * into s from jd_cruise_private.shuttle_slots where id = p_slot;
  if not found or s.departure <= clock_timestamp() then return 'closed'; end if;
  select b.slot_id into current_slot from jd_cruise_private.shuttle_bookings b
    where b.membership_id=member and b.edition_id=s.edition_id and b.service_date=s.service_date and b.direction=s.direction;
  if not p_book then
    delete from jd_cruise_private.shuttle_bookings b where b.membership_id=member and b.slot_id=s.id;
    return 'cancelled';
  end if;
  if current_slot = s.id then return 'booked'; end if;
  if exists(select 1 from jd_cruise_private.shuttle_slots old where old.id=current_slot and old.departure <= clock_timestamp()) then
    return 'closed';
  end if;
  if (select count(*) from jd_cruise_private.shuttle_bookings b join public.cruise_memberships m on m.id=b.membership_id
      where b.slot_id=s.id and m.status='confirmed' and m.segment in ('land','both')) >= s.capacity then return 'full'; end if;
  insert into jd_cruise_private.shuttle_bookings values (member,s.edition_id,s.service_date,s.direction,s.id)
    on conflict (membership_id,edition_id,service_date,direction) do update set slot_id=excluded.slot_id;
  return 'booked';
end;
$$;

create function public.cruise_shuttle_manifest(p_edition uuid)
returns table(slot_id uuid, passenger text) language sql stable security definer set search_path = '' as $$
  select b.slot_id, coalesce(nullif(trim(m.display_name),''),m.email)
  from jd_cruise_private.shuttle_bookings b join public.cruise_memberships m on m.id=b.membership_id
  where b.edition_id=p_edition and m.status='confirmed' and m.segment in ('land','both') and jd_cruise_private.is_manager()
  order by 2;
$$;
revoke all on function public.cruise_shuttle_slots(uuid), public.cruise_set_shuttle(uuid,boolean), public.cruise_shuttle_manifest(uuid) from public, anon;
grant execute on function public.cruise_shuttle_slots(uuid), public.cruise_set_shuttle(uuid,boolean), public.cruise_shuttle_manifest(uuid) to authenticated;
