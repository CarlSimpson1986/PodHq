-- 0129_croydon_opening_prices.sql (2026-12-20)
--
-- Croydon's opening price list, from Sahir via Carl. Replaces the prices
-- in 0111. Existing purchases and subscriptions keep what they paid.
--
-- founding_price_gbp moves with price_gbp: left behind, it would be a
-- hidden discount for flagged founding members (see 0127).
--
-- Not here, because the app can't enforce them yet:
--   * off-peak solo (13.99): a credit works at any time of day
--   * the intro pack's 30 days: credits don't expire, so it's only stated
--
-- Recovery is already booked in 60-minute slots (0110), so only the
-- wording changes. The old monthly plans go off sale (dearer per session
-- than the new packs); anyone already on one keeps it. CROYDON20 stays.
--
-- Run in the Supabase SQL editor. Safe to re-run.

begin;

update public.catalog_items c
set price_gbp = n.price, founding_price_gbp = n.price, name = n.name, label = n.label, updated_at = now()
from (values
  ('gym-solo',          17.99,  'Gym Pod Solo',           '1 session, 60 mins'),
  ('gym-duo',           22.99,  'Gym Pod Duo',            '1 session for two, 60 mins'),
  ('gym-group',         27.99,  'Gym Pod Group',          '1 session, up to 4 people, 60 mins'),
  ('recovery-solo',     29.99,  'Recovery Suite Solo',    '1 private session, 60 mins'),
  ('recovery-duo',      39.99,  'Recovery Suite for Two', '1 session for two, 60 mins'),
  ('recovery-5',        129.99, 'Recovery 5-Pack',        '5 sessions, 60 mins each'),
  ('gym-plus-recovery', 39.99,  'Train + Recover',        '1 gym session + 1 recovery session'),
  ('intro-3-gym',       29.99,  'Intro: 3 Gym Sessions',  '3 sessions, new members only, use within 30 days')
) as n(item_id, price, name, label)
where c.gym = 'Croydon' and c.item_id = n.item_id;

update public.catalog_items
set enabled = false, updated_at = now()
where gym = 'Croydon'
  and item_id in ('intro-first-visit', 'gym-5-month', 'gym-10-month', 'gym-20-month', 'recovery-4-month');

insert into public.catalog_items
  (gym, item_id, type, name, label, credits, credit_type, price_gbp, founding_price_gbp, one_time_per_member, network_eligible)
values
  ('Croydon', 'gym-5',       'credit_pack', 'Gym 5-Pack',          '5 sessions, 60 mins each',  5,  'pod',      79.99,  79.99,  false, true),
  ('Croydon', 'gym-10',      'credit_pack', 'Gym 10-Pack',         '10 sessions, 60 mins each', 10, 'pod',      139.99, 139.99, false, true),
  ('Croydon', 'gym-20',      'credit_pack', 'Gym 20-Pack',         '20 sessions, 60 mins each', 20, 'pod',      239.99, 239.99, false, true),
  ('Croydon', 'recovery-10', 'credit_pack', 'Recovery 10-Pack',    '10 sessions, 60 mins each', 10, 'recovery', 229.99, 229.99, false, false),
  ('Croydon', 'gym-4-month', 'membership',  '4 Sessions a Month',  '4 credits / month',         4,  'pod',      59.99,  59.99,  false, true),
  ('Croydon', 'gym-8-month', 'membership',  '8 Sessions a Month',  '8 credits / month',         8,  'pod',      99.99,  99.99,  false, true)
on conflict (gym, item_id) do update
set name = excluded.name, label = excluded.label, credits = excluded.credits, price_gbp = excluded.price_gbp,
    founding_price_gbp = excluded.founding_price_gbp, enabled = true, updated_at = now();

commit;

-- Sanity check: 21 rows, 16 on sale. Off: First Visit and the four old monthly plans.
select type, name, label, price_gbp, enabled
from public.catalog_items
where gym = 'Croydon'
order by enabled desc, type, credit_type, price_gbp;
