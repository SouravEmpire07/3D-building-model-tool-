-- Add 'per_sqft' to charge_type enum (handles multiple PostgreSQL versions)
DO $$
BEGIN
  -- Try adding value directly (PostgreSQL 13+)
  BEGIN
    ALTER TYPE public.charge_type ADD VALUE 'per_sqft';
  EXCEPTION WHEN duplicate_object THEN
    -- Value already exists, that's fine
    NULL;
  WHEN OTHERS THEN
    -- If direct addition fails, recreate the enum
    CREATE TYPE public.charge_type_new AS ENUM ('per_sqft', 'percentage', 'flat');

    ALTER TABLE public.plot_charges
    ALTER COLUMN charge_type TYPE public.charge_type_new USING charge_type::text::public.charge_type_new;

    DROP TYPE public.charge_type;

    ALTER TYPE public.charge_type_new RENAME TO charge_type;
  END;
END $$;
