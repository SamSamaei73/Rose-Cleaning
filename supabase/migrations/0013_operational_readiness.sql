begin;
create function unread_support_count(p_actor uuid,p_staff boolean default false) returns bigint language plpgsql stable security definer set search_path=public as $$
begin
 if p_staff then perform require_staff(p_actor); end if;
 return (select count(*) from support_messages m join support_conversations c on c.id=m.conversation_id where
 (p_staff and m.sender_kind<>'staff' and m.created_at>c.staff_read_at) or
 (not p_staff and c.customer_id=p_actor and m.sender_kind='staff' and m.created_at>c.customer_read_at));
end $$;
revoke all on function unread_support_count(uuid,boolean) from public,anon,authenticated;
grant execute on function unread_support_count(uuid,boolean) to service_role;
-- Database-side checks protect invariants even when called from another trusted
-- server integration. They do not expose additional client write grants.
create function validate_feedback_owner() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if not exists(select 1 from bookings where id=new.booking_id and customer_id=new.customer_id and status='completed') then raise exception 'FORBIDDEN'; end if;
 return new;
end $$;
create trigger feedback_owner before insert on booking_feedback for each row execute function validate_feedback_owner();
create function validate_booking_record_owner() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if not exists(select 1 from bookings where id=new.booking_id and customer_id=new.customer_id) then raise exception 'FORBIDDEN'; end if;
 return new;
end $$;
create trigger complaint_owner before insert on complaints for each row execute function validate_booking_record_owner();
create trigger attachment_owner before insert on private_attachments for each row execute function validate_booking_record_owner();
create trigger access_owner before insert or update on property_access for each row execute function validate_booking_record_owner();
revoke all on function validate_feedback_owner(),validate_booking_record_owner() from public,anon,authenticated;
-- Existing core services are enabled explicitly; poster/specialist services remain quote-only.
update services set bookable=true,form_config=jsonb_build_object('propertyTypes','["flat","house","other"]'::jsonb,'extras','["oven","fridge","windows"]'::jsonb,'frequencies',case when id='regular' then '["weekly","fortnightly","monthly"]'::jsonb else '[]'::jsonb end,'minHours',2,'maxHours',8,'allowHours',id in ('regular','one-off')) where id in ('regular','one-off','deep','end-of-tenancy') and form_config='{}';
commit;
