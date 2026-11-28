begin;
create function respond_complaint(p_actor uuid,p_booking uuid,p_id uuid,p_body text,p_status text) returns void language plpgsql security definer set search_path=public as $$
begin
 perform require_staff(p_actor);
 update complaints set status=p_status,updated_at=now() where id=p_id and booking_id=p_booking;
 if not found then raise exception 'NOT_FOUND'; end if;
 insert into complaint_responses(complaint_id,actor_id,body) values(p_id,p_actor,p_body);
 insert into audit_events(actor_id,action,entity,entity_id) values(p_actor,'complaint response: '||p_status,'complaints',p_id::text);
end $$;
revoke all on function respond_complaint(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function respond_complaint(uuid,uuid,uuid,text,text) to service_role;
commit;
