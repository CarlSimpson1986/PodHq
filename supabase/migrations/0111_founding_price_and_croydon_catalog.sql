-- Per-item Founding Member price + Croydon's price list (2026-12-05).
--
-- founding_price_gbp: what a Founding Member pays for this item. Null
-- keeps the original rule (20% off credit packs, nothing off memberships),
-- so Hove and every other existing gym behave exactly as before. Set it
-- and Founding Members pay that exact price, packs AND memberships.
-- Croydon's list sets it on every item: the bracket price where Carl gave
-- one, otherwise the full price (no founding discount on PT or intro
-- offers).
--
-- Combo packs (one gym + one recovery credit in a single purchase) reuse
-- credits_secondary / credit_type_secondary from 0042, which until now
-- only memberships used. podhq-client's webhook grants both rows.
--
-- Recovery Suite sessions are 45 minutes, booked as 60-minute slots
-- (0110). Prices from Carl's list, pasted in chat 2026-12-05.

alter table public.catalog_items
  add column if not exists founding_price_gbp numeric check (founding_price_gbp is null or founding_price_gbp >= 0);

comment on column public.catalog_items.founding_price_gbp is
  'Founding Member price for this item. Null = legacy rule (20% off credit packs, none on memberships).';

insert into public.catalog_items
  (gym, item_id, type, name, label, credits, credit_type, credits_secondary, credit_type_secondary, price_gbp, founding_price_gbp, one_time_per_member, network_eligible)
values
  -- Gym Pod, 60 minutes
  ('Croydon', 'gym-solo',  'credit_pack', 'Gym Pod Solo',  '1 session, 60 mins',          1, 'pod', null, null, 20, 16, false, true),
  ('Croydon', 'gym-duo',   'credit_pack', 'Gym Pod Duo',   '1 session for two, 60 mins',  1, 'pod', null, null, 25, 20, false, false),
  ('Croydon', 'gym-group', 'credit_pack', 'Gym Pod Group', '1 session, up to 4 people',   1, 'pod', null, null, 30, 24, false, false),
  ('Croydon', 'gym-5-month',  'membership', '5 Sessions a Month',  '5 credits / month',  5,  'pod', null, null, 95,  76,  false, true),
  ('Croydon', 'gym-10-month', 'membership', '10 Sessions a Month', '10 credits / month', 10, 'pod', null, null, 175, 140, false, true),
  ('Croydon', 'gym-20-month', 'membership', '20 Sessions a Month', '20 credits / month', 20, 'pod', null, null, 320, 256, false, true),
  -- Recovery Suite, 45 minutes, private
  ('Croydon', 'recovery-solo', 'credit_pack', 'Recovery Suite Solo',    '1 private session, 45 mins', 1, 'recovery', null, null, 35,  29,  false, false),
  ('Croydon', 'recovery-duo',  'credit_pack', 'Recovery Suite for Two', '1 session for two, 45 mins', 1, 'recovery', null, null, 50,  40,  false, false),
  ('Croydon', 'recovery-5',    'credit_pack', 'Recovery 5-Pack',        '5 sessions, 45 mins each',   5, 'recovery', null, null, 150, 125, false, false),
  ('Croydon', 'recovery-4-month', 'membership', 'Recovery 4 a Month', '4 credits / month', 4, 'recovery', null, null, 120, 99, false, false),
  -- The "add-on after a gym session": one gym + one recovery credit
  -- (Carl, 2026-12-05). Priced gym solo + add-on: £20 + £20, founding
  -- £16 + £15.
  ('Croydon', 'gym-plus-recovery', 'credit_pack', 'Gym + Recovery', '1 gym session + 1 recovery session', 1, 'pod', 1, 'recovery', 40, 31, false, false),
  -- PTs (no founding discount)
  ('Croydon', 'pt-payg', 'credit_pack', 'PT Session PAYG',      '1 session',   1,  'pod', null, null, 25,  25,  false, false),
  ('Croydon', 'pt-10',   'credit_pack', 'PT Pack: 10 Sessions', '10 sessions', 10, 'pod', null, null, 235, 235, false, false),
  -- Intro offers, once per member. "3 sessions in 7 days" is sold
  -- without the 7-day expiry (the app has no credit expiry yet).
  ('Croydon', 'intro-3-gym', 'credit_pack', 'Intro: 3 Gym Sessions', '3 sessions, new members only', 3, 'pod', null, null, 25, 25, true, false),
  ('Croydon', 'intro-first-visit', 'credit_pack', 'First Visit: Gym + Recovery', '1 gym + 1 recovery session, first visit only', 1, 'pod', 1, 'recovery', 29, 29, true, false)
on conflict (gym, item_id) do nothing;

-- Sanity check: expect 15 Croydon rows.
select item_id, type, credits, credit_type, credits_secondary, credit_type_secondary, price_gbp, founding_price_gbp, one_time_per_member
from public.catalog_items
where gym = 'Croydon'
order by type, price_gbp;
