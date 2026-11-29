begin;
create function check_availability(p_draft jsonb,p_quote jsonb,p_exclude uuid default null) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare cfg jsonb; win jsonb; day date; a timestamptz; z timestamptz; ids uuid[]; named uuid; units int; reason text; peak int;
begin
 select config into cfg from operational_settings where id;
 if not coalesce((cfg->>'configured')::boolean,false) then return jsonb_build_object('available',false,'reason','Availability is temporarily unavailable. Please contact Rose.','cleanerIds','[]'::jsonb); end if;
 day := (p_draft->>'date')::date; units := (p_quote->>'teamSize')::int;
 named := nullif(p_draft->>'cleanerId','')::uuid;
 select value into win from jsonb_array_elements(cfg->'windows') where value->>'id'=p_draft->>'windowId';
 if day is null or win is null or units not between 1 and 10 or (p_quote->>'durationMinutes')::int not between 1 and 720 then raise exception 'INVALID_REQUEST'; end if;
 a := (day+(win->>'start')::time) at time zone 'Europe/London';
 z := ((day+(win->>'end')::time) at time zone 'Europe/London')+(p_quote->>'durationMinutes')::int*interval '1 minute';
 if not (cfg->'workingDays' @> to_jsonb(extract(dow from day)::int)) or cfg->'blackoutDates' @> to_jsonb(day::text)
 or a < now()+coalesce((cfg->>'leadHours')::int,0)*interval '1 hour' or day>(now() at time zone 'Europe/London')::date+(cfg->>'horizonDays')::int then
 return jsonb_build_object('available',false,'reason','No Rose team is available on this date. Please choose another day.','cleanerIds','[]'::jsonb); end if;
 select coalesce(array_agg(c.id order by c.id),'{}'::uuid[]) into ids from cleaners c
 where c.active and c.archived_at is null and p_draft->>'serviceId'=any(c.service_ids)
 and exists(select 1 from unnest(c.postcode_prefixes) prefix where upper(replace(p_draft->>'postcode',' ','')) like upper(replace(prefix,' ',''))||'%')
 and exists(select 1 from jsonb_array_elements(coalesce(c.working_hours->extract(dow from day)::int::text,'[]')) h
   where ((day+(h->>'start')::time) at time zone 'Europe/London')<=a-c.buffer_minutes*interval '1 minute'
   and ((day+(h->>'end')::time) at time zone 'Europe/London')>=z+c.buffer_minutes*interval '1 minute')
 and not exists(select 1 from cleaner_exceptions e where e.cleaner_id=c.id and e.starts_at<z+c.buffer_minutes*interval '1 minute' and e.ends_at>a-c.buffer_minutes*interval '1 minute')
 and not exists(select 1 from cleaner_allocations al where al.cleaner_id=c.id and al.released_at is null and al.booking_id is distinct from p_exclude
   and al.starts_at<z+c.buffer_minutes*interval '1 minute' and al.ends_at>a-c.buffer_minutes*interval '1 minute');
 select coalesce(max(load),0) into peak from (select sum(delta) over(order by point,delta rows unbounded preceding) load from (
 select a point,units delta union all select z,-units
 union all select greatest(reserved_start,a),reserved_units from bookings where id is distinct from p_exclude and reserved_start<z and reserved_end>a
 union all select least(reserved_end,z),-reserved_units from bookings where id is distinct from p_exclude and reserved_start<z and reserved_end>a) points) loads;
 reason := case when named is not null and not named=any(ids) then 'Selected cleaner unavailable. Please choose another day or cleaner.'
 when cardinality(ids)<units then 'No cleaners are available for the full team on this date. Please choose another day.'
 when peak>(cfg->>'capacity')::int then 'This time is fully booked. Please choose another window.' else null end;
 return jsonb_build_object('available',reason is null,'reason',reason,'cleanerIds',to_jsonb(ids),'start',a,'end',z);
end $$;

create or replace function reserve_visit(p_booking uuid,p_date date,p_window text,p_quote jsonb) returns void
language plpgsql security definer set search_path=public as $$
declare b bookings; d jsonb; result jsonb; cid uuid; chosen uuid[]; a timestamptz; z timestamptz; units int;
begin
 perform pg_advisory_xact_lock(hashtextextended('rose-operations',0));
 select * into b from bookings where id=p_booking for update;
 if p_quote->>'kind' not in ('approved','demo') or p_quote->>'totalPence' is null then raise exception 'PRICE_UNAPPROVED'; end if;
 d := b.draft||jsonb_build_object('date',p_date,'windowId',p_window);
 if nullif(d->>'cleanerId','') is null and b.cleaner_id is not null then d := d||jsonb_build_object('cleanerId',b.cleaner_id); end if;
 result := check_availability(d,p_quote,p_booking);
 if not (result->>'available')::boolean then
 if result->>'reason' like 'Selected%' then raise exception 'CLEANER_CONFLICT'; end if;
 raise exception 'CAPACITY_CONFLICT'; end if;
 a := (result->>'start')::timestamptz; z := (result->>'end')::timestamptz; units := (p_quote->>'teamSize')::int;
 select array_agg(id) into chosen from (select value::uuid id from jsonb_array_elements_text(result->'cleanerIds') order by (value=nullif(d->>'cleanerId','')) desc nulls last,value limit units) selected;
 update cleaner_allocations set released_at=now() where booking_id=b.id and released_at is null;
 foreach cid in array chosen loop
 insert into cleaner_allocations(booking_id,cleaner_id,starts_at,ends_at)
 select b.id,cid,a-buffer_minutes*interval '1 minute',z+buffer_minutes*interval '1 minute' from cleaners where id=cid;
 end loop;
 update bookings set reserved_start=a,reserved_end=z,reserved_units=units,scheduled_start=a,scheduled_end=a+(p_quote->>'durationMinutes')::int*interval '1 minute',cleaner_id=chosen[1] where id=b.id;
end $$;

create or replace function submit_booking(p_actor uuid,p_key uuid,p_draft jsonb,p_quote jsonb,p_policy uuid) returns bookings
language plpgsql security definer set search_path=public as $$
declare b bookings; p profiles; v text; av jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended('rose-operations',0));
 select * into b from bookings where customer_id=p_actor and idempotency_key=p_key;
 if found then if b.draft is distinct from p_draft then raise exception 'IDEMPOTENCY_CONFLICT'; end if; return b; end if;
 if not profile_complete(p_actor) then raise exception 'PROFILE_INCOMPLETE'; end if;
 select * into p from profiles where id=p_actor;
 if not exists(select 1 from services where id=p_draft->>'serviceId' and active and bookable and archived_at is null) then raise exception 'INVALID_REQUEST'; end if;
 select version into v from pricing_versions where approved or (published and config->>'demo'='true') order by created_at desc,id desc limit 1;
 if coalesce(v,'unapproved')<>p_quote->>'version' then raise exception 'QUOTE_CHANGED'; end if;
 if p_policy is distinct from (select id from policy_versions where approved order by created_at desc limit 1) then raise exception 'POLICY_CHANGED'; end if;
 av := check_availability(p_draft,p_quote);
 if not (av->>'available')::boolean then raise exception 'UNAVAILABLE'; end if;
 insert into bookings(customer_id,customer_name,customer_email,customer_phone,idempotency_key,status,draft,quote,policy_version)
 values(p.id,p.full_name,p.email,p.phone,p_key,'pending_review',p_draft,p_quote,p_policy) returning * into b;
 perform record_booking_event(b.id,p_actor,'Rose will review your request. Your preferred time is subject to confirmation. No payment has been taken.');
 return b;
end $$;
-- Keep the existing preference-only route, with the same mandatory onboarding check.
alter function submit_cleaning_request(uuid,uuid,jsonb) rename to submit_cleaning_request_before_onboarding;
create function submit_cleaning_request(p_actor uuid,p_key uuid,p_draft jsonb) returns bookings language plpgsql security definer set search_path=public as $$
begin
 if not profile_complete(p_actor) then raise exception 'PROFILE_INCOMPLETE'; end if;
 return submit_cleaning_request_before_onboarding(p_actor,p_key,p_draft);
end $$;
revoke execute on function submit_cleaning_request_before_onboarding(uuid,uuid,jsonb) from service_role;

create or replace function transition_booking(p_actor uuid,p_id uuid,p_revision int,p_action text,p_proposal jsonb default null) returns bookings
language plpgsql security definer set search_path=public as $$
declare b bookings; staff boolean; target booking_status; msg text; cfg jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended('rose-operations',0));
 select * into b from bookings where id=p_id for update;
 if not found then raise exception 'NOT_FOUND'; end if;
 staff := exists(select 1 from staff_members where user_id=p_actor and disabled_at is null and not must_change_password);
 if not staff and b.customer_id<>p_actor then raise exception 'FORBIDDEN'; end if;
 if b.revision<>p_revision then return b; end if;
 select config into cfg from operational_settings where id;
 if p_action='cancel' and b.status in ('pending','pending_confirmation','pending_review','contacting_customer','awaiting_customer','alternative_proposed','confirmed') then
 if not staff and b.reserved_start is not null and b.reserved_start<now()+coalesce((cfg->>'cancellationNoticeHours')::int,0)*interval '1 hour' then raise exception 'CANCELLATION_NOTICE'; end if;
 target:='cancelled'; msg:='The request was cancelled.';
 elsif p_action='accept' and b.customer_id=p_actor and b.status in ('alternative_proposed','awaiting_customer') and b.proposal is not null then
 perform reserve_visit(b.id,(b.proposal->>'date')::date,b.proposal->>'windowId',b.proposal->'quote');
 b.draft:=b.draft||jsonb_build_object('date',b.proposal->>'date','windowId',b.proposal->>'windowId'); b.quote:=b.proposal->'quote'; b.proposal:=null;
 target:='confirmed'; msg:='You accepted the proposed appointment and quotation.';
 elsif staff and p_action='confirm' and b.status in ('pending','pending_confirmation','pending_review','contacting_customer') then
 perform reserve_visit(b.id,(b.draft->>'date')::date,b.draft->>'windowId',b.quote); target:='confirmed'; msg:='Rose confirmed your appointment.';
 elsif staff and p_action='contact' and b.status in ('pending','pending_confirmation','pending_review','contacting_customer') then
 target:='contacting_customer'; msg:=coalesce(nullif(p_proposal->>'message',''),'Rose recorded a contact attempt.');
 elsif staff and p_action='await_response' and b.status='contacting_customer' then target:='awaiting_customer'; msg:='Rose is waiting for your response.';
 elsif staff and p_action='resume_review' and b.status='awaiting_customer' and b.proposal is null then target:='pending_review'; msg:='Rose resumed reviewing your request.';
 elsif staff and p_action='propose' and b.status in ('pending','pending_confirmation','pending_review','contacting_customer','awaiting_customer','alternative_proposed','confirmed') then
 if p_proposal is null or p_proposal->>'date' is null then raise exception 'INVALID_REQUEST'; end if;
 b.proposal:=p_proposal; target:='awaiting_customer'; msg:='Please review the proposed appointment and full price. An existing reservation is retained until acceptance or cancellation.';
 elsif staff and p_action='reject' and b.status in ('pending','pending_confirmation','pending_review','contacting_customer','awaiting_customer','alternative_proposed') then target:='declined'; msg:='Rose is unable to fulfil this request.';
 elsif staff and p_action='start' and b.status='confirmed' then target:='in_progress'; msg:='Rose recorded that cleaning has started.';
 elsif staff and p_action='complete' and b.status='in_progress' then target:='completed'; msg:='Rose recorded that cleaning is complete.';
 else raise exception 'INVALID_TRANSITION'; end if;
 update bookings set status=target,draft=b.draft,quote=b.quote,proposal=b.proposal,revision=revision+1,updated_at=now(),
 actual_started_at=case when target='in_progress' then now() else actual_started_at end,
 actual_completed_at=case when target='completed' then now() else actual_completed_at end,
 reserved_start=case when target in ('cancelled','declined','completed') then null else reserved_start end,
 reserved_end=case when target in ('cancelled','declined','completed') then null else reserved_end end,
 reserved_units=case when target in ('cancelled','declined','completed') then null else reserved_units end where id=b.id returning * into b;
 if target in ('cancelled','declined','completed') then update cleaner_allocations set released_at=now() where booking_id=b.id and released_at is null; end if;
 perform record_booking_event(b.id,p_actor,msg);
 insert into audit_events(actor_id,action,entity,entity_id) values(p_actor,p_action,'bookings',b.id::text);
 return b;
end $$;
create or replace function assign_cleaner(p_actor uuid,p_booking uuid,p_cleaner uuid) returns void language plpgsql security definer set search_path=public as $$
declare b bookings;
begin
 perform require_staff(p_actor); perform pg_advisory_xact_lock(hashtextextended('rose-operations',0));
 select * into b from bookings where id=p_booking for update;
 if not found then raise exception 'NOT_FOUND'; end if;
 if b.status in ('in_progress','completed','cancelled','declined','rejected') then raise exception 'INVALID_TRANSITION'; end if;
 if nullif(b.draft->>'cleanerId','') is not null and b.draft->>'cleanerId' is distinct from p_cleaner::text then raise exception 'NAMED_CLEANER_REQUIRED'; end if;
 if p_cleaner is not null and not exists(select 1 from cleaners where id=p_cleaner and active and archived_at is null) then raise exception 'INVALID_CLEANER'; end if;
 update bookings set cleaner_id=p_cleaner where id=b.id;
 if b.reserved_start is not null then perform reserve_visit(b.id,(b.draft->>'date')::date,b.draft->>'windowId',b.quote); end if;
 insert into internal_notes(booking_id,actor_id,body) values(b.id,p_actor,'Cleaner assignment reviewed.');
 insert into audit_events(actor_id,action,entity,entity_id) values(p_actor,'assigned','bookings',b.id::text);
end $$;

create or replace function record_booking_event(p_booking uuid,p_actor uuid,p_message text) returns void language plpgsql security definer set search_path=public as $$
declare b bookings; event text; title text;
begin
 select * into b from bookings where id=p_booking;
 insert into booking_events(booking_id,actor_id,status,message) values(b.id,p_actor,b.status,p_message);
 event:=case when b.status in ('pending','pending_confirmation','pending_review') then 'request_received' when b.status='confirmed' then 'booking_confirmed' when b.status='cancelled' then 'booking_cancelled' else 'booking_changed' end;
 title:=case when b.status in ('pending','pending_confirmation','pending_review') then 'Rose has received your request' when b.status='confirmed' then 'Your Rose booking is confirmed' when b.status='in_progress' then 'Your cleaning is in progress' when b.status='completed' then 'Your cleaning is complete' else 'An update from Rose' end;
 insert into notifications(event_key,event_type,recipient,subject,body) values(b.id::text||':'||b.revision,event,b.customer_email,title,p_message||E'\n\nSign in to view your request: '||left(b.id::text,8)) on conflict(event_key) do nothing;
end $$;
revoke all on function check_availability(jsonb,jsonb,uuid),submit_cleaning_request(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function check_availability(jsonb,jsonb,uuid),submit_cleaning_request(uuid,uuid,jsonb) to service_role;
commit;
