begin;
create table guest_support_sessions(id uuid primary key default gen_random_uuid(),token_hash text unique not null,expires_at timestamptz not null,created_at timestamptz not null default now());
create table support_conversations(id uuid primary key default gen_random_uuid(),customer_id uuid references profiles(id),guest_session_id uuid references guest_support_sessions(id),booking_id uuid references bookings(id),reply_email text,subject text not null default 'Rose support' check(length(subject)<=150),status text not null default 'open' check(status in ('open','closed')),assigned_to uuid references staff_members(user_id),customer_read_at timestamptz not null default now(),staff_read_at timestamptz not null default now(),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),check((customer_id is null)<>(guest_session_id is null)));
create index support_conversations_customer on support_conversations(customer_id,updated_at desc);
create table support_participants(id uuid primary key default gen_random_uuid(),conversation_id uuid not null references support_conversations(id),user_id uuid references profiles(id),guest_session_id uuid references guest_support_sessions(id),created_at timestamptz not null default now(),check((user_id is null)<>(guest_session_id is null)));
create table support_messages(id uuid primary key default gen_random_uuid(),conversation_id uuid not null references support_conversations(id),sender_id uuid references profiles(id),sender_kind text not null check(sender_kind in ('customer','guest','staff')),body text not null check(length(body) between 1 and 3000),idempotency_key uuid not null,created_at timestamptz not null default now(),unique(conversation_id,idempotency_key));
create index support_messages_conversation on support_messages(conversation_id,created_at);
create table support_presence(user_id uuid primary key references staff_members(user_id),expires_at timestamptz not null);
do $$ declare t text; begin foreach t in array array['guest_support_sessions','support_conversations','support_participants','support_messages','support_presence'] loop
 execute format('alter table %I enable row level security',t); execute format('grant all on %I to service_role',t); end loop; end $$;
grant select on support_conversations,support_participants,support_messages,support_presence to authenticated;
create policy conversations_read on support_conversations for select to authenticated using(customer_id=auth.uid() or is_staff());
create policy participants_read on support_participants for select to authenticated using(is_staff() or exists(select 1 from support_conversations where id=conversation_id and customer_id=auth.uid()));
create policy messages_read on support_messages for select to authenticated using(is_staff() or exists(select 1 from support_conversations where id=conversation_id and customer_id=auth.uid()));
create policy presence_staff on support_presence for select to authenticated using(is_staff());
create function send_support_message(p_actor uuid,p_guest_hash text,p_conversation uuid,p_key uuid,p_body text) returns support_messages language plpgsql security definer set search_path=public as $$
declare c support_conversations; m support_messages; staff boolean;
begin
 select * into c from support_conversations where id=p_conversation for update;
 if not found then raise exception 'NOT_FOUND'; end if;
 staff:=exists(select 1 from staff_members where user_id=p_actor and disabled_at is null and not must_change_password);
 if not staff and not coalesce(c.customer_id=p_actor,false) and not exists(select 1 from guest_support_sessions where id=c.guest_session_id and token_hash=p_guest_hash and expires_at>now()) then raise exception 'FORBIDDEN'; end if;
 select * into m from support_messages where conversation_id=c.id and idempotency_key=p_key;
 if found then if m.body<>p_body then raise exception 'IDEMPOTENCY_CONFLICT'; end if; return m; end if;
 if c.status='closed' then raise exception 'CONVERSATION_CLOSED'; end if;
 insert into support_messages(conversation_id,sender_id,sender_kind,body,idempotency_key) values(c.id,p_actor,case when staff then 'staff' when p_actor is not null then 'customer' else 'guest' end,p_body,p_key) returning * into m;
 update support_conversations set updated_at=now() where id=c.id;
 if staff and coalesce(c.reply_email,(select email from profiles where id=c.customer_id)) is not null then
 insert into notifications(event_key,event_type,recipient,subject,body) values('support:'||m.id,'booking_changed',coalesce(c.reply_email,(select email from profiles where id=c.customer_id)),'A reply from Rose support','Rose has replied to your support conversation. Return to the same browser or sign in to read it.');
 end if;
 return m;
end $$;
revoke all on function send_support_message(uuid,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function send_support_message(uuid,text,uuid,uuid,text) to service_role;

-- Supabase owns these schemas. Standalone PostgreSQL tests exercise the application
-- policies separately; the connected suite also verifies the actual Storage API.
do $$ begin if to_regclass('storage.buckets') is not null then
 insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('booking-private','booking-private',false,5242880,array['image/jpeg','image/png','image/webp']) on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
 execute $policy$create policy rose_private_read on storage.objects for select to authenticated using(bucket_id='booking-private' and exists(select 1 from public.private_attachments a where a.object_path=name and (a.customer_id=auth.uid() or public.is_staff())))$policy$;
 -- Uploads go through the validated server route; no direct client write policy.
 end if; end $$;
create function broadcast_support_change() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
 perform realtime.send(jsonb_build_object('id',new.id),'message','support:'||new.conversation_id,true);
 end if;
 return new;
end $$;
create trigger support_broadcast after insert on support_messages for each row execute function broadcast_support_change();
revoke all on function broadcast_support_change() from public,anon,authenticated;
do $$ begin if to_regclass('realtime.messages') is not null then
 execute $policy$create policy rose_support_channel_read on realtime.messages for select to authenticated using(extension='broadcast' and exists(select 1 from public.support_conversations c where 'support:'||c.id=realtime.topic() and (c.customer_id=auth.uid() or public.is_staff())))$policy$;
 end if; end $$;
commit;
