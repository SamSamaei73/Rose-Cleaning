begin;
-- Operational inbox is separate from the existing transactional email delivery outbox.
create table staff_alerts (
 id uuid primary key default gen_random_uuid(),event_key text unique not null,
 kind text not null,title text not null check(length(title)<=200),href text not null check(href like '/admin%'),
 actor_id uuid references profiles(id),created_at timestamptz not null default now()
);
create table staff_alert_reads (
 alert_id uuid not null references staff_alerts(id),staff_id uuid not null references staff_members(user_id),read_at timestamptz not null default now(),primary key(alert_id,staff_id)
);
create index staff_alerts_recent on staff_alerts(created_at desc,id desc);
alter table staff_alerts enable row level security;alter table staff_alert_reads enable row level security;
revoke all on staff_alerts,staff_alert_reads from anon,authenticated;
grant select on staff_alerts,staff_alert_reads to authenticated;
create policy alerts_staff on staff_alerts for select to authenticated using(is_staff());
create policy alert_reads_own on staff_alert_reads for select to authenticated using(is_staff() and staff_id=auth.uid());
create function emit_staff_alert() returns trigger language plpgsql security definer set search_path=public as $$
declare title text; link text; actor uuid; event text;
begin
 if tg_table_name='booking_events' then
 title:=case when new.status in ('pending','pending_confirmation','pending_review') then 'Booking request awaiting review' when new.status='confirmed' then 'Booking confirmed' when new.status='completed' then 'Cleaning completed' when new.status='cancelled' then 'Booking cancelled' else 'Booking updated' end;
 link:='/admin/bookings/'||new.booking_id;actor:=new.actor_id;event:='booking-event:'||new.id;
 elsif tg_table_name='support_messages' then
 if new.sender_kind='staff' then return new; end if;
 title:=case when new.sender_kind='guest' then 'New guest message' else 'New customer message' end;link:='/admin/support?conversation='||new.conversation_id;actor:=new.sender_id;event:='support-message:'||new.id;
 elsif tg_table_name='complaints' then
 title:='New customer complaint';link:='/admin/bookings/'||new.booking_id;actor:=new.customer_id;event:='complaint:'||new.id;
 elsif tg_table_name='account_requests' then
 title:='Customer account deletion request';link:='/admin/settings';actor:=new.customer_id;event:='account-request:'||new.id;
 else return new;end if;
 insert into staff_alerts(event_key,kind,title,href,actor_id) values(event,tg_table_name,title,link,actor) on conflict(event_key) do nothing;
 return new;
end $$;
create trigger staff_booking_alert after insert on booking_events for each row execute function emit_staff_alert();
create trigger staff_message_alert after insert on support_messages for each row execute function emit_staff_alert();
create trigger staff_complaint_alert after insert on complaints for each row execute function emit_staff_alert();
create trigger staff_account_alert after insert on account_requests for each row execute function emit_staff_alert();
-- Existing actionable requests, not fabricated activity or historical completed jobs.
insert into staff_alerts(event_key,kind,title,href,actor_id,created_at)
 select 'existing-request:'||id,'booking_events','Booking request awaiting review','/admin/bookings/'||id,customer_id,created_at from bookings where status in ('pending_review','pending','pending_confirmation','contacting_customer','awaiting_customer');
create function staff_alert_feed(p_actor uuid,p_page int default 0) returns jsonb language plpgsql security definer set search_path=public as $$
begin
 perform require_staff(p_actor);if p_page not between 0 and 10000 then raise exception 'INVALID_REQUEST';end if;
 return jsonb_build_object('asOf',now(),'unread',(select count(*) from staff_alerts a where a.actor_id is distinct from p_actor and not exists(select 1 from staff_alert_reads r where r.alert_id=a.id and r.staff_id=p_actor)),
 'total',(select count(*) from staff_alerts where actor_id is distinct from p_actor),
 'items',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (select a.id,a.title,a.href,a.created_at,exists(select 1 from staff_alert_reads r where r.alert_id=a.id and r.staff_id=p_actor) is_read from staff_alerts a where a.actor_id is distinct from p_actor order by a.created_at desc,a.id desc limit 20 offset p_page*20)t));
end $$;
create function read_staff_alerts(p_actor uuid,p_id uuid default null,p_before timestamptz default null) returns void language plpgsql security definer set search_path=public as $$
begin
 perform require_staff(p_actor);
 if p_id is null and p_before is null then raise exception 'INVALID_REQUEST'; end if;
 insert into staff_alert_reads(alert_id,staff_id) select id,p_actor from staff_alerts where actor_id is distinct from p_actor and ((p_id is not null and id=p_id) or (p_id is null and created_at<=least(p_before,now()))) on conflict do nothing;
end $$;
revoke all on function emit_staff_alert(),staff_alert_feed(uuid,int),read_staff_alerts(uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function staff_alert_feed(uuid,int),read_staff_alerts(uuid,uuid,timestamptz) to service_role;
commit;
