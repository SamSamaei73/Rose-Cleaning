begin;
-- Existing cleaner creation dates were not recorded. Leave them unknown, never invent dates.
alter table cleaners add column created_at timestamptz;
alter table cleaners alter column created_at set default now();
create table postcode_areas (
 postcode text primary key check(postcode ~ '^[A-Z0-9 ]{5,9}$'),
 area_code text, source text not null, verified_at timestamptz not null default now(),
 check(area_code is null or area_code ~ '^[A-Z][0-9]{8}$')
);
alter table postcode_areas enable row level security;
revoke all on postcode_areas from anon,authenticated;
grant select on postcode_areas to authenticated;
create policy postcode_staff_read on postcode_areas for select to authenticated using(is_staff());
create policy staff_directory_read on staff_members for select to authenticated using(is_staff());
-- One row per customer, based solely on the unique default address; staff never count as customers.
create view admin_customers with (security_invoker=true) as
 select p.id,p.full_name,p.email,p.phone,p.created_at,a.postcode,
 case when g.area_code ~ '^E090000[0-9]{2}$' then g.area_code else 'unmapped' end area_code,
 case when a.id is null then 'No default address' when g.postcode is null then 'Lookup pending'
 when g.area_code is null then 'Postcode not found' when g.area_code !~ '^E090000[0-9]{2}$' then 'Outside London' else null end mapping_note
 from profiles p left join addresses a on a.customer_id=p.id and a.is_default
 left join postcode_areas g on g.postcode=upper(trim(a.postcode))
 where is_staff() and not exists(select 1 from staff_members s where s.user_id=p.id);
grant select on admin_customers to authenticated;
create function admin_overview(p_actor uuid,p_days int default 30) returns jsonb
 language plpgsql security definer set search_path=public as $$
declare since timestamptz; result jsonb;
begin
 perform require_staff(p_actor);
 if p_days not in (7,30,90) then raise exception 'INVALID_REQUEST'; end if;
 since := ((now() at time zone 'Europe/London')::date - (p_days-1))::timestamp at time zone 'Europe/London';
 select jsonb_build_object(
 'since',since,'until',now(),
 'cleaners',(select count(*) from cleaners where active and archived_at is null),
 'active',(select count(*) from bookings where status='in_progress'),
 'pending',(select count(*) from bookings where status in ('pending','pending_confirmation','pending_review','contacting_customer')),
 'completed',(select count(*) from bookings where actual_completed_at>=since and status='completed'),
 'newCustomers',(select count(*) from profiles p where p.created_at>=since and not exists(select 1 from staff_members s where s.user_id=p.id)),
 'newCleaners',(select count(*) from cleaners where created_at>=since),
 'unknownCleanerDates',(select count(*) from cleaners where created_at is null and archived_at is null),
 'areas',(select coalesce(jsonb_agg(row_to_json(t)),'[]'::jsonb) from (
 select case when g.area_code ~ '^E090000[0-9]{2}$' then g.area_code else 'unmapped' end code,count(*) customers
 from profiles p left join addresses a on a.customer_id=p.id and a.is_default
 left join postcode_areas g on g.postcode=upper(trim(a.postcode))
 where not exists(select 1 from staff_members s where s.user_id=p.id) group by 1) t)
 ) into result;
 return result;
end $$;
revoke all on function admin_overview(uuid,int) from public,anon,authenticated;
grant execute on function admin_overview(uuid,int) to service_role;
commit;
