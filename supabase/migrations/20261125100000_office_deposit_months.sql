-- Managed office, Phase 5 (owner decision P8): office_units.asking_deposit is a
-- number of MONTHS of rent, whole months from 0 to 36 — shown publicly as
-- "6 months' rent". No unit had a deposit set when this was added (25 Nov 2026).

alter table public.office_units
  drop constraint if exists office_units_asking_deposit_months;
alter table public.office_units
  add constraint office_units_asking_deposit_months
  check (asking_deposit is null or (asking_deposit = trunc(asking_deposit) and asking_deposit between 0 and 36));

comment on column public.office_units.asking_deposit is 'Asking deposit in whole months of rent (0–36).';
