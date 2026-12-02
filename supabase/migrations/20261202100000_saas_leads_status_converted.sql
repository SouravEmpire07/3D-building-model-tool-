-- The platform console marks a lead 'converted' when a company is created from it, but the CHECK refused that
-- value, so every conversion failed at the database (known issue 16a). Widen the check; nothing is removed.
alter table public.saas_leads drop constraint saas_leads_status_check;
alter table public.saas_leads add constraint saas_leads_status_check
  check (status = any (array['new'::text, 'contacted'::text, 'qualified'::text, 'won'::text, 'lost'::text, 'converted'::text]));
