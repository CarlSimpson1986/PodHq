-- 0131_croydon20_all_items.sql (2026-12-21)
--
-- CROYDON20 works on everything Croydon sells (Carl, 2026-12-21). A code
-- only applies to items it's attached to, and the items added by 0129 and
-- 0130 never were. This also adds PT packs and intro offers, which 0127
-- left out.
--
-- On a membership the code lowers every monthly payment, not just the
-- first. An item added to Croydon later still has to be ticked on the
-- code in Setup.
--
-- Run in the Supabase SQL editor. Safe to re-run. Only adds items; the
-- code's discount, usage limit and on/off state are left alone.

insert into public.promo_code_items (promo_code_id, catalog_item_id)
select p.id, c.id
from public.promo_codes p
join public.catalog_items c on c.gym = p.gym
where p.gym = 'Croydon' and p.code = 'CROYDON20'
on conflict (promo_code_id, catalog_item_id) do nothing;

-- Sanity check: every item on sale has a code price, and code_on = true.
select c.type, c.name, c.price_gbp as full_price,
  case when i.id is not null then round(c.price_gbp * (1 - p.discount_value / 100), 2) end as price_with_code,
  p.enabled as code_on
from public.catalog_items c
left join public.promo_codes p on p.gym = c.gym and p.code = 'CROYDON20'
left join public.promo_code_items i on i.promo_code_id = p.id and i.catalog_item_id = c.id
where c.gym = 'Croydon' and c.enabled
order by (i.id is null) desc, c.type, c.price_gbp;
