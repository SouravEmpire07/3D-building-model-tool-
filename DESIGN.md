# XploreSFT / BookSFT — visual identity

Source of truth: `C:\Users\XploreSFT\Projects\XploreSFT\brand`. Read from the brand
guidelines book and the Visual Workflow sheet, values sampled from the artwork itself.
**This applies to every surface from now on** — super admin first, then company admin,
then the public client-facing pages.

## Palette — sampled, not invented

| Token | Hex | Role |
|---|---|---|
| **Emerald** | `#098169` | The brand. Primary actions, the live/active state, the logo mark. |
| Emerald deep | `#09604e` | Pressed and hover states, the logo's own darker green. |
| **Coal black** | `#242424` | The ink. Body text, headings, the dark half of the pair. |
| **Ivory** | `#fffaf5` | The ground. Every surface, everywhere. |
| Blue | `#2434cf` / `#606fff` | Exists in the brand book. **NOT IN USE.** See below. |

The Visual Workflow states the intended pairing outright: **"Suggested usecase: Emerald and
Coal Black."** That is the whole palette.

**Ivory `#fffaf5` is the GROUND. Coal black `#242424` is the INK. Emerald is the accent.**
The brand book's own pages are ivory with dark text and emerald — that is the answer, and it
is not open for reinterpretation. There is no dark theme anywhere in this product.

**Blue is not used.** It appears in the brand book's swatch sheet, but the owner has ruled
it out: emerald and coal black only. Do not reintroduce it for "semantic" reasons — a state
that needs emphasis gets it from weight, rule, position or a neutral, not from a new hue.

Reference on green, from the brand book: *"Communicates growth, land value, and asset
quality. Fully unclaimed in institutional CRE."*

### One ground everywhere
Ivory, on every surface — super admin, company admin, public pages. The product is one
system and looks like it. Surfaces are told apart by structure, wordmark and context, not by
inverting the palette.

### What the palette must never do
The five inventory status colours are locked platform-wide and are NOT brand colours:
available `#22c55e`, negotiation `#f59e0b`, booked `#ef4444`, sold `#7f1d1d`,
blocked `#9ca3af`. Emerald `#098169` is close to available `#22c55e` in hue and must never
be used where it could be read as inventory state. Map selection stays azure `#38b6ff`.

## Typography

The Visual Workflow is explicit: **"Headlines with Serif, Sans for Hooks + Body | Logo with
Sans."**

- **Sans — Rethink Sans.** The brand ships it: `brand/fonts/Rethink_Sans/RethinkSans-VariableFont_wght.ttf`
  (OFL, variable weight). Self-host it; do not substitute. It carries body, hooks, labels,
  buttons, tables and all data.
- **Serif — headlines only.** The brand supplies no serif file, so one has to be chosen to
  match the guidelines book's own headline face: a classical high-contrast serif with ball
  terminals. Pick deliberately and justify it. Avoid the currently-saturated display serifs
  that read as a generated-page tell.
- Numbers, money, identifiers, slugs and hosts stay in a mono face with tabular figures —
  they are data, and they get compared down a column.

## The register: minimal, simple, to the point
The owner's words: *"we are minimalism and simplicity and to the point."* That is a hard
constraint, and most of the work is subtraction.

- Type hierarchy and whitespace carry the design. Rules are hairlines. Most panels need no
  border at all, and nothing is ever a card inside a card.
- Emerald covers well under 10% of any screen. It marks the primary action and the live
  state; everywhere else the page is ivory, coal and one grey.
- No decoration that is not information. No meta strings joined by middle dots, no
  tracked-out all-caps eyebrows over every heading, no big-number stat tiles, no chip for
  every value, no icon that repeats the label beside it.
- Density is calm, not cramped: fewer controls on screen, more room around them.
- Benchmark against consoles that are respected for restraint — Stripe, Linear, Vercel —
  not against dashboard templates.

## Copy — the owner's rule, verbatim
> *"Do not: greyed-out/helper text explaining the obvious for too long. Do not write
> paragraphs for subtitles or helper text. Avoid fluff, unnecessary adjectives, and
> repetitive explanations. Keep the layout clean and minimalist."*

Applied:
- A section heading usually needs **no** subtitle. If the heading is a noun the reader
  already understands (Record, Limits, Owner, Members, Status), say nothing under it.
- Helper text is at most **one short line**, and only where the consequence is not
  guessable — "Permanent" under a slug earns its place; a sentence explaining what a name
  field is does not.
- Never restate a control's label as prose beneath it. Never explain a state twice on the
  same screen.
- Cut adjectives. Cut "simply", "just", "easily". Prefer a fragment to a sentence, and a
  word to a fragment.

## Standing rules

- **Every sidebar is collapsible**, with the collapse control at its TOP RIGHT, inside the
  sidebar itself. The state persists across navigation and reload with no hydration flash,
  is keyboard reachable, announces expand/collapse, and respects reduced motion. Collapsed
  still shows where you are. Below the drawer breakpoint this does not apply — the drawer
  is already the collapsed state.

- Do not "creatively avoid" the brand. A cream ground with serif headlines is a known
  generated-page cliché in the abstract — but here it is the client's actual, documented
  identity, and the brand's own direction wins over that heuristic every time.
- Emerald is for primary action and the live state. It is not decoration, and it does not
  tint neutrals by default.
- One family for UI, one for headlines. No third face.
- The logo is coming later. Leave a defined slot for the mark plus the "Xplore SFT"
  wordmark rather than inventing a placeholder that will have to be unpicked.
- Every token scoped so a surface's palette cannot leak into another surface's components.
