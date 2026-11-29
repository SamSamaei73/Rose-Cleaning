-- Runs after legacy fixtures, then upgrades, in a disposable database.
insert into auth.users(id,email,raw_user_meta_data) values('10000000-0000-4000-8000-000000000004','super@rose.test','{"full_name":"Super Fixture"}'),('10000000-0000-4000-8000-000000000005','incomplete@rose.test','{}');
insert into staff_members(user_id,role) values('10000000-0000-4000-8000-000000000004','super_admin');
do $$ begin
 begin perform submit_booking('10000000-0000-4000-8000-000000000005',gen_random_uuid(),test_draft(),test_quote(),null);raise exception 'TEST FAILED: incomplete profile accepted';exception when others then if sqlerrm<>'PROFILE_INCOMPLETE' then raise;end if;end;
 begin perform archive_record('10000000-0000-4000-8000-000000000003','services','regular');raise exception 'TEST FAILED: admin archived';exception when others then if sqlerrm<>'FORBIDDEN' then raise;end if;end;
 begin perform manage_staff_role('10000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','super_admin');raise exception 'TEST FAILED: admin granted role';exception when others then if sqlerrm<>'FORBIDDEN' then raise;end if;end;
end $$;
update profiles set phone='07700900123' where id in ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
update addresses set line1=address,city='London',is_default=true;
select test_assert(profile_complete('10000000-0000-4000-8000-000000000001'),'Completed profile recognised');
select save_address('10000000-0000-4000-8000-000000000001','{"label":"Second home","line1":"2 Fixture Road","city":"London","postcode":"SW1A 1AA","is_default":true}');
select test_assert((select count(*) from addresses where customer_id='10000000-0000-4000-8000-000000000001' and is_default)=1,'One default address');
insert into cleaners(id,name,display_name,active,public_visible,service_ids,postcode_prefixes,working_hours) select id::uuid,name,name,true,true,array['regular','deep'],array['SW'],(select jsonb_object_agg(d::text,'[{"start":"08:00","end":"20:00"}]'::jsonb) from generate_series(0,6)d) from (values('60000000-0000-4000-8000-000000000001','Fixture Alex'),('60000000-0000-4000-8000-000000000002','Fixture Morgan'))v(id,name);
update operational_settings set config=jsonb_set(config,'{capacity}','2');
create function managed_draft() returns jsonb language sql as $$ select test_draft()||jsonb_build_object('date',(now() at time zone 'Europe/London')::date+12,'cleanerId','60000000-0000-4000-8000-000000000001') $$;
select test_assert((check_availability(managed_draft(),test_quote())->>'available')::boolean,'Eligible named cleaner available');
select test_assert(not (check_availability(managed_draft()||'{"postcode":"AB1 2CD"}',test_quote())->>'available')::boolean,'Coverage enforced');
select test_assert(not (check_availability(managed_draft()||'{"serviceId":"end-of-tenancy"}',test_quote())->>'available')::boolean,'Service suitability enforced');
select (submit_booking('10000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001',managed_draft(),test_quote()||'{"teamSize":2}',null)).id as team_booking \gset
select test_assert((select count(*) from cleaner_allocations where booking_id=:'team_booking')=0,'Pending request reserves no cleaners');
select transition_booking('10000000-0000-4000-8000-000000000003',:'team_booking',1,'confirm');
select test_assert((select count(*) from cleaner_allocations where booking_id=:'team_booking' and released_at is null)=2,'Both cleaners allocated for team booking');
select test_assert(not (check_availability(managed_draft(),test_quote())->>'available')::boolean,'Named cleaner unavailable when allocated');
do $$ begin
 begin perform transition_booking('10000000-0000-4000-8000-000000000003',(select id from bookings where idempotency_key='70000000-0000-4000-8000-000000000001'),2,'complete');raise exception 'TEST FAILED: completed before start';exception when others then if sqlerrm<>'INVALID_TRANSITION' then raise;end if;end;
 begin perform assign_cleaner('10000000-0000-4000-8000-000000000003',(select id from bookings where idempotency_key='70000000-0000-4000-8000-000000000001'),'60000000-0000-4000-8000-000000000002');raise exception 'TEST FAILED: silently replaced named cleaner';exception when others then if sqlerrm<>'NAMED_CLEANER_REQUIRED' then raise;end if;end;
end $$;
select transition_booking('10000000-0000-4000-8000-000000000003',:'team_booking',2,'start');
select transition_booking('10000000-0000-4000-8000-000000000003',:'team_booking',3,'complete');
select test_assert((select actual_started_at is not null and actual_completed_at is not null and scheduled_start is not null from bookings where id=:'team_booking'),'Actual and scheduled times retained separately');
select test_assert((select count(*) from cleaner_allocations where booking_id=:'team_booking' and released_at is null)=0,'Completed allocations released with history preserved');
insert into private_attachments(booking_id,customer_id,object_path,mime_type,size_bytes) values(:'team_booking','10000000-0000-4000-8000-000000000001','private/alice.webp','image/webp',100);
insert into guest_support_sessions(id,token_hash,expires_at) values('80000000-0000-4000-8000-000000000001','fixture-secret-one',now()+interval '1 day'),('80000000-0000-4000-8000-000000000002','fixture-secret-two',now()+interval '1 day');
insert into support_conversations(id,guest_session_id) values('90000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001');
select send_support_message(null,'fixture-secret-one','90000000-0000-4000-8000-000000000001',gen_random_uuid(),'Private guest message');
do $$ begin
 begin perform send_support_message(null,'fixture-secret-two','90000000-0000-4000-8000-000000000001',gen_random_uuid(),'Forged reply');raise exception 'TEST FAILED: another guest wrote';exception when others then if sqlerrm<>'FORBIDDEN' then raise;end if;end;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
select test_assert((select count(*) from private_attachments)=0,'Other customer attachment paths are hidden');
select test_assert((select count(*) from support_messages)=0,'Guest messages hidden from customer');
select test_assert(not has_function_privilege('authenticated','public.manage_staff_role(uuid,uuid,text,boolean)','EXECUTE'),'No direct role-grant RPC');
select test_assert(not has_function_privilege('authenticated','public.archive_record(uuid,text,text)','EXECUTE'),'No direct archive RPC');
select test_assert(not has_table_privilege('authenticated','public.cleaner_allocations','INSERT'),'No direct reservation bypass');
reset role;
select test_assert((select count(*) from pg_tables where schemaname='public' and not rowsecurity)=0,'All application tables have RLS after upgrade');
-- A team request fails when only one member is free.
insert into cleaner_exceptions(cleaner_id,starts_at,ends_at) values('60000000-0000-4000-8000-000000000002',((now() at time zone 'Europe/London')::date+13)::timestamp at time zone 'Europe/London',((now() at time zone 'Europe/London')::date+14)::timestamp at time zone 'Europe/London');
select test_assert(not (check_availability(managed_draft()||jsonb_build_object('date',(now() at time zone 'Europe/London')::date+13),test_quote()||'{"teamSize":2}')->>'available')::boolean,'A named cleaner does not remove the second-team-member requirement');
-- Two independent confirmations race for the same named cleaner with pooled capacity of two.
select submit_booking('10000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000003',managed_draft()||jsonb_build_object('date',(now() at time zone 'Europe/London')::date+15),test_quote(),null);
select submit_booking('10000000-0000-4000-8000-000000000002','70000000-0000-4000-8000-000000000004',managed_draft()||jsonb_build_object('date',(now() at time zone 'Europe/London')::date+15),test_quote(),null);
