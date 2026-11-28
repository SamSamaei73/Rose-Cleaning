begin;
create function complete_profile(p_actor uuid,p_profile jsonb,p_address jsonb) returns void language plpgsql security definer set search_path=public as $$
begin
 update profiles set full_name=p_profile->>'full_name',phone=p_profile->>'phone' where id=p_actor;
 if not found then raise exception 'UNAUTHENTICATED'; end if;
 perform save_address(p_actor,p_address||'{"is_default":true}');
 if not profile_complete(p_actor) then raise exception 'PROFILE_INCOMPLETE'; end if;
end $$;
-- Preserve append-only pricing versions, with explicit sample publication.
alter function save_staff_settings(uuid,text,jsonb) rename to save_staff_settings_original;
create function save_staff_settings(p_actor uuid,p_kind text,p_value jsonb) returns void language plpgsql security definer set search_path=public as $$
begin
 perform require_staff(p_actor);
 perform save_staff_settings_original(p_actor,p_kind,p_value);
 if p_kind='pricing' then update pricing_versions set published=coalesce((p_value->>'demo')::boolean,false) where version=p_value->>'version'; end if;
 if p_kind='service' then update services set bookable=coalesce((p_value->>'bookable')::boolean,bookable),form_config=coalesce(p_value->'form_config',form_config) where id=p_value->>'id'; end if;
 insert into audit_events(actor_id,action,entity,entity_id) values(p_actor,'settings saved',p_kind,coalesce(p_value->>'id',p_value->>'version'));
end $$;
revoke all on function complete_profile(uuid,jsonb,jsonb),save_staff_settings(uuid,text,jsonb),save_staff_settings_original(uuid,text,jsonb) from public,anon,authenticated;
revoke execute on function save_staff_settings_original(uuid,text,jsonb) from service_role;
grant execute on function complete_profile(uuid,jsonb,jsonb),save_staff_settings(uuid,text,jsonb) to service_role;
commit;
