create table jd_cruise_private.workshop_sessions (
  event_id uuid primary key references public.cruise_content(id) on delete cascade
);
create table jd_cruise_private.workshop_entitlements (
  membership_id uuid not null references public.cruise_memberships(id) on delete cascade,
  segment text not null check (segment in ('land','sea')),
  primary key (membership_id, segment)
);
create table jd_cruise_private.workshop_rsvps (
  event_id uuid not null references jd_cruise_private.workshop_sessions(event_id) on delete cascade,
  membership_id uuid not null references public.cruise_memberships(id) on delete cascade,
  primary key (event_id, membership_id)
);
create table jd_cruise_private.workshop_changes (
  id bigint generated always as identity primary key,
  event_id uuid not null,
  change smallint not null check (change in (-1, 1))
);
create table jd_cruise_private.workshop_report_checkpoint (
  singleton boolean primary key default true check(singleton),
  last_change bigint not null default 0
);
insert into jd_cruise_private.workshop_report_checkpoint default values;

alter table jd_cruise_private.workshop_sessions enable row level security;
alter table jd_cruise_private.workshop_entitlements enable row level security;
alter table jd_cruise_private.workshop_rsvps enable row level security;
alter table jd_cruise_private.workshop_changes enable row level security;
alter table jd_cruise_private.workshop_report_checkpoint enable row level security;
revoke all on jd_cruise_private.workshop_sessions, jd_cruise_private.workshop_entitlements, jd_cruise_private.workshop_rsvps,
  jd_cruise_private.workshop_changes, jd_cruise_private.workshop_report_checkpoint from public, anon, authenticated;

insert into jd_cruise_private.workshop_sessions
select id from public.cruise_content
where edition_id = 'bda4d5d0-3378-4864-aeee-202600000001'
  and id::text = any(array(select 'bda4d5d0-3378-4864-aeee-2026010000' || lpad(i::text,2,'0') from generate_series(3,10) i));
insert into jd_cruise_private.workshop_entitlements
select m.id,'land' from public.cruise_memberships m
where m.edition_id = 'bda4d5d0-3378-4864-aeee-202600000001' and m.status='confirmed' and m.segment in ('land','both')
and lower(btrim(m.display_name)) in ('asma chergui','brandie redd','charmion taylor','esther goudet','jebe petty',
  'kay hopper','kelyze bailey','marlene garcía-king','mary bell-mcghee','megan schulmeyer','stone faure','willi hecht');

create function public.cruise_my_workshops(edition uuid)
returns table(event_id uuid, registered boolean, open boolean)
language sql stable security definer set search_path='' as $$
  select c.id, r.event_id is not null, c.starts_at > now()
  from public.cruise_content c join jd_cruise_private.workshop_sessions s on s.event_id=c.id
  join public.cruise_editions e on e.id=c.edition_id
  join public.cruise_memberships m on m.edition_id=e.id
  join jd_cruise_private.workshop_entitlements t on t.membership_id=m.id and t.segment=c.segment
  left join jd_cruise_private.workshop_rsvps r on r.event_id=c.id and r.membership_id=m.id
  where e.id=edition and e.published and c.published and c.kind='schedule'
    and (m.segment='both' or m.segment=c.segment) and jd_cruise_private.owns_membership(m);
$$;

create function public.cruise_set_my_workshop(event uuid, attending boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare member uuid;
begin
  if attending is null then return false; end if;
  select m.id into member
  from public.cruise_content c join jd_cruise_private.workshop_sessions s on s.event_id=c.id
  join public.cruise_editions e on e.id=c.edition_id
  join public.cruise_memberships m on m.edition_id=e.id
  join jd_cruise_private.workshop_entitlements t on t.membership_id=m.id and t.segment=c.segment
  where c.id=event and e.published and c.published and c.kind='schedule' and c.starts_at > now()
    and (m.segment='both' or m.segment=c.segment) and jd_cruise_private.owns_membership(m);
  if not found then return false; end if;
  -- Serializes changes with the hourly report so its cursor cannot skip uncommitted entries.
  perform 1 from jd_cruise_private.workshop_report_checkpoint where singleton for update;
  if attending then
    insert into jd_cruise_private.workshop_rsvps values(event,member) on conflict do nothing;
  else
    delete from jd_cruise_private.workshop_rsvps where event_id=event and membership_id=member;
  end if;
  if found then insert into jd_cruise_private.workshop_changes(event_id,change) values(event,case when attending then 1 else -1 end); end if;
  return true;
end $$;

create function jd_cruise_private.workshop_hourly_report()
returns table (workshop text, rio_time timestamp, additions bigint, withdrawals bigint, total bigint)
language plpgsql security invoker set search_path='' as $$
declare previous bigint; current_max bigint;
begin
  select last_change into previous from jd_cruise_private.workshop_report_checkpoint where singleton for update;
  select max(x.id) into current_max from jd_cruise_private.workshop_changes x;
  if current_max is null or current_max<=previous then return; end if;
  return query
    select c.title, c.starts_at at time zone 'America/Sao_Paulo',
      count(*) filter (where x.change=1), count(*) filter (where x.change=-1),
      (select count(*) from jd_cruise_private.workshop_rsvps r
        join public.cruise_memberships m on m.id=r.membership_id and m.status='confirmed'
        join jd_cruise_private.workshop_entitlements t on t.membership_id=m.id and t.segment=c.segment
        where r.event_id=c.id)
    from jd_cruise_private.workshop_changes x join public.cruise_content c on c.id=x.event_id
    where x.id>previous and x.id<=current_max group by c.id order by c.starts_at;
  update jd_cruise_private.workshop_report_checkpoint set last_change=current_max where singleton;
end $$;
revoke all on function jd_cruise_private.workshop_hourly_report() from public,anon,authenticated;
revoke all on function public.cruise_my_workshops(uuid),public.cruise_set_my_workshop(uuid,boolean) from public,anon;
grant execute on function public.cruise_my_workshops(uuid),public.cruise_set_my_workshop(uuid,boolean) to authenticated;
