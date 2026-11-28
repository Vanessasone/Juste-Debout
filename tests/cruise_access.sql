-- Transactional access tests: every fixture is rolled back, no messages are sent.
begin;
select set_config('jd_cruise.test_member', (select id::text from auth.users where email_confirmed_at is not null and not exists(select 1 from jd_cruise_private.managers m where m.user_id=auth.users.id) and not exists(select 1 from public.cruise_memberships m where m.user_id=auth.users.id or m.email=lower(auth.users.email)) order by created_at limit 1), true);
select set_config('jd_cruise.test_outsider', (select id::text from auth.users where email_confirmed_at is not null and not exists(select 1 from jd_cruise_private.managers m where m.user_id=auth.users.id) and not exists(select 1 from public.cruise_memberships m where m.user_id=auth.users.id or m.email=lower(auth.users.email)) order by created_at offset 1 limit 1), true);
insert into public.cruise_editions (id,title,starts_on,ends_on,published) values
 ('00000000-0000-4000-8000-00000000c001','Access test','2026-12-05','2026-12-12',true),
 ('00000000-0000-4000-8000-00000000c002','Other edition','2027-12-05','2027-12-12',true);
insert into public.cruise_memberships(edition_id,email,segment)
 select '00000000-0000-4000-8000-00000000c001',lower(email),'land' from auth.users where id=current_setting('jd_cruise.test_member')::uuid;
insert into public.cruise_content(edition_id,kind,title,published,segment) values
 ('00000000-0000-4000-8000-00000000c001','journey','Published test',true,'land'),
 ('00000000-0000-4000-8000-00000000c001','journey','Draft test',false,'land'),
 ('00000000-0000-4000-8000-00000000c001','journey','Sea only test',true,'sea'),
 ('00000000-0000-4000-8000-00000000c002','journey','Other edition test',true,'land');

select set_config('request.jwt.claims',json_build_object('sub',current_setting('jd_cruise.test_member'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare n int; begin
 if not exists(select 1 from public.cruise_my_segments() where segment='land') then raise exception 'Missing authorized segment'; end if;
 if public.cruise_is_manager() then raise exception 'Member escalated to manager'; end if;
 select count(*) into n from public.cruise_editions where id::text like '00000000-0000-4000-8000-00000000c00%';
 if n <> 1 then raise exception 'Member edition isolation failed: %',n; end if;
 select count(*) into n from public.cruise_content where edition_id::text like '00000000-0000-4000-8000-00000000c00%';
 if n <> 1 then raise exception 'Draft or cross-edition content leaked: %',n; end if;
 select count(*) into n from public.cruise_memberships where edition_id='00000000-0000-4000-8000-00000000c001';
 if n <> 1 then raise exception 'Own membership lookup failed'; end if;
 update public.cruise_memberships set status='cancelled' where edition_id='00000000-0000-4000-8000-00000000c001';
 get diagnostics n = row_count;
 if n <> 0 then raise exception 'Member can change their access'; end if;
 begin
  insert into public.cruise_memberships(edition_id,email,segment) values('00000000-0000-4000-8000-00000000c002','unauthorized@example.invalid','sea');
  raise exception 'Member self-enrolment allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;

select set_config('request.jwt.claims',json_build_object('sub',current_setting('jd_cruise.test_outsider'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare n int; begin
 select count(*) into n from public.cruise_editions where id::text like '00000000-0000-4000-8000-00000000c00%';
 if n <> 0 then raise exception 'Nonmember can see an edition'; end if;
 select count(*) into n from public.cruise_content where edition_id::text like '00000000-0000-4000-8000-00000000c00%';
 if n <> 0 then raise exception 'Nonmember can see content'; end if;
 select count(*) into n from public.cruise_memberships where edition_id='00000000-0000-4000-8000-00000000c001';
 if n <> 0 then raise exception 'Passenger email leaked'; end if;
end $$;
reset role;

update public.cruise_memberships set status='cancelled' where edition_id='00000000-0000-4000-8000-00000000c001';
select set_config('request.jwt.claims',json_build_object('sub',current_setting('jd_cruise.test_member'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
 if exists(select 1 from public.cruise_content where edition_id='00000000-0000-4000-8000-00000000c001') then raise exception 'Cancelled member still has access'; end if;
end $$;
reset role;

select set_config('request.jwt.claims','{"sub":"ff295506-ddb5-4147-b6d0-6723f73de670","role":"authenticated"}',true);
set local role authenticated;
do $$ declare n int; begin
 if not public.cruise_is_manager() then raise exception 'Manager not recognized'; end if;
 select count(*) into n from public.cruise_content where edition_id::text like '00000000-0000-4000-8000-00000000c00%';
 if n <> 4 then raise exception 'Manager cannot see drafts'; end if;
 update public.cruise_content set title_en='Updated test' where edition_id='00000000-0000-4000-8000-00000000c001';
 get diagnostics n = row_count;
 if n <> 3 then raise exception 'Manager cannot update contents'; end if;
end $$;
reset role;

set local role anon;
do $$ begin
 begin
  perform * from public.cruise_memberships;
  raise exception 'Anonymous passenger access allowed';
 exception when insufficient_privilege then null; end;
 begin
  perform * from public.cruise_content;
  raise exception 'Anonymous content access allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'PASS: member, outsider, cancelled, manager, anonymous and draft isolation' as result;
