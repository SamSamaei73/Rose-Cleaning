-- Run on the disposable migrated database after managed-operations.sql.
select test_assert((select count(*) from payment_records)=0,'Completion never creates a payment');
insert into postcode_areas(postcode,area_code,source) select distinct postcode,'E09000033','Local test fixture, not production geography' from addresses where is_default on conflict do nothing;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
select test_assert((select count(*)=count(distinct id) from admin_customers),'Map uses unique customers');
select test_assert(not exists(select 1 from admin_customers c join staff_members s on s.user_id=c.id),'Customer list excludes every staff role');
select test_assert(not has_table_privilege('authenticated','payment_records','DELETE'),'Admins cannot delete payment history directly');
select test_assert(not has_function_privilege('authenticated','record_offline_payment(uuid,jsonb)','EXECUTE'),'No client caller can forge a payment actor');
reset role;
select test_assert((admin_overview('10000000-0000-4000-8000-000000000003',30)->>'completed')::int>=1,'Period completion count uses actual timestamps');
create function payment_fixture() returns jsonb language sql as $$
 select jsonb_build_object('booking_id',(select id from bookings where idempotency_key='70000000-0000-4000-8000-000000000001'),'idempotency_key','a0000000-0000-4000-8000-000000000001','amount_pence',100,'method','cash','received_at',date_trunc('day',now())-interval '1 day','reference','TEST','note','Local test receipt')
$$;
select record_offline_payment('10000000-0000-4000-8000-000000000003',payment_fixture());
select record_offline_payment('10000000-0000-4000-8000-000000000003',payment_fixture());
select test_assert((select count(*) from payment_records)=1,'Offline payment retries are idempotent');
select test_assert((select received_pence=100 and outstanding_pence=total_pence-100 from booking_balances where booking_id=(payment_fixture()->>'booking_id')::uuid),'Part-payment balance is authoritative');
select test_assert((select status='completed' from bookings where id=(payment_fixture()->>'booking_id')::uuid),'Payment does not change booking status');
select test_assert(exists(select 1 from audit_events where action='offline payment recorded' and actor_id='10000000-0000-4000-8000-000000000003'),'Payment actor audited');
do $$ begin
 begin perform record_offline_payment('10000000-0000-4000-8000-000000000001',payment_fixture());raise exception 'TEST FAILED: customer recorded payment';exception when others then if sqlerrm<>'FORBIDDEN' then raise;end if;end;
 begin perform record_offline_payment('10000000-0000-4000-8000-000000000003',payment_fixture()||'{"amount_pence":101}');raise exception 'TEST FAILED: retry changed amount';exception when others then if sqlerrm<>'IDEMPOTENCY_CONFLICT' then raise;end if;end;
 begin perform record_offline_payment('10000000-0000-4000-8000-000000000003',payment_fixture()||jsonb_build_object('idempotency_key',gen_random_uuid(),'amount_pence',10000000));raise exception 'TEST FAILED: overpayment accepted';exception when others then if sqlerrm<>'PAYMENT_EXCEEDS_BALANCE' then raise;end if;end;
 begin perform record_cleaner_check('10000000-0000-4000-8000-000000000003','{}');raise exception 'TEST FAILED: ordinary admin accessed checks';exception when others then if sqlerrm<>'FORBIDDEN' then raise;end if;end;
 begin perform record_cleaner_document('10000000-0000-4000-8000-000000000003',gen_random_uuid(),'60000000-0000-4000-8000-000000000001','private','fake/path','image/webp',100);raise exception 'TEST FAILED: ordinary admin stored identity document';exception when others then if sqlerrm<>'FORBIDDEN' then raise;end if;end;
end $$;
select record_offline_payment('10000000-0000-4000-8000-000000000003',payment_fixture()||jsonb_build_object('idempotency_key',gen_random_uuid(),'amount_pence',(select outstanding_pence from booking_balances where booking_id=(payment_fixture()->>'booking_id')::uuid)));
select test_assert((select outstanding_pence=0 and received_pence=total_pence from booking_balances where booking_id=(payment_fixture()->>'booking_id')::uuid),'Final receipt makes balance paid');
insert into cleaner_documents(cleaner_id,label,object_path,mime_type,size_bytes,uploaded_by) values('60000000-0000-4000-8000-000000000001','Fixture document','test/restricted.webp','image/webp',100,'10000000-0000-4000-8000-000000000004');
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
select test_assert((select count(*) from cleaner_documents)=0,'Ordinary admin cannot read restricted documents');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',false);
select test_assert((select count(*) from cleaner_documents)=1,'Super-admin can read restricted documents');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
select test_assert((select count(*) from payment_records)=0,'Other customer cannot read payment records');
select test_assert((select count(*) from admin_customers)=0,'Customer cannot access geographic customer list');
select test_assert((select count(*) from staff_alerts)=0,'Customer cannot access notifications');
reset role;
select test_assert((staff_alert_feed('10000000-0000-4000-8000-000000000003')->>'unread')::int>0,'Actual guest messages and booking events create alerts');
select read_staff_alerts('10000000-0000-4000-8000-000000000003',null,now());
select test_assert((staff_alert_feed('10000000-0000-4000-8000-000000000003')->>'unread')::int=0,'Read state persists');
select test_assert((staff_alert_feed('10000000-0000-4000-8000-000000000004')->>'unread')::int>0,'One staff member cannot clear another inbox');
do $$ begin
 begin perform read_staff_alerts('10000000-0000-4000-8000-000000000001',null,now());raise exception 'TEST FAILED: customer marked staff notifications';exception when others then if sqlerrm<>'FORBIDDEN' then raise;end if;end;
end $$;
