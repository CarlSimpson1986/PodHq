-- Found 2026-12-13 (launch-readiness audit): 0046 moved cancel_booking()'s
-- refund cut-off from 2 to 3 hours (the real GymFlow policy), but 0064
-- (network credit) re-declared the whole function from an older copy that
-- still said '2 hours', silently undoing it. Since then members cancelling
-- 2-3 hours out were refunded while podhq-client told them they would lose
-- the credit (bookings-view.tsx, notifications/templates.ts both say 3h).
--
-- Body is 0064's verbatim except the interval. Any future migration that
-- re-declares cancel_booking must keep '3 hours'.
--
-- Safe to re-run.

create or replace function public.cancel_booking(p_member_id bigint, p_booking_id bigint)
returns boolean
language plpgsql
as $$
declare
  v_slot_start timestamptz;
  v_status text;
  v_resource_id bigint;
  v_credit_type text;
  v_refunded boolean;
begin
  select slot_start, status, resource_id into v_slot_start, v_status, v_resource_id
  from public.bookings
  where id = p_booking_id and member_id = p_member_id
  for update;

  if not found then
    raise exception 'booking_not_found';
  end if;

  if v_status <> 'booked' then
    raise exception 'already_cancelled';
  end if;

  v_refunded := now() < v_slot_start - interval '3 hours';

  update public.bookings set status = 'cancelled' where id = p_booking_id;

  if v_refunded then
    select credit_type into v_credit_type
    from public.credits
    where booking_id = p_booking_id and reason = 'booking_used'
    limit 1;

    insert into public.credits (member_id, amount, reason, booking_id, credit_type)
    values (p_member_id, 1, 'booking_refund', p_booking_id, v_credit_type);
  end if;

  return v_refunded;
end;
$$;
