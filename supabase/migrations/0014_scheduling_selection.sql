begin;
-- Public selection only exposes approved identities. Reassignment checks every
-- scheduling constraint, including pending requests and team requirements.
create or replace function check_availability(p_draft jsonb,p_quote jsonb,p_exclude uuid default null) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare cfg jsonb; win jsonb; day date; a timestamptz; z timestamptz; ids uuid[]; named uuid; units int; reason text; peak int;
begin
 select config into cfg from operational_settings where id;
 if not coalesce((cfg->>'configured')::boolean,false) then return jsonb_build_object('available',false,'reason','Availability is temporarily unavailable. Please contact Rose.','cleanerIds','[]'::jsonb); end if;
 day := (p_draft->>'date')::date; units := (p_quote->>'teamSize')::int;
 named := nullif(p_draft->>'cleanerId','')::uuid;
 if p_exclude is null and named is not null and not exists(select 1 from cleaners where id=named and public_visible and active and archived_at is null) then raise exception 'INVALID_CLEANER'; end if;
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
 when peak>(cfg->>'capacity')::int then 'This time is fully booked. Please choose another window.'
 when cardinality(ids)<units then 'No cleaners are available for the full team on this date. Please choose another day.' else null end;
 return jsonb_build_object('available',reason is null,'reason',reason,'cleanerIds',to_jsonb(ids),'start',a,'end',z);
end $$;

create or replace function assign_cleaner(p_actor uuid,p_booking uuid,p_cleaner uuid) returns void language plpgsql security definer set search_path=public as $$
declare b bookings; av jsonb;
begin
 perform require_staff(p_actor); perform pg_advisory_xact_lock(hashtextextended('rose-operations',0));
 select * into b from bookings where id=p_booking for update;
 if not found then raise exception 'NOT_FOUND'; end if;
 if b.status in ('in_progress','completed','cancelled','declined','rejected') then raise exception 'INVALID_TRANSITION'; end if;
 if nullif(b.draft->>'cleanerId','') is not null and b.draft->>'cleanerId' is distinct from p_cleaner::text then raise exception 'NAMED_CLEANER_REQUIRED'; end if;
 if p_cleaner is not null and not exists(select 1 from cleaners where id=p_cleaner and active and archived_at is null) then raise exception 'INVALID_CLEANER'; end if;
 av := check_availability(b.draft||jsonb_build_object('cleanerId',p_cleaner),b.quote,b.id);
 if not (av->>'available')::boolean then raise exception 'CLEANER_CONFLICT'; end if;
 update bookings set cleaner_id=p_cleaner where id=b.id;
 if b.reserved_start is not null then perform reserve_visit(b.id,(b.draft->>'date')::date,b.draft->>'windowId',b.quote); end if;
 insert into internal_notes(booking_id,actor_id,body) values(b.id,p_actor,'Cleaner assignment reviewed.');
 insert into audit_events(actor_id,action,entity,entity_id) values(p_actor,'assigned','bookings',b.id::text);
end $$;

commit;
