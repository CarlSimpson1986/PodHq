-- Early access for an "opening soon" gym (2026-12-08).
--
-- podhq-client blocks booking and waitlisting at any gym in
-- OPENING_SOON_GYMS (Croydon today). A member with early_access set can
-- book and waitlist there anyway: first use is Croydon's owner testing
-- the app (and its PDK doors) before launch day.
--
-- Staff-granted only, from the member's podHq profile page (same pattern
-- as founding_member, 0043). It only lifts the opening-soon block:
-- credits, hours and capacity still apply as normal. Purchases are not
-- affected (they still wait for the gym's own Stripe, see
-- paymentsBlockedForGym in podhq-client).

alter table public.members
  add column if not exists early_access boolean not null default false;
