-- 0130_off_peak_credits.sql (2026-12-20)
--
-- Off-peak sessions (Croydon first): a cheaper credit that only books
-- slots starting in a room's off-peak hours, UK time, every day.
--
-- pod_resources.off_peak_hours: the hours, 0-23, whose slots are
-- off-peak. Null = the room has none, so every other gym is unchanged.
-- An off-peak credit is '<credit_type>_offpeak' in the same ledger, the
-- way network top-ups are '<credit_type>_network' (0064).
--
-- create_booking() spends an off-peak credit first when the slot is
-- off-peak and the member has one; otherwise it behaves exactly as 0091.
-- cancel_booking() needs no change: it already gives back the type spent.
--
-- The £13.99 item is added switched OFF. Turn it on in podHQ Setup once
-- the app version that shows off-peak slots is live.
--
-- Run in the Supabase SQL editor BEFORE that app version goes live (it
-- reads the new column). Safe to re-run.

alter table public.pod_resources
  add column if not exists off_peak_hours smallint[];

alter table public.pod_resources drop constraint if exists pod_resources_off_peak_hours_check;
alter table public.pod_resources add constraint pod_resources_off_peak_hours_check
  check (off_peak_hours is null or off_peak_hours <@ array[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23]::smallint[]);

-- Croydon is open 24 hours, both rooms (Carl, 2026-12-20). 0110 copied
-- Hove's 6am to 10pm by mistake.
update public.pod_resources set open_hour = 0, close_hour = 24 where gym = 'Croydon';

-- The pre-0129 monthly plans come off sale (still live when checked).
update public.catalog_items set enabled = false, updated_at = now()
where gym = 'Croydon' and item_id in ('gym-5-month', 'gym-10-month', 'gym-20-month', 'recovery-4-month');

-- 10am to 4pm and 9pm to 6am (Sahir, 2026-12-20), by slot start time.
update public.pod_resources
set off_peak_hours = array[0,1,2,3,4,5,10,11,12,13,14,15,21,22,23]::smallint[]
where gym = 'Croydon' and resource_key = 'gym' and off_peak_hours is null;

insert into public.catalog_items
  (gym, item_id, type, name, label, credits, credit_type, price_gbp, founding_price_gbp, one_time_per_member, network_eligible, enabled)
values
  ('Croydon', 'gym-solo-offpeak', 'credit_pack', 'Off-Peak Gym Solo', '1 session, 60 mins, 10am-4pm or 9pm-6am', 1, 'pod_offpeak', 13.99, 13.99, false, false, false)
on conflict (gym, item_id) do nothing;

create or replace function public.create_booking(p_member_id bigint, p_resource_id bigint, p_slot_start timestamptz)
returns bigint
language plpgsql
as $$
declare
  v_gym text;
  v_capacity integer;
  v_credit_type text;
  v_network_credit_type text;
  v_slot_duration_minutes integer;
  v_member_gym text;
  v_has_membership boolean;
  v_home_balance integer;
  v_network_balance integer;
  v_spend_type text;
  v_booking_id bigint;
  v_current_count integer;
  v_reserved_for bigint;
  v_off_peak_hours smallint[];
  v_off_peak_balance integer := 0;
begin
  select gym, pod_capacity, credit_type, slot_duration_minutes, off_peak_hours
  into v_gym, v_capacity, v_credit_type, v_slot_duration_minutes, v_off_peak_hours
  from public.pod_resources
  where id = p_resource_id;

  if v_gym is null then
    raise exception 'resource_not_found';
  end if;

  select gym into v_member_gym from public.members where id = p_member_id;
  if v_member_gym is null then
    raise exception 'member_not_found';
  end if;

  -- Serializes this member's own concurrent create_booking calls against
  -- each other, closing the credit-balance race described in 0086. Always
  -- acquired before the slot lock below, in that fixed order.
  perform pg_advisory_xact_lock(hashtext('member_credit:' || p_member_id::text));

  select exists(
    select 1 from public.memberships where member_id = p_member_id and status = 'active'
  ) into v_has_membership;

  v_network_credit_type := v_credit_type || '_network';

  if date_trunc('minute', p_slot_start) <> p_slot_start
     or extract(minute from p_slot_start)::integer % v_slot_duration_minutes <> 0
  then
    raise exception 'invalid_slot_alignment';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_resource_id::text || p_slot_start::text));

  select member_id into v_reserved_for
  from public.waitlist_entries
  where resource_id = p_resource_id and slot_start = p_slot_start
    and status = 'offered' and offer_expires_at > now()
  limit 1;

  if v_reserved_for is not null and v_reserved_for <> p_member_id then
    raise exception 'slot_reserved';
  end if;

  -- 0091: one member can't hold the same slot twice.
  if exists (
    select 1 from public.bookings
    where resource_id = p_resource_id and slot_start = p_slot_start
      and member_id = p_member_id and status = 'booked'
  ) then
    raise exception 'already_booked';
  end if;

  select coalesce(sum(amount), 0) into v_home_balance
  from public.credits
  where member_id = p_member_id and credit_type = v_credit_type;

  select coalesce(sum(amount), 0) into v_network_balance
  from public.credits
  where member_id = p_member_id and credit_type = v_network_credit_type;

  if extract(hour from p_slot_start at time zone 'Europe/London')::smallint = any(v_off_peak_hours) then
    select coalesce(sum(amount), 0) into v_off_peak_balance
    from public.credits
    where member_id = p_member_id and credit_type = v_credit_type || '_offpeak';
  end if;

  if v_off_peak_balance >= 1 then
    v_spend_type := v_credit_type || '_offpeak';
  elsif v_gym = v_member_gym then
    if v_home_balance >= 1 then
      v_spend_type := v_credit_type;
    elsif v_network_balance >= 1 then
      v_spend_type := v_network_credit_type;
    else
      raise exception 'insufficient_credits';
    end if;
  else
    if v_network_balance >= 1 then
      v_spend_type := v_network_credit_type;
    elsif not v_has_membership and v_home_balance >= 1 then
      v_spend_type := v_credit_type;
    else
      raise exception 'insufficient_credits';
    end if;
  end if;

  select count(*) into v_current_count
  from public.bookings
  where resource_id = p_resource_id and slot_start = p_slot_start and status = 'booked';

  if v_current_count >= v_capacity then
    raise exception 'slot_full';
  end if;

  insert into public.bookings (member_id, gym, resource_id, slot_start)
  values (p_member_id, v_gym, p_resource_id, p_slot_start)
  returning id into v_booking_id;

  insert into public.credits (member_id, amount, reason, booking_id, credit_type)
  values (p_member_id, -1, 'booking_used', v_booking_id, v_spend_type);

  update public.waitlist_entries
  set status = 'accepted'
  where resource_id = p_resource_id and slot_start = p_slot_start and member_id = p_member_id
    and status = 'offered';

  return v_booking_id;
end;
$$;

-- Sanity check: both rooms 0 to 24, only the Gym Pod with off-peak hours,
-- and old_plans_on_sale = 0.
select r.label, r.open_hour, r.close_hour, r.off_peak_hours,
  (select count(*) from public.catalog_items c where c.gym = 'Croydon' and c.enabled
    and c.item_id in ('gym-5-month', 'gym-10-month', 'gym-20-month', 'recovery-4-month')) as old_plans_on_sale,
  (select c.enabled from public.catalog_items c where c.gym = 'Croydon' and c.item_id = 'gym-solo-offpeak') as off_peak_on_sale
from public.pod_resources r where r.gym = 'Croydon' order by r.label;
