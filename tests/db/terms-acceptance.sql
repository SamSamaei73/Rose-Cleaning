-- Terms acceptance: evidence integrity, RLS and the onboarding gate.
-- Runs after all migrations and before managed-operations.sql.
select test_assert((select count(*) from terms_acceptances)=0,'No acceptance is backfilled for existing accounts');
select test_assert((select count(*) from terms_versions where is_current)=1,'Exactly one current Terms version');
-- Give one customer otherwise-complete details (managed-operations.sql does the same).
update profiles set phone='07700900123' where id='10000000-0000-4000-8000-000000000001';
update addresses set line1=address,city='London',is_default=true where customer_id='10000000-0000-4000-8000-000000000001';
select test_assert(not profile_complete('10000000-0000-4000-8000-000000000001'),'A complete profile without acceptance cannot use protected features');
do $$ begin
 begin perform submit_booking('10000000-0000-4000-8000-000000000001',gen_random_uuid(),test_draft(),test_quote(),null);raise exception 'TEST FAILED: booking without terms acceptance';exception when others then if sqlerrm<>'PROFILE_INCOMPLETE' then raise;end if;end;
end $$;
do $$ begin
 begin perform record_terms_acceptance('10000000-0000-4000-8000-000000000001','2020-01-01','email_signup');raise exception 'TEST FAILED: stale version accepted';exception when others then if sqlerrm<>'TERMS_VERSION_STALE' then raise;end if;end;
 begin perform record_terms_acceptance('10000000-0000-4000-8000-000000000001',null,'email_signup');raise exception 'TEST FAILED: missing version accepted';exception when others then if sqlerrm<>'TERMS_VERSION_STALE' then raise;end if;end;
 begin perform record_terms_acceptance('10000000-0000-4000-8000-000000000001','2026-11-11','marketing');raise exception 'TEST FAILED: unknown flow accepted';exception when check_violation then null;end;
 begin perform record_terms_acceptance('ffffffff-0000-4000-8000-000000000001','2026-11-11','email_signup');raise exception 'TEST FAILED: acceptance for a missing user';exception when others then if sqlerrm<>'NOT_FOUND' then raise;end if;end;
end $$;
select record_terms_acceptance('10000000-0000-4000-8000-000000000001','2026-11-11','email_signup');
select record_terms_acceptance('10000000-0000-4000-8000-000000000001','2026-11-11','onboarding');
select test_assert((select count(*) from terms_acceptances where user_id='10000000-0000-4000-8000-000000000001')=1,'Repeated acceptance keeps the original record');
select test_assert((select flow='email_signup' and content_sha256=(select content_sha256 from terms_versions where version='2026-11-11') and accepted_at<=now() from terms_acceptances where user_id='10000000-0000-4000-8000-000000000001'),'Record stores flow, content hash and server timestamp');
select test_assert(profile_complete('10000000-0000-4000-8000-000000000001'),'Acceptance completes onboarding for a complete profile');
do $$ begin
 begin update terms_acceptances set accepted_at=now()-interval '1 year';raise exception 'TEST FAILED: acceptance rewritten';exception when others then if sqlerrm<>'TERMS_ACCEPTANCE_IMMUTABLE' then raise;end if;end;
 begin update terms_versions set content_sha256=repeat('0',64);raise exception 'TEST FAILED: published hash rewritten';exception when others then if sqlerrm<>'TERMS_ACCEPTANCE_IMMUTABLE' then raise;end if;end;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
select test_assert((select count(*) from terms_acceptances)=0,'Customers cannot read other customers'' acceptance');
select test_assert(not has_table_privilege('authenticated','terms_acceptances','INSERT'),'Clients cannot create acceptance records');
select test_assert(not has_table_privilege('authenticated','terms_acceptances','UPDATE'),'Clients cannot overwrite acceptance history');
select test_assert(not has_table_privilege('authenticated','terms_acceptances','DELETE'),'Clients cannot delete acceptance history');
select test_assert(not has_function_privilege('authenticated','record_terms_acceptance(uuid,text,text)','EXECUTE'),'Clients cannot record acceptance for another user');
select test_assert(not has_table_privilege('authenticated','terms_versions','UPDATE'),'Clients cannot change published versions');
select test_assert((select count(*) from terms_versions)=1,'Published versions are publicly readable');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
select test_assert((select count(*) from terms_acceptances)=1,'Customers can read their own acceptance');
reset role;
set role anon;
select test_assert(not has_table_privilege('anon','terms_acceptances','SELECT'),'Anonymous visitors cannot read acceptance records');
reset role;
-- Later fixtures act as customers who registered after publication.
select record_terms_acceptance(id,'2026-11-11','email_signup') from profiles p where not exists(select 1 from staff_members s where s.user_id=p.id) and not exists(select 1 from terms_acceptances t where t.user_id=p.id);
