create table public.dancer_preentry_steps (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  disciplines text[] not null,
  junior_age_on date,
  closes_at timestamptz not null,
  enabled boolean not null default false
);
create table public.dancer_preentries (
  id uuid primary key default gen_random_uuid(),
  step_id uuid not null references public.dancer_preentry_steps(id),
  discipline text not null,
  submitted_by uuid not null references auth.users(id) on delete cascade,
  dancers jsonb not null,
  junior_birth_date date,
  created_at timestamptz not null default now(),
  unique(step_id, discipline, submitted_by)
);
alter table public.dancer_preentry_steps enable row level security;
alter table public.dancer_preentries enable row level security;
revoke all on public.dancer_preentries from anon, authenticated;
revoke all on public.dancer_preentry_steps from anon, authenticated;
grant select on public.dancer_preentry_steps to authenticated;
create policy "See open dancer steps" on public.dancer_preentry_steps
  for select to authenticated using (enabled and closes_at > now());

create function public.submit_dancer_preentry(p_step uuid, p_category text, p_dancers jsonb, p_birth date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  step public.dancer_preentry_steps%rowtype;
  actor uuid := auth.uid();
  dancer jsonb;
  field text;
  junior boolean := p_category = 'Junior Dance Tour';
  result uuid;
begin
  if actor is null then raise exception 'sign_in_required'; end if;
  select * into step from public.dancer_preentry_steps
    where id=p_step and enabled and closes_at > now() and p_category=any(disciplines);
  if not found then raise exception 'registration_closed'; end if;
  if jsonb_typeof(p_dancers) is distinct from 'array' then raise exception 'incomplete_entry'; end if;
  if jsonb_array_length(p_dancers) <> (case when junior then 1 else 2 end) then
    raise exception 'incomplete_entry';
  end if;
  for dancer in select value from jsonb_array_elements(p_dancers) loop
    if jsonb_typeof(dancer) is distinct from 'object' then raise exception 'incomplete_entry'; end if;
    if dancer - array['first_name','last_name','email','alias','instagram'] <> '{}'::jsonb then raise exception 'incomplete_entry'; end if;
    foreach field in array array['first_name','last_name','email','alias','instagram'] loop
      if jsonb_typeof(dancer->field) is distinct from 'string'
        or length(btrim(dancer->>field)) not between 1 and 254 then
        raise exception 'incomplete_entry';
      end if;
    end loop;
    if btrim(dancer->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      then raise exception 'invalid_email'; end if;
    if btrim(dancer->>'instagram') !~ '^@?[A-Za-z0-9_.]{1,30}$'
      and not (junior and btrim(dancer->>'instagram') = 'none')
      then raise exception 'invalid_instagram'; end if;
  end loop;
  if junior then
    if step.junior_age_on is null or p_birth is null
      or p_birth <= (step.junior_age_on - interval '15 years')::date
      or p_birth > (step.junior_age_on - interval '6 years')::date
      then raise exception 'junior_age_ineligible'; end if;
  elsif p_birth is not null then raise exception 'unexpected_birth_date';
  end if;
  insert into public.dancer_preentries(step_id,discipline,submitted_by,dancers,junior_birth_date)
    values(p_step,p_category,actor,p_dancers,p_birth) returning id into result;
  return result;
end;
$$;
revoke all on function public.submit_dancer_preentry(uuid,text,jsonb,date) from public;
grant execute on function public.submit_dancer_preentry(uuid,text,jsonb,date) to authenticated;

insert into public.dancer_preentry_steps(label,disciplines,junior_age_on,closes_at,enabled)
values
('Paris 2027 · Présélections duo',array['Hip-Hop','House Dance','Popping','Locking','Électro','Afro','Dance Soul','Krump'],null,'2027-03-11 00:00 Europe/Paris',false),
('Paris 2027 · Junior Dance Tour',array['Junior Dance Tour'],'2027-03-13','2027-03-13 09:00 Europe/Paris',false);
