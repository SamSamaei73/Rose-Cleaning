begin;
alter table cleaners add column status text not null default 'onboarding' check(status in ('active','onboarding','inactive'));
update cleaners set status=case when active then 'active' else 'inactive' end;
create table cleaner_details (
 cleaner_id uuid primary key references cleaners(id), phone text not null default '' check(length(phone)<=30),
 email text not null default '' check(length(email)<=254), address text not null default '' check(length(address)<=1000),
 operational_notes text not null default '' check(length(operational_notes)<=3000),
 employment_arrangement text not null default 'unconfirmed' check(employment_arrangement in ('unconfirmed','employee','self_employed','agency')),
 updated_by uuid not null references profiles(id),updated_at timestamptz not null default now()
);
create function is_super_admin() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from staff_members where user_id=auth.uid() and role='super_admin' and disabled_at is null and not must_change_password)
$$;
create table cleaner_documents (
 id uuid primary key default gen_random_uuid(),cleaner_id uuid not null references cleaners(id),
 label text not null check(length(label) between 2 and 150), object_path text unique not null,
 mime_type text not null check(mime_type in ('application/pdf','image/webp')),size_bytes int not null check(size_bytes between 1 and 5242880),
 uploaded_by uuid not null references profiles(id),created_at timestamptz not null default now()
);
create table cleaner_checks (
 id uuid primary key default gen_random_uuid(),cleaner_id uuid not null references cleaners(id),
 kind text not null check(length(kind) between 3 and 150),
 outcome text not null check(outcome in ('recorded','follow_up_required','not_applicable')),
 checked_on date not null,follow_up_on date,
 note text not null check(length(note) between 5 and 2000),actor_id uuid not null references profiles(id),created_at timestamptz not null default now()
);
alter table cleaner_details enable row level security;
alter table cleaner_documents enable row level security;
alter table cleaner_checks enable row level security;
revoke all on cleaner_details,cleaner_documents,cleaner_checks from anon,authenticated;
grant select on cleaner_details,cleaner_documents,cleaner_checks to authenticated;
create policy cleaner_details_staff on cleaner_details for select to authenticated using(is_staff());
create policy cleaner_documents_restricted on cleaner_documents for select to authenticated using(is_super_admin());
create policy cleaner_checks_restricted on cleaner_checks for select to authenticated using(is_super_admin());
-- Preserve the existing scheduling source and its active-reservation guards.
alter function save_cleaner(uuid,jsonb) rename to save_cleaner_schedule;
revoke all on function save_cleaner_schedule(uuid,jsonb) from public,anon,authenticated,service_role;
create function save_cleaner(p_actor uuid,p_value jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare cid uuid; state text:=coalesce(p_value->>'status',case when (p_value->>'active')::boolean then 'active' else 'inactive' end);
begin
 perform require_staff(p_actor);
 if state not in ('active','onboarding','inactive') then raise exception 'INVALID_REQUEST'; end if;
 cid:=save_cleaner_schedule(p_actor,p_value||jsonb_build_object('active',state='active'));
 update cleaners set status=state where id=cid;
 insert into cleaner_details(cleaner_id,phone,email,address,operational_notes,employment_arrangement,updated_by)
 values(cid,coalesce(p_value->>'phone',''),coalesce(p_value->>'email',''),coalesce(p_value->>'address',''),coalesce(p_value->>'operational_notes',''),coalesce(p_value->>'employment_arrangement','unconfirmed'),p_actor)
 on conflict(cleaner_id) do update set phone=excluded.phone,email=excluded.email,address=excluded.address,operational_notes=excluded.operational_notes,employment_arrangement=excluded.employment_arrangement,updated_by=p_actor,updated_at=now();
 return cid;
end $$;
create function record_cleaner_check(p_actor uuid,p_value jsonb) returns void language plpgsql security definer set search_path=public as $$
begin
 perform require_super_admin(p_actor);
 if (p_value->>'checked_on')::date>(now() at time zone 'Europe/London')::date then raise exception 'INVALID_REQUEST'; end if;
 insert into cleaner_checks(cleaner_id,kind,outcome,checked_on,follow_up_on,note,actor_id) values((p_value->>'cleaner_id')::uuid,p_value->>'kind',p_value->>'outcome',(p_value->>'checked_on')::date,nullif(p_value->>'follow_up_on','')::date,p_value->>'note',p_actor);
 insert into audit_events(actor_id,action,entity,entity_id) values(p_actor,'check recorded','cleaners',p_value->>'cleaner_id');
end $$;
revoke all on function save_cleaner(uuid,jsonb),record_cleaner_check(uuid,jsonb) from public,anon,authenticated;
grant execute on function save_cleaner(uuid,jsonb),record_cleaner_check(uuid,jsonb) to service_role;
create function record_cleaner_document(p_actor uuid,p_id uuid,p_cleaner uuid,p_label text,p_path text,p_mime text,p_size int) returns void language plpgsql security definer set search_path=public as $$
begin
 perform require_super_admin(p_actor);
 insert into cleaner_documents(id,cleaner_id,label,object_path,mime_type,size_bytes,uploaded_by) values(p_id,p_cleaner,p_label,p_path,p_mime,p_size,p_actor);
 insert into audit_events(actor_id,action,entity,entity_id) values(p_actor,'document stored','cleaners',p_cleaner::text);
end $$;
revoke all on function record_cleaner_document(uuid,uuid,uuid,text,text,text,int) from public,anon,authenticated;
grant execute on function record_cleaner_document(uuid,uuid,uuid,text,text,text,int) to service_role;
-- No public URLs and no direct client upload grants. All document access is super-admin only.
do $$ begin if to_regclass('storage.buckets') is not null then
 insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('cleaner-private','cleaner-private',false,5242880,array['application/pdf','image/webp']) on conflict(id) do nothing;
 execute $p$create policy rose_cleaner_document_read on storage.objects for select to authenticated using(bucket_id='cleaner-private' and public.is_super_admin() and exists(select 1 from public.cleaner_documents d where d.object_path=name))$p$;
end if; end $$;
commit;
