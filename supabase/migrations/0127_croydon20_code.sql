-- 0127_croydon20_code.sql (2026-12-19)
--
-- Croydon's founding offer is now a code, CROYDON20, not a second price:
-- 20% off, unlimited uses until someone disables it in Setup. Not on PT
-- or intro offers, which never had a founding discount.
--
-- Founding prices are set to the full price, not null: null means "20%
-- off packs" for anyone marked as a founding member (the older Hove rule).
--
-- On a membership the code lowers every monthly payment, not just the
-- first. If CROYDON20 already exists it is reset to these settings.
--
-- Run in the Supabase SQL editor. Safe to re-run, but re-running turns
-- the code back on if it has since been disabled.

begin;

update public.catalog_items
set founding_price_gbp = price_gbp, updated_at = now()
where gym = 'Croydon' and founding_price_gbp is distinct from price_gbp;

insert into public.promo_codes (gym, code, discount_type, discount_value, usage_limit_type, usage_limit_value, enabled)
values ('Croydon', 'CROYDON20', 'percentage', 20, 'unlimited', null, true)
on conflict (gym, code) do update
set discount_type = excluded.discount_type,
    discount_value = excluded.discount_value,
    usage_limit_type = excluded.usage_limit_type,
    usage_limit_value = excluded.usage_limit_value,
    enabled = true,
    updated_at = now();

-- Exactly these items, whatever an existing code covered before.
delete from public.promo_code_items
where promo_code_id = (select id from public.promo_codes where gym = 'Croydon' and code = 'CROYDON20');

insert into public.promo_code_items (promo_code_id, catalog_item_id)
select p.id, c.id
from public.promo_codes p
join public.catalog_items c on c.gym = p.gym
where p.gym = 'Croydon' and p.code = 'CROYDON20'
  and c.item_id in (
    'gym-solo', 'gym-duo', 'gym-group', 'gym-5-month', 'gym-10-month', 'gym-20-month',
    'recovery-solo', 'recovery-duo', 'recovery-5', 'recovery-4-month', 'gym-plus-recovery'
  );

commit;

-- Sanity check: 11 items with a code price, PT and intro offers without.
select c.name, c.label, c.price_gbp as full_price,
  case when i.id is not null then round(c.price_gbp * 0.8, 2) end as price_with_croydon20
from public.catalog_items c
left join public.promo_codes p on p.gym = c.gym and p.code = 'CROYDON20'
left join public.promo_code_items i on i.promo_code_id = p.id and i.catalog_item_id = c.id
where c.gym = 'Croydon'
order by (i.id is null), c.type, c.price_gbp;
