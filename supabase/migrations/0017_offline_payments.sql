begin;
alter table payment_records add column received_at timestamptz;
alter table payment_records add column method text check(method in ('cash','bank_transfer','cheque','external_card','other'));
alter table payment_records add column external_reference text check(length(external_reference)<=150);
alter table payment_records add column note text check(length(note)<=1000);
alter table payment_records add column recorded_by uuid references profiles(id);
alter table payment_records add column idempotency_key uuid unique;
-- Preserve original provider transactions. Only successful, non-test receipts reduce the balance.
create view booking_balances with (security_invoker=true) as
 select b.id booking_id,b.customer_id,(b.quote->>'totalPence')::int total_pence,
 coalesce(sum(p.amount_pence) filter(where p.status='succeeded' and not p.test_mode),0)::bigint received_pence,
 greatest(0,(b.quote->>'totalPence')::bigint-coalesce(sum(p.amount_pence) filter(where p.status='succeeded' and not p.test_mode),0)) outstanding_pence
 from bookings b left join payment_records p on p.booking_id=b.id group by b.id;
grant select on booking_balances to authenticated;
create view customer_balances with (security_invoker=true) as
 select customer_id,sum(total_pence)::bigint total_pence,sum(received_pence)::bigint received_pence,sum(outstanding_pence)::bigint outstanding_pence,count(*) filter(where total_pence is null) unquoted_bookings from booking_balances group by customer_id;
grant select on customer_balances to authenticated;
create function record_offline_payment(p_actor uuid,p_value jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare b bookings; prior payment_records; amount int:=(p_value->>'amount_pence')::int; paid bigint; receipt uuid:=gen_random_uuid(); total int;
begin
 perform require_staff(p_actor);
 select * into b from bookings where id=(p_value->>'booking_id')::uuid for update;
 if not found then raise exception 'NOT_FOUND'; end if;
 if p_value->>'idempotency_key' is null or amount is null or amount<=0 or amount>10000000 or p_value->>'method' is null or p_value->>'received_at' is null then raise exception 'INVALID_PAYMENT'; end if;
 if (p_value->>'received_at')::timestamptz>now()+interval '1 minute' then raise exception 'INVALID_PAYMENT_DATE'; end if;
 select * into prior from payment_records where idempotency_key=(p_value->>'idempotency_key')::uuid;
 if found then
 if prior.booking_id<>b.id or prior.amount_pence<>amount or prior.method is distinct from p_value->>'method' or prior.received_at is distinct from (p_value->>'received_at')::timestamptz or prior.external_reference is distinct from coalesce(p_value->>'reference','') or prior.note is distinct from coalesce(p_value->>'note','') then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
 return prior.id;
 end if;
 total:=(b.quote->>'totalPence')::int;
 select coalesce(sum(amount_pence),0) into paid from payment_records where booking_id=b.id and status='succeeded' and not test_mode;
 if total is null or amount>total-paid then raise exception 'PAYMENT_EXCEEDS_BALANCE'; end if;
 insert into payment_records(id,booking_id,customer_id,amount_pence,status,provider,provider_reference,test_mode,received_at,method,external_reference,note,recorded_by,idempotency_key)
 values(receipt,b.id,b.customer_id,amount,'succeeded','offline','offline:'||(p_value->>'idempotency_key'),false,(p_value->>'received_at')::timestamptz,p_value->>'method',coalesce(p_value->>'reference',''),coalesce(p_value->>'note',''),p_actor,(p_value->>'idempotency_key')::uuid);
 insert into audit_events(actor_id,action,entity,entity_id) values(p_actor,'offline payment recorded','payment_records',receipt::text);
 return receipt;
end $$;
revoke all on function record_offline_payment(uuid,jsonb) from public,anon,authenticated;
grant execute on function record_offline_payment(uuid,jsonb) to service_role;
commit;
