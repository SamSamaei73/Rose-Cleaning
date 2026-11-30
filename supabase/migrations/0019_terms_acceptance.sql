-- Published Terms & Conditions versions and durable registration acceptance.
-- Signup acceptance is separate from the policy_versions acknowledgement kept
-- on each booking, so historical booking terms are never replaced.
begin;
create table terms_versions (
 version text primary key check(version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(-[a-z0-9]+)?$'),
 content_sha256 text not null check(content_sha256 ~ '^[0-9a-f]{64}$'),
 effective_on date not null,
 published_on date not null,
 is_current boolean not null default false,
 created_at timestamptz not null default now()
);
create unique index terms_versions_one_current on terms_versions(is_current) where is_current;
alter table terms_versions enable row level security;
create policy terms_versions_read on terms_versions for select to anon,authenticated using(true);
revoke all on terms_versions from public,anon,authenticated;
grant select on terms_versions to anon,authenticated;

create table terms_acceptances (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references profiles(id) on delete cascade,
 terms_version text not null references terms_versions(version),
 content_sha256 text not null check(content_sha256 ~ '^[0-9a-f]{64}$'),
 accepted_at timestamptz not null default now(),
 flow text not null check(flow in ('email_signup','google_signup','onboarding')),
 unique(user_id,terms_version)
);
create index terms_acceptances_user on terms_acceptances(user_id,accepted_at desc);
alter table terms_acceptances enable row level security;
create policy terms_acceptances_own_read on terms_acceptances for select to authenticated using(user_id=auth.uid() or is_staff());
revoke all on terms_acceptances from public,anon,authenticated;
grant select on terms_acceptances to authenticated;

-- Acceptance history is evidence: it can be removed only with the account.
create function terms_acceptance_immutable() returns trigger language plpgsql set search_path=public as $$
begin raise exception 'TERMS_ACCEPTANCE_IMMUTABLE'; end $$;
create trigger terms_acceptances_no_update before update on terms_acceptances for each row execute function terms_acceptance_immutable();
create trigger terms_versions_no_rewrite before update of version,content_sha256,effective_on,published_on on terms_versions for each row execute function terms_acceptance_immutable();

-- The server passes the version the customer saw; the database resolves the
-- current version and its content hash, and generates the timestamp itself.
create function record_terms_acceptance(p_actor uuid,p_version text,p_flow text) returns timestamptz language plpgsql security definer set search_path=public as $$
declare current_row terms_versions; stamp timestamptz;
begin
 select * into current_row from terms_versions where is_current;
 if not found or p_version is distinct from current_row.version then raise exception 'TERMS_VERSION_STALE'; end if;
 if not exists(select 1 from profiles where id=p_actor) then raise exception 'NOT_FOUND'; end if;
 insert into terms_acceptances(user_id,terms_version,content_sha256,flow)
 values(p_actor,current_row.version,current_row.content_sha256,p_flow)
 on conflict(user_id,terms_version) do nothing
 returning accepted_at into stamp;
 if stamp is null then select accepted_at into stamp from terms_acceptances where user_id=p_actor and terms_version=current_row.version; end if;
 return stamp;
end $$;
create function has_accepted_terms(p_actor uuid) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from terms_acceptances where user_id=p_actor)
$$;

-- Customers cannot use protected booking features until they have accepted
-- the Terms through a real acceptance event. Existing customers are prompted
-- during profile completion; no acceptance is backfilled.
create or replace function profile_complete(p_actor uuid) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from profiles p where p.id=p_actor and length(trim(p.full_name))>=2
 and length(regexp_replace(p.phone,'[^0-9]','','g')) between 7 and 15
 and exists(select 1 from addresses a where a.customer_id=p.id and a.is_default and length(trim(a.line1))>=3 and length(trim(a.city))>=2
 and a.postcode ~ '^(GIR 0AA|[A-Z]{1,2}[0-9][A-Z0-9]? [0-9][A-Z]{2})$'))
 and has_accepted_terms(p_actor)
$$;

revoke all on function record_terms_acceptance(uuid,text,text),has_accepted_terms(uuid),profile_complete(uuid),terms_acceptance_immutable() from public,anon,authenticated;
grant execute on function record_terms_acceptance(uuid,text,text),has_accepted_terms(uuid),profile_complete(uuid) to service_role;

insert into terms_versions(version,content_sha256,effective_on,published_on,is_current)
values('2026-11-11','9086ef6c33e1bd748850e44b45f9b441fce7d8d740ba565f452c4eaf7fff3a03','2026-11-11','2026-11-30',true);
commit;
