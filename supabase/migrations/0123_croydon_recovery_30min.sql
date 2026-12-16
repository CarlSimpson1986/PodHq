-- Croydon's Recovery Suite moves from 60-minute to 30-minute slots (Carl,
-- 2026-12-16), same as Hove's recovery room. 0110 had booked it in 60-minute
-- slots (45 min use + 15 changeover); now one recovery credit buys 30
-- minutes, back to back with no changeover gap. Prices unchanged (Carl's
-- call); catalog descriptions go from "45 mins" to "30 mins".
--
-- Safe now: Croydon is still opening-soon, so there are no recovery bookings
-- to move. Unlock window and PDK access removal follow slot length (slot +
-- 5 minutes), so they shorten automatically. podHQ's Calendar draws 30-minute
-- rows for it from this commit on.
--
-- Data only. Safe to re-run.

update public.pod_resources
set slot_duration_minutes = 30
where gym = 'Croydon' and resource_key = 'wellness';

-- Catalog wording (0111): only rewrites "45 mins", so a label staff have
-- since edited in Setup is left alone.
update public.catalog_items
set label = replace(label, '45 mins', '30 mins')
where gym = 'Croydon' and label like '%45 mins%';

select item_id, name, label, price_gbp, founding_price_gbp
from public.catalog_items
where gym = 'Croydon' and (credit_type = 'recovery' or credit_type_secondary = 'recovery')
order by item_id;

-- Expect: gym 60, wellness 30. Second query should be 0 (no existing
-- Croydon recovery bookings on the old hourly grid).
select resource_key, label, slot_duration_minutes
from public.pod_resources
where gym = 'Croydon'
order by id;

select count(*) as croydon_recovery_bookings
from public.bookings b
join public.pod_resources r on r.id = b.resource_id
where r.gym = 'Croydon' and r.resource_key = 'wellness';
