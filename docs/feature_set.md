Complete Confirmed Feature Set

Tech Stack
Component
Decision
Frontend
Next.js on Vercel
Database + Auth + Storage + Edge Functions
Supabase
Landing Map
Mapbox GL JS
Site Plan Image Map
Leaflet with custom image CRS
360 Tour
Pannellum.js
OTP Verification
Twilio via Supabase Edge Functions
Admin Auth
Supabase Auth


Public Site 
Landing Page
Map
Mapbox map showing all property pins with company logo
Each pin shows a badge with available plot count
Desktop only: hovering a pin shows a small tooltip card with project thumbnail and project name
Clicking a pin on desktop opens a right side panel; on mobile opens a bottom sheet
Project Panel (Side Panel / Bottom Sheet)
Project name
Phase tabs if the project has multiple phases
Available plot count shown as a green chip
Starting from price (not full breakdown)
Admin-configured landmark chips showing name and distance (e.g. ISKCON — 2.1km)
Clicking a landmark plots the route and shows distance on the Mapbox map
Single CTA — View Site Plan — navigates to the site plan for that project/phase
Entry Popup
Appears once per session using sessionStorage flag, not on page reloads
First view shows only Name and Phone Number (mandatory)
Small "Show more" text reveals optional fields
Callback time slot picker Morning, Afternoon, Evening
Submission pushed to CRM via API

Site Plan View
Admin-uploaded image rendered as a pannable and zoomable interactive map using Leaflet with a custom image CRS
Polygon overlays on each plot colored by status — Green for Available, Red for Booked, Gray for Blocked
Filter bar with two filters — Plot Size and Plot Facing — filtered-out plots are visually dimmed on the site plan
Clicking a plot opens the Plot Detail view

Plot Detail
Information
Unit info: Plot ID, dimensions (e.g. 40x60 1200 sqft), facing direction
Gallery of plot images
Size, facing, boundaries, survey number
360 tour viewer via Pannellum.js (uploaded as an image file by admin)
Pricing
Cost per sqft and total price shown upfront
Additional charges section shown as a dropdown breakdown
Charges are configurable per plot — can be percentage-based (e.g. 7.60% Registration) or flat rate (e.g. ₹15/sqft Maintenance)
Documents
PDFs displayed with their admin-given display name,
Inline PDF viewer within the website
Download option per document
Actions
WhatsApp Share — sends a formatted message with plot details and a deep link to that specific plot
Book a Site Visit — opens the site visit form with plot and project pre-filled

Site Visit Booking
Fields: Name (mandatory), Phone with Twilio OTP verification (mandatory), preferred date and time, project (optional if booking generally, pre-filled if coming from a plot)
If booked from a plot detail page, the specific plot and project are recorded automatically
Submission pushed to CRM via API

Brochures
Available at project level and phase level
Viewable inline on the website and downloadable

Admin Dashboard
Authentication
Supabase Auth
Single flat admin role level
Super admin access managed via DB by dev
New admins added directly through the database
Project Management
Create and edit projects
Add and edit phases per project (each phase has its own site plan and brochure)
Upload brochures at project level and phase level
Manage landmarks per project add name, coordinates, and they appear on the public map panel
Site Plan Workflow (per phase)
Step 1 — Upload site plan image for the phase
Step 2 — Polygon mapping tool loads the uploaded image
Leaflet-based image map in the admin dashboard
Admin draws polygon boundaries over the plot areas
Unlimited points per polygon to support irregular shaped plots (L-shaped, cut corners etc.)
Admin assigns a Plot ID to each polygon and saves
Step 3 — Plot management becomes available
All drawn plots are listed
Admin can edit plot details and re-edit polygon mapping at any time — both steps remain editable after initial setup
Plot Management (per plot)
Details:
Gallery — upload multiple images
Size, boundaries, survey number
North facing direction
360 tour — upload image file (rendered via Pannellum.js on public side)
Documents — upload PDFs with a custom display name per file
Status:
Admin sets each plot as Available, Booked, or Blocked
Pricing:
Base cost per sqft
Total price
Additional charge line items — admin can add, edit, and remove charges per plot, each as either a percentage or a flat amount with a label
Multiple billing schemes allowed can select which plots have which billing structure