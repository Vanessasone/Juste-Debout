-- No fixed vehicle count: collect all riders and organize vehicles of four.
alter table jd_cruise_private.shuttle_slots alter column capacity drop not null;

create table jd_cruise_private.shuttle_changes (
  id bigint generated always as identity primary key,
  slot_id uuid not null references jd_cruise_private.shuttle_slots(id) on delete cascade,
  delta smallint not null check (delta in (-1,1))
);
create table jd_cruise_private.shuttle_report_checkpoint (
  singleton boolean primary key default true check (singleton),
  last_id bigint not null default 0
);
insert into jd_cruise_private.shuttle_report_checkpoint default values;
alter table jd_cruise_private.shuttle_changes enable row level security;
alter table jd_cruise_private.shuttle_report_checkpoint enable row level security;
revoke all on jd_cruise_private.shuttle_changes, jd_cruise_private.shuttle_report_checkpoint from public, anon, authenticated;

create function jd_cruise_private.log_shuttle_change()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and old.slot_id = new.slot_id then return null; end if;
  -- Match the report lock so an event cannot commit behind the checkpoint.
  perform pg_advisory_xact_lock(61130, 42);
  if tg_op in ('UPDATE','DELETE') then
    insert into jd_cruise_private.shuttle_changes(slot_id,delta)
    select old.slot_id,-1 where exists(select 1 from jd_cruise_private.shuttle_slots s where s.id=old.slot_id);
  end if;
  if tg_op in ('UPDATE','INSERT') then
    insert into jd_cruise_private.shuttle_changes(slot_id,delta) values (new.slot_id,1);
  end if;
  return null;
end;
$$;
revoke all on function jd_cruise_private.log_shuttle_change() from public, anon, authenticated;
create trigger shuttle_changes_log after insert or update or delete on jd_cruise_private.shuttle_bookings
for each row execute function jd_cruise_private.log_shuttle_change();

create function jd_cruise_private.shuttle_hourly_report()
returns table(service_date date, direction text, rio_time text, additions bigint, removals bigint, total bigint, vehicles bigint)
language plpgsql security definer set search_path='' as $$
declare previous_id bigint; newest_id bigint;
begin
  perform pg_advisory_xact_lock(61130,42);
  select c.last_id into previous_id from jd_cruise_private.shuttle_report_checkpoint c where c.singleton;
  select max(c.id) into newest_id from jd_cruise_private.shuttle_changes c where c.id>previous_id;
  if newest_id is null then return; end if;
  update jd_cruise_private.shuttle_report_checkpoint set last_id=newest_id where singleton;
  return query
    with changes as (
      select c.slot_id, count(*) filter(where c.delta=1) a, count(*) filter(where c.delta=-1) r
      from jd_cruise_private.shuttle_changes c where c.id>previous_id and c.id<=newest_id group by c.slot_id
    )
    select s.service_date, s.direction, to_char(s.departure at time zone 'America/Sao_Paulo','HH24:MI'),
      x.a,x.r,b.n,(b.n+3)/4
    from changes x join jd_cruise_private.shuttle_slots s on s.id=x.slot_id
    cross join lateral (
      select count(*) n from jd_cruise_private.shuttle_bookings z join public.cruise_memberships m on m.id=z.membership_id
      where z.slot_id=s.id and m.status='confirmed' and m.segment in ('land','both')
    ) b
    order by s.departure;
end;
$$;
revoke all on function jd_cruise_private.shuttle_hourly_report() from public, anon, authenticated;
