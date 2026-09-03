-- ═══════════════════════════════════════════════════════════════════════════
-- Demo tenant: demoappt.xploresft.com — "Aster Grove"
--
-- The apartment counterpart to the plotted demo (Cedar Meadows). Everything
-- is generated procedurally rather than listed, so the shape of the data stays
-- readable and this file stays short.
--
-- Deliberately exercises the parts of the model that are easy to get wrong:
--   · a clubhouse — a building that renders and navigates but sells nothing
--   · two duplex penthouses spanning levels 16 AND 17, which only work because
--     a polygon keys on the (unit, surface) pair rather than on the unit
--   · all five statuses, so every legend colour appears on the demo
--   · a charge levied on base-plus-charges, which v1 could not express
--
-- Idempotency: this inserts a company by slug. Delete it first to re-run —
--   delete from companies where slug = 'demoappt';
-- ═══════════════════════════════════════════════════════════════════════════

do $$
declare
  c uuid; pr uuid; twA uuid; twB uuid; ch uuid; fl uuid; u uuid;
  lvl int; i int; col int; bank int;
  x0 numeric; x1 numeric; y0 numeric; y1 numeric;
  f16 uuid; f17 uuid;
  areas numeric[] := array[1050, 1465, 1180];
  bedsv int[]     := array[2, 3, 2];
  st    text[]    := array['available','available','available','negotiation','booked','sold','available','blocked'];
begin
  insert into companies (slug, name, legal_name, tagline, locality, area, region, region_code, postal_code, keywords)
  values ('demoappt','Aster Grove','Aster Grove Developers LLP',
          'A live sample of a BookSFT apartment site','Whitefield','East Bengaluru',
          'Karnataka','KA','560066',
          array['apartments in whitefield','2 bhk bengaluru','3 bhk whitefield'])
  returning id into c;

  insert into company_subscriptions (company_id, plan_code, status, billing_email)
  values (c, 'standard', 'active', 'business@xploresft.com');

  insert into projects (company_id, slug, name, kind, identifier_pattern, description,
                        latitude, longitude, base_rate_per_sqft, floor_rise_per_sqft,
                        floor_rise_from_level, rera_number, is_published, map_view_enabled,
                        site_plan_width, site_plan_height)
  values (c, 'aster-grove', 'Aster Grove', 'apartment', '{building}-{floor}{number}',
          'Two towers of 2 and 3 BHK homes around a central clubhouse.',
          12.9698, 77.7500, 7400, 40, 3, 'PRM/KA/RERA/1251/446/PR/260903/007890',
          true, true, 2000, 1400)
  returning id into pr;

  -- Footprints are in site-plan pixels. Together with floor_height_m and the
  -- floor count, these are the ONLY inputs the generated massing needs — no
  -- customer ever uploads a render.
  insert into buildings (project_id, company_id, name, kind, footprint, floor_height_m, is_sellable, display_order)
  values (pr, c, 'A', 'tower', '[[240,300],[860,300],[860,700],[240,700]]'::jsonb, 3.2, true, 1)
  returning id into twA;

  insert into buildings (project_id, company_id, name, kind, footprint, floor_height_m, is_sellable, display_order)
  values (pr, c, 'B', 'tower', '[[1140,360],[1700,360],[1700,720],[1140,720]]'::jsonb, 3.15, true, 2)
  returning id into twB;

  insert into buildings (project_id, company_id, name, kind, footprint, floor_height_m, is_sellable, display_order)
  values (pr, c, 'Clubhouse', 'clubhouse', '[[760,880],[1180,880],[1180,1140],[760,1140]]'::jsonb, 4.2, false, 3)
  returning id into ch;

  insert into floors (building_id, project_id, company_id, level, label, kind, plan_width, plan_height)
  values (ch, pr, c, 0, 'G', 'amenity', 1200, 800),
         (ch, pr, c, 1, '1', 'amenity', 1200, 800);

  -- ── Tower A · levels 0-15 conventional, 16/17 duplex penthouses ──
  for lvl in 0..17 loop
    insert into floors (building_id, project_id, company_id, level, label, kind, plan_width, plan_height)
    values (twA, pr, c, lvl, case when lvl = 0 then 'G' else lvl::text end, 'residential', 1200, 800)
    returning id into fl;
    if lvl = 16 then f16 := fl; end if;
    if lvl = 17 then f17 := fl; end if;

    if lvl <= 15 then
      for i in 0..5 loop
        col  := i % 3;
        bank := i / 3;
        x0 := 80 + col * 350;  x1 := x0 + 330;
        y0 := case when bank = 0 then 60 else 440 end;  y1 := y0 + 300;

        insert into units (project_id, company_id, building_id, floor_id, number,
                           area_sqft, carpet_area_sqft, bedrooms, facing, type_label, status)
        values (pr, c, twA, fl, lpad((i+1)::text, 2, '0'),
                areas[col+1], round(areas[col+1] * 0.63), bedsv[col+1],
                (case when bank = 0 then 'North' else 'South' end)::unit_facing,
                bedsv[col+1] || 'BHK-' || chr(65 + col),
                st[1 + ((lvl * 6 + i) % 8)]::unit_status)
        returning id into u;

        -- Origin top-left, y increasing downward. No flips anywhere downstream.
        insert into unit_shapes (unit_id, floor_id, company_id, polygon, is_primary)
        values (u, fl, c,
                jsonb_build_array(jsonb_build_array(x0,y0), jsonb_build_array(x1,y0),
                                  jsonb_build_array(x1,y1), jsonb_build_array(x0,y1)), true);
      end loop;
    end if;
  end loop;

  -- One unit, one price, one enquiry — but present on two floor plans.
  for i in 0..1 loop
    x0 := 80 + i * 570;  x1 := x0 + 550;
    insert into units (project_id, company_id, building_id, floor_id, number,
                       area_sqft, carpet_area_sqft, bedrooms, facing, type_label, status)
    values (pr, c, twA, f16, lpad((i+1)::text, 2, '0'),
            3180, 2040, 4, (case when i = 0 then 'North' else 'South' end)::unit_facing,
            'Penthouse-Duplex', (case when i = 0 then 'available' else 'negotiation' end)::unit_status)
    returning id into u;

    insert into unit_shapes (unit_id, floor_id, company_id, polygon, is_primary)
    values (u, f16, c, jsonb_build_array(jsonb_build_array(x0,60), jsonb_build_array(x1,60),
                                         jsonb_build_array(x1,740), jsonb_build_array(x0,740)), true);
    insert into unit_shapes (unit_id, floor_id, company_id, polygon, is_primary)
    values (u, f17, c, jsonb_build_array(jsonb_build_array(x0,120), jsonb_build_array(x1,120),
                                         jsonb_build_array(x1,620), jsonb_build_array(x0,620)), false);
  end loop;

  -- ── Tower B · 14 floors ──
  for lvl in 0..13 loop
    insert into floors (building_id, project_id, company_id, level, label, kind, plan_width, plan_height)
    values (twB, pr, c, lvl, case when lvl = 0 then 'G' else lvl::text end, 'residential', 1200, 800)
    returning id into fl;

    for i in 0..5 loop
      col  := i % 3;
      bank := i / 3;
      x0 := 80 + col * 350;  x1 := x0 + 330;
      y0 := case when bank = 0 then 60 else 440 end;  y1 := y0 + 300;

      insert into units (project_id, company_id, building_id, floor_id, number,
                         area_sqft, carpet_area_sqft, bedrooms, facing, type_label, status)
      values (pr, c, twB, fl, lpad((i+1)::text, 2, '0'),
              areas[col+1] - 40, round((areas[col+1] - 40) * 0.63), bedsv[col+1],
              (case when bank = 0 then 'East' else 'West' end)::unit_facing,
              bedsv[col+1] || 'BHK-' || chr(65 + col),
              st[1 + ((lvl * 5 + i + 3) % 8)]::unit_status)
      returning id into u;

      insert into unit_shapes (unit_id, floor_id, company_id, polygon, is_primary)
      values (u, fl, c,
              jsonb_build_array(jsonb_build_array(x0,y0), jsonb_build_array(x1,y0),
                                jsonb_build_array(x1,y1), jsonb_build_array(x0,y1)), true);
    end loop;
  end loop;

  -- The developer's own catalogue. We ship no charge names of our own.
  insert into charge_templates (project_id, company_id, label, kind, value, basis, display_order)
  select pr, c, x.l, x.k::charge_kind, x.v, x.b::charge_basis, x.o
  from (values ('Covered car park','flat',450000,'base',1),
               ('Club membership','flat',250000,'base',2),
               ('Maintenance deposit','per_sqft',60,'base',3),
               ('GST','percentage',5,'base',4),
               ('Registration & stamp duty','percentage',6.6,'base_plus_charges',5)) as x(l,k,v,b,o);
end $$;
