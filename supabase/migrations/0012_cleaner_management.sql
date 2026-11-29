begin;
create function save_cleaner(p_actor uuid,p_value jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare cid uuid:=coalesce((p_value->>'id')::uuid,gen_random_uuid()); c cleaners;
begin
 perform require_staff(p_actor); perform pg_advisory_xact_lock(hashtextextended('rose-operations',0));
 select * into c from cleaners where id=cid for update;
 if c.archived_at is not null then raise exception 'FORBIDDEN'; end if;
 if c.id is not null and (to_jsonb(c.service_ids) is distinct from p_value->'service_ids' or to_jsonb(c.postcode_prefixes) is distinct from p_value->'postcode_prefixes' or c.working_hours is distinct from p_value->'working_hours' or c.buffer_minutes is distinct from (p_value->>'buffer_minutes')::int or c.active is distinct from (p_value->>'active')::boolean)
 and exists(select 1 from cleaner_allocations where cleaner_id=cid and released_at is null and ends_at>now()) then raise exception 'ACTIVE_RESERVATIONS'; end if;
 if exists(select 1 from jsonb_array_elements_text(p_value->'service_ids') x where not exists(select 1 from services where id=x and kind='service')) then raise exception 'INVALID_REQUEST'; end if;
 insert into cleaners(id,name,display_name,active,public_visible,photo_path,service_ids,postcode_prefixes,working_hours,buffer_minutes)
 values(cid,p_value->>'name',p_value->>'display_name',(p_value->>'active')::boolean,(p_value->>'public_visible')::boolean,p_value->>'photo_path',array(select jsonb_array_elements_text(p_value->'service_ids')),array(select jsonb_array_elements_text(p_value->'postcode_prefixes')),p_value->'working_hours',(p_value->>'buffer_minutes')::int)
 on conflict(id) do update set name=excluded.name,display_name=excluded.display_name,active=excluded.active,public_visible=excluded.public_visible,photo_path=excluded.photo_path,service_ids=excluded.service_ids,postcode_prefixes=excluded.postcode_prefixes,working_hours=excluded.working_hours,buffer_minutes=excluded.buffer_minutes;
 insert into audit_events(actor_id,action,entity,entity_id) values(p_actor,'cleaner saved','cleaners',cid::text); return cid;
end $$;
create function save_cleaner_exception(p_actor uuid,p_cleaner uuid,p_start timestamptz,p_end timestamptz,p_reason text) returns void language plpgsql security definer set search_path=public as $$
begin
 perform require_staff(p_actor); perform pg_advisory_xact_lock(hashtextextended('rose-operations',0));
 if exists(select 1 from cleaner_allocations where cleaner_id=p_cleaner and released_at is null and starts_at<p_end and ends_at>p_start) then raise exception 'ACTIVE_RESERVATIONS'; end if;
 insert into cleaner_exceptions(cleaner_id,starts_at,ends_at,reason,created_by) values(p_cleaner,p_start,p_end,p_reason,p_actor);
 insert into audit_events(actor_id,action,entity,entity_id) values(p_actor,'unavailable period added','cleaners',p_cleaner::text);
end $$;
revoke all on function save_cleaner(uuid,jsonb),save_cleaner_exception(uuid,uuid,timestamptz,timestamptz,text) from public,anon,authenticated;
grant execute on function save_cleaner(uuid,jsonb),save_cleaner_exception(uuid,uuid,timestamptz,timestamptz,text) to service_role;
commit;
