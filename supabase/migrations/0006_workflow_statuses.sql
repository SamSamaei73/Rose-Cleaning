-- Enum additions are committed before functions and defaults use them.
alter type public.booking_status add value if not exists 'pending_review';
alter type public.booking_status add value if not exists 'contacting_customer';
alter type public.booking_status add value if not exists 'awaiting_customer';
alter type public.booking_status add value if not exists 'in_progress';
alter type public.booking_status add value if not exists 'declined';
