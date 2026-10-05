# BookSFT — product context

Multi-tenant property-inventory SaaS for Indian real-estate developers. One codebase
serves three audiences at three different registers. Knowing which one you are working on
decides almost every design question.

| Surface | Who | Register | Where |
|---|---|---|---|
| **Public tenant site** | A home buyer, on a phone, sent a link by a sales agent | Lush, editorial, persuasive. The map and site view are cinematic and full-bleed. | `app/(public)/[company]/**` |
| **Company admin** | The developer's sales and inventory team, all day, on a desk | Dense, quiet, utilitarian. A tool that disappears into the task. | `app/(admin)/admin/(dash)/**` |
| **Super admin** | The BookSFT founder and one ops person. Nobody else, ever. | An operator's console. Few rows, each one a paying client. | `app/(admin)/admin/(platform)/**` |

`register: product` for both admin surfaces. `register: brand` for the public tenant site.

## What the super admin is actually for

Not a dashboard. A **ledger of clients**. Three questions, asked in this order:

1. Who is on the platform, and are they actually using it? (a dormant client is a churn risk)
2. Whose contract expires, and who is at their limit? (both are revenue events)
3. Who enquired from the landing page and hasn't been called? (the top of the funnel)

Everything else is noise. It has exactly four surfaces: **Companies** (the list, and the
landing), **Manage company**, **Create company**, **BookSFT leads**.

## The identity problem this file exists to solve

Super admin and company admin used to share one shell, so the founder could not tell
which one he was in — and "Enter" (acting as a client) put him in a hybrid that was
neither. The fix is structural, not a banner: **the two surfaces must not look alike.**
Company admin keeps its established light, cool-neutral, teal identity (it is the tenant's
tool and their team knows it). Super admin gets its own, and entering a company must feel
like leaving one building for another.

## Scene

The founder, at his desk in Bengaluru on a weekday evening, low ambient light, checking
which of a dozen developer clients renewed, who has stopped logging in, and which lead to
ring in the morning. Concentrated, few interruptions, every row worth money.

## Non-negotiables

- Five inventory status colours are locked platform-wide: available `#22c55e`,
  negotiation `#f59e0b`, booked `#ef4444`, sold `#7f1d1d`, blocked `#9ca3af`.
- Map selection is azure `#38b6ff`, deliberately outside that palette.
- No component libraries (no Shadcn/Radix/MUI). No animation libraries on admin surfaces.
- Tailwind v4 with `@theme` tokens in `app/globals.css`. IBM Plex Sans + Mono are loaded.
- Money and identifiers are always in the mono face with tabular numerals.
- Currency is INR by default; amounts are real contract values and must never be invented,
  summed across currencies, or rounded into a headline figure nobody entered.
