-- 0128_trainer_only_packs.sql (2026-12-19)
--
-- PT packs are for personal trainers, but any member could see and buy
-- them (some work out cheaper per session than the member price).
--
-- members.is_trainer: staff switch it on from the member's podHQ profile,
-- after checking the trainer's insurance. Never set automatically.
-- catalog_items.trainer_only: podhq-client shows and sells these only to
-- members with is_trainer. Staff can still sell any item to anyone.
--
-- Run in the Supabase SQL editor BEFORE the code that reads these columns
-- goes live. Safe to re-run: existing PT packs are only marked the first
-- time, so a later change in Setup isn't undone.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'catalog_items' and column_name = 'trainer_only'
  ) then
    alter table public.catalog_items add column trainer_only boolean not null default false;
    update public.catalog_items
    set trainer_only = true
    where type = 'credit_pack' and (item_id like 'pt-%' or name ~* '\mPT\M');
  end if;
end $$;

alter table public.members
  add column if not exists is_trainer boolean not null default false;

-- Sanity check: every PT pack, and nothing else.
select gym, name, label, price_gbp, enabled
from public.catalog_items
where trainer_only
order by gym, price_gbp;
