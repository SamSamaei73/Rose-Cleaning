begin;
alter table staff_members add column role text not null default 'admin' check(role in ('admin','super_admin'));
alter table staff_members add column must_change_password boolean not null default false;
alter table staff_members add column disabled_at timestamptz;
alter table staff_members add column updated_by uuid references profiles(id);
alter table staff_members add column updated_at timestamptz not null default now();
create or replace function is_staff() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from staff_members where user_id=auth.uid() and disabled_at is null and not must_change_password)
$$;
create or replace function require_staff(p_actor uuid) returns void language plpgsql security definer set search_path=public as $$
begin if not exists(select 1 from staff_members where user_id=p_actor and disabled_at is null and not must_change_password) then raise exception 'FORBIDDEN'; end if; end $$;
create function require_super_admin(p_actor uuid) returns void language plpgsql security definer set search_path=public as $$
begin perform require_staff(p_actor); if not exists(select 1 from staff_members where user_id=p_actor and role='super_admin') then raise exception 'FORBIDDEN'; end if; end $$;

alter table addresses add column line1 text not null default '';
alter table addresses add column line2 text not null default '';
alter table addresses add column city text not null default '';
alter table addresses add column property_notes text not null default '' check(length(property_notes)<=1500);
alter table addresses add column is_default boolean not null default false;
create unique index addresses_one_default on addresses(customer_id) where is_default;
create policy addresses_staff_read on addresses for select to authenticated using(is_staff());
create function profile_complete(p_actor uuid) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from profiles p where p.id=p_actor and length(trim(p.full_name))>=2
 and length(regexp_replace(p.phone,'[^0-9]','','g')) between 7 and 15
 and exists(select 1 from addresses a where a.customer_id=p.id and a.is_default and length(trim(a.line1))>=3 and length(trim(a.city))>=2
 and a.postcode ~ '^(GIR 0AA|[A-Z]{1,2}[0-9][A-Z0-9]? [0-9][A-Z]{2})$'))
$$;
create function save_address(p_actor uuid,p_value jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare aid uuid := coalesce((p_value->>'id')::uuid,gen_random_uuid()); def boolean;
begin
 perform pg_advisory_xact_lock(hashtextextended('address:'||p_actor,0));
 if p_value->>'id' is not null and not exists(select 1 from addresses where id=aid and customer_id=p_actor) then raise exception 'NOT_FOUND'; end if;
 if length(trim(p_value->>'line1'))<3 or length(trim(p_value->>'city'))<2 or p_value->>'postcode' !~ '^(GIR 0AA|[A-Z]{1,2}[0-9][A-Z0-9]? [0-9][A-Z]{2})$' then raise exception 'INVALID_REQUEST'; end if;
 def := coalesce((p_value->>'is_default')::boolean,false) or not exists(select 1 from addresses where customer_id=p_actor and is_default);
 if def then update addresses set is_default=false where customer_id=p_actor and id<>aid; end if;
 insert into addresses(id,customer_id,label,address,postcode,line1,line2,city,property_notes,is_default)
 values(aid,p_actor,p_value->>'label',concat_ws(E'\n',p_value->>'line1',nullif(p_value->>'line2',''),p_value->>'city'),p_value->>'postcode',p_value->>'line1',coalesce(p_value->>'line2',''),p_value->>'city',coalesce(p_value->>'property_notes',''),def)
 on conflict(id) do update set label=excluded.label,address=excluded.address,postcode=excluded.postcode,line1=excluded.line1,line2=excluded.line2,city=excluded.city,property_notes=excluded.property_notes,is_default=excluded.is_default,updated_at=now();
 return aid;
end $$;
create function remove_address(p_actor uuid,p_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('address:'||p_actor,0));
 delete from addresses where id=p_id and customer_id=p_actor;
 if not found then raise exception 'NOT_FOUND'; end if;
 if not exists(select 1 from addresses where customer_id=p_actor and is_default) then
 update addresses set is_default=true where id=(select id from addresses where customer_id=p_actor order by created_at limit 1); end if;
end $$;

alter table services add column bookable boolean not null default false;
alter table services add column form_config jsonb not null default '{}';
alter table services add column archived_at timestamptz;
update services set bookable=true,form_config=jsonb_build_object('propertyTypes',jsonb_build_array('flat','house','other'),'extras',jsonb_build_array('oven','fridge','windows'),'frequencies',case when id='regular' then '["weekly","fortnightly","monthly"]'::jsonb else '[]'::jsonb end,'minHours',2,'maxHours',8,'allowHours',id in ('regular','one-off')) where id in ('regular','one-off','deep','end-of-tenancy');
alter table pricing_versions add column published boolean not null default false;
alter table cleaners add column display_name text not null default '';
alter table cleaners add column photo_path text;
alter table cleaners add column public_visible boolean not null default false;
alter table cleaners add column service_ids text[] not null default '{}';
alter table cleaners add column postcode_prefixes text[] not null default '{}';
alter table cleaners add column working_hours jsonb not null default '{}';
alter table cleaners add column buffer_minutes integer not null default 0 check(buffer_minutes between 0 and 180);
alter table cleaners add column archived_at timestamptz;
create table cleaner_exceptions(id uuid primary key default gen_random_uuid(),cleaner_id uuid not null references cleaners(id),starts_at timestamptz not null,ends_at timestamptz not null,reason text not null default '',created_by uuid references profiles(id),created_at timestamptz not null default now(),check(starts_at<ends_at));
create table cleaner_allocations(id uuid primary key default gen_random_uuid(),booking_id uuid not null references bookings(id),cleaner_id uuid not null references cleaners(id),starts_at timestamptz not null,ends_at timestamptz not null,released_at timestamptz,created_at timestamptz not null default now(),check(starts_at<ends_at));
create extension if not exists btree_gist;
alter table cleaner_allocations add constraint cleaner_no_overlap exclude using gist (cleaner_id with =,tstzrange(starts_at,ends_at,'[)') with &&) where (released_at is null);
alter table bookings add column scheduled_start timestamptz;
alter table bookings add column scheduled_end timestamptz;
alter table bookings add column actual_started_at timestamptz;
alter table bookings add column actual_completed_at timestamptz;
alter table bookings add column archived_at timestamptz;
create table property_access(booking_id uuid primary key references bookings(id),customer_id uuid not null references profiles(id),instructions text not null check(length(instructions)<=1000),updated_at timestamptz not null default now());
create table audit_events(id uuid primary key default gen_random_uuid(),actor_id uuid references profiles(id),action text not null,entity text not null,entity_id text,created_at timestamptz not null default now());
create table payment_records(id uuid primary key default gen_random_uuid(),booking_id uuid not null references bookings(id),customer_id uuid not null references profiles(id),amount_pence int not null check(amount_pence>=0),currency text not null default 'GBP' check(currency='GBP'),status text not null check(status in ('pending','succeeded','failed','refunded')),provider text not null,provider_reference text unique not null,test_mode boolean not null default true,receipt_url text,created_at timestamptz not null default now());
create table reliability_config(id boolean primary key default true check(id),configured boolean not null default false check(not configured),criteria jsonb,updated_at timestamptz not null default now());
insert into reliability_config(id) values(true);
create table reliability_events(id uuid primary key default gen_random_uuid(),customer_id uuid not null references profiles(id),actor_id uuid not null references profiles(id),description text not null,created_at timestamptz not null default now());
create table booking_feedback(id uuid primary key default gen_random_uuid(),booking_id uuid not null unique references bookings(id),customer_id uuid not null references profiles(id),rating int not null check(rating between 1 and 5),comment text not null default '' check(length(comment)<=3000),created_at timestamptz not null default now());
create table complaints(id uuid primary key default gen_random_uuid(),booking_id uuid not null references bookings(id),customer_id uuid not null references profiles(id),body text not null check(length(body) between 5 and 3000),status text not null default 'open' check(status in ('open','in_review','resolved')),created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table complaint_responses(id uuid primary key default gen_random_uuid(),complaint_id uuid not null references complaints(id),actor_id uuid not null references profiles(id),body text not null check(length(body) between 1 and 3000),created_at timestamptz not null default now());
create table private_attachments(id uuid primary key default gen_random_uuid(),booking_id uuid not null references bookings(id),customer_id uuid not null references profiles(id),object_path text unique not null,mime_type text not null check(mime_type in ('image/jpeg','image/png','image/webp')),size_bytes int not null check(size_bytes between 1 and 5242880),created_at timestamptz not null default now());

do $$ declare t text; begin
 foreach t in array array['cleaner_exceptions','cleaner_allocations','property_access','audit_events','payment_records','reliability_config','reliability_events','booking_feedback','complaints','complaint_responses','private_attachments'] loop
 execute format('alter table %I enable row level security',t);
 execute format('grant select on %I to authenticated',t);
 execute format('grant all on %I to service_role',t);
 end loop;
end $$;
create policy exceptions_staff on cleaner_exceptions for select to authenticated using(is_staff());
create policy allocations_read on cleaner_allocations for select to authenticated using(is_staff() or exists(select 1 from bookings where id=booking_id and customer_id=auth.uid()));
create policy access_read on property_access for select to authenticated using(customer_id=auth.uid() or is_staff());
create policy audit_read on audit_events for select to authenticated using(is_staff());
create policy payments_read on payment_records for select to authenticated using(customer_id=auth.uid() or is_staff());
create policy reliability_config_read on reliability_config for select to authenticated using(true);
create policy reliability_events_read on reliability_events for select to authenticated using(customer_id=auth.uid() or is_staff());
create policy feedback_read on booking_feedback for select to authenticated using(customer_id=auth.uid() or is_staff());
create policy complaints_read on complaints for select to authenticated using(customer_id=auth.uid() or is_staff());
create policy responses_read on complaint_responses for select to authenticated using(is_staff() or exists(select 1 from complaints where id=complaint_id and customer_id=auth.uid()));
create policy attachments_read on private_attachments for select to authenticated using(customer_id=auth.uid() or is_staff());
create function manage_staff_role(p_actor uuid,p_target uuid,p_role text,p_disabled boolean default false) returns void language plpgsql security definer set search_path=public as $$
begin
 perform require_super_admin(p_actor);
 perform pg_advisory_xact_lock(hashtextextended('rose-staff',0));
 if p_actor=p_target then raise exception 'FORBIDDEN'; end if;
 if p_role not in ('admin','super_admin') then raise exception 'INVALID_REQUEST'; end if;
 insert into staff_members(user_id,role,must_change_password,disabled_at,updated_by) values(p_target,p_role,true,case when p_disabled then now() end,p_actor)
 on conflict(user_id) do update set role=excluded.role,disabled_at=excluded.disabled_at,updated_by=p_actor,updated_at=now();
 insert into audit_events(actor_id,action,entity,entity_id) values(p_actor,'staff role updated','staff_members',p_target::text);
end $$;
create function archive_record(p_actor uuid,p_entity text,p_id text) returns void language plpgsql security definer set search_path=public as $$
begin
 perform require_super_admin(p_actor); perform pg_advisory_xact_lock(hashtextextended('rose-operations',0));
 if p_entity='cleaners' then
 if exists(select 1 from cleaner_allocations where cleaner_id=p_id::uuid and released_at is null and ends_at>now()) then raise exception 'ACTIVE_RESERVATIONS'; end if;
 update cleaners set archived_at=now(),active=false where id=p_id::uuid;
 elsif p_entity='services' then update services set archived_at=now(),active=false where id=p_id;
 elsif p_entity='bookings' then update bookings set archived_at=now() where id=p_id::uuid and status in ('completed','cancelled','declined','rejected');
 else raise exception 'FORBIDDEN'; end if;
 if not found then raise exception 'INVALID_TRANSITION'; end if;
 insert into audit_events(actor_id,action,entity,entity_id) values(p_actor,'archived',p_entity,p_id);
end $$;
-- Append-only history remains immutable even to authenticated staff clients.
revoke all on function require_super_admin(uuid),profile_complete(uuid),save_address(uuid,jsonb),remove_address(uuid,uuid),manage_staff_role(uuid,uuid,text,boolean),archive_record(uuid,text,text) from public,anon,authenticated;
grant execute on function require_super_admin(uuid),profile_complete(uuid),save_address(uuid,jsonb),remove_address(uuid,uuid),manage_staff_role(uuid,uuid,text,boolean),archive_record(uuid,text,text) to service_role;
commit;
