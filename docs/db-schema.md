Database Design

Core Content Tables
projects — top-level entity, one pin on the Mapbox map per project.
Field
Type
Notes
id
uuid PK


name
text
Display name
slug
text UNIQUE
URL routing — domain.com/project/prestige-heights
latitude
decimal
Map pin position
longitude
decimal
Map pin position
thumbnail_url
text
Used in desktop hover card on map pin
brochure_url
text
Project-level brochure
is_published
boolean
Admin drafts before going live
created_at
timestamptz



phases — a project can have one or many. Each has its own site plan and brochure.
Field
Type
Notes
id
uuid PK


project_id
uuid FK → projects
Cascades on delete
name
text
e.g. "Phase 1", "Phase 2"
display_order
integer
Used in URL routing — …/phase/1
site_plan_image_url
text


site_plan_width
integer
Original image pixel width — critical for polygon rendering
site_plan_height
integer
Original image pixel height — critical for polygon rendering
brochure_url
text
Phase-level brochure
created_at
timestamptz




plots — the core entity. Everything the customer sees and the admin manages lives here or hangs off this.
Field
Type
Notes
id
uuid PK


phase_id
uuid FK → phases
Cascades on delete
plot_identifier
text
Display ID shown to customers — e.g. "P2-21". Unique within phase. URL-safe chars only
status
enum
available, booked, blocked
polygon_coordinates
jsonb
Array of [x, y] pixel coordinate pairs — [[120,340],[180,340],…]
width_ft
integer
e.g. 40 — needed for size filter
depth_ft
integer
e.g. 60 — needed for size filter
area_sqft
decimal
Stored explicitly — plots can be irregular, not always width×depth
facing
enum
North, South, East, West, North-East, North-West, South-East, South-West
survey_number
text


boundaries_description
text


tour_360_url
text
Path in Supabase Storage
cost_per_sqft
decimal(12,2)


total_price
decimal(12,2)


status_changed_at
timestamptz
Records when status last changed — free to collect, valuable later
created_at
timestamptz


updated_at
timestamptz




width_ft and depth_ft are separate integers — not a text field like "40x60" — because the size filter needs to query them. A text field can't be filtered efficiently.

Plot Detail Tables
plot_images — gallery images per plot.
Field
Type
Notes
id
uuid PK


plot_id
uuid FK → plots
Cascades
image_url
text


display_order
integer
Admin controls the gallery order
created_at
timestamptz



plot_documents — PDFs per plot, with display names.
Field
Type
Notes
id
uuid PK


plot_id
uuid FK → plots
Cascades
display_name
text
What the customer sees — set by admin at upload
file_url
text
Path in Supabase Storage
created_at
timestamptz



plot_charges — configurable additional charges per plot.
Field
Type
Notes
id
uuid PK


plot_id
uuid FK → plots
Cascades
label
text
e.g. "Registration Legal Drafting Charges"
charge_type
enum
percentage or flat
value
decimal(10,4)
7.60 for 7.60%, or flat ₹ amount
display_order
integer
Admin controls order in breakdown
created_at
timestamptz



This structure supports the bulk billing feature — when admin applies the same pricing to multiple plots, we delete existing charges for those plots and insert identical rows. Clean and simple.

Supporting Tables
landmarks — per project, admin-managed, shown in the side panel with route on click.
Field
Type
Notes
id
uuid PK


project_id
uuid FK → projects
Cascades
name
text
e.g. "ISKCON Temple"
latitude
decimal


longitude
decimal


created_at
timestamptz



admins — links directly to Supabase Auth users. The id here is the same UUID as auth.users.id. A Postgres trigger auto-inserts a row here when a new auth user is created.
Field
Type
Notes
id
uuid PK
Same as auth.users.id
email
text UNIQUE


full_name
text


is_active
boolean
Deactivate without deleting auth record
created_at
timestamptz




Lead Capture Tables
callback_leads — from the session popup.

Field
Type
Notes
id
uuid PK


name
text


phone
text
Twilio-verified before submission
preferred_time_slot
enum
morning, afternoon, evening
preferred_date 
jsonb
Optional fields from "show more" — flexible for future additions
pushed_to_crm
boolean DEFAULT false
Edge Function marks this after successful push
pushed_at
timestamptz


created_at
timestamptz



site_visit_bookings — all three foreign keys are nullable. If a customer books generally, only project_id may be set (or none). If from a plot detail page, all three are set.
Field
Type
Notes
id
uuid PK


name
text


phone
text
Twilio-verified
preferred_date
date


preferred_time_slot
enum
morning, afternoon, evening
project_id
uuid FK nullable → projects
SET NULL on delete
phase_id
uuid FK nullable → phases
SET NULL on delete
plot_id
uuid FK nullable → plots
SET NULL on delete
pushed_to_crm
boolean DEFAULT false


pushed_at
timestamptz


created_at
timestamptz




Storage Bucket Structure
site-plans/     {project-id}/{phase-id}/site-plan.jpg
plot-gallery/   {project-id}/{phase-id}/{plot-id}/{filename}
plot-360/       {project-id}/{phase-id}/{plot-id}/tour.jpg
plot-docs/      {project-id}/{phase-id}/{plot-id}/{filename}
brochures/      {project-id}/project-brochure.pdf
                {project-id}/{phase-id}/phase-brochure.pdf
thumbnails/     {project-id}/thumbnail.jpg