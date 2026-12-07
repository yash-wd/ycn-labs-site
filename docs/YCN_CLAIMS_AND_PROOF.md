# YCN Labs — Claims & Proof Register

**Revision:** 1.2

Public factual claims require evidence appropriate to the wording. Owner approval can authorize copy or a business commitment; it cannot magically turn an untested technical claim into VERIFIED evidence.

## Statuses

- **VERIFIED** — evidence supports the exact factual wording.
- **COMMITMENT** — Owner/operations intentionally adopts a future behavior (for example a response-time promise); publish only if it can actually be honored.
- **TARGET** — an internal engineering target; publish only as a target/budget when useful.
- **UNVERIFIED** — do not publish as fact.
- **DO NOT PUBLISH** — prohibited until circumstances fundamentally change.
- **NOT APPLICABLE** — not currently part of the public site.

## Register

| Claim/topic | Evidence needed | Current status | Publication rule |
|---|---|---|---|
| “WCAG 2.2 AA” / conformance | Full scope accessibility evaluation including manual keyboard/AT checks | UNVERIFIED | Do not claim conformance yet. Describe specific practices only when true. |
| Lighthouse score | Raw agreed-profile report tied to candidate/production | UNVERIFIED | Keep as internal target unless measured. |
| Core Web Vitals result | Sufficient field data for correct population/time window | UNVERIFIED | Do not infer from lab data. |
| One-business-day reply | Named operator + Owner operational commitment + process | UNVERIFIED | Omit promise until intentionally adopted and staffed. |
| “You own the code/software” | Actual contract/IP/licensing terms | UNVERIFIED | Say ownership follows the signed agreement. |
| JavaScript Learning Platform = Internal Product | Repo/runtime ownership and actual stage | UNVERIFIED in this package | Publish classification only after audit evidence. |
| Multi-Tenant SaaS Architecture = Concept Build | Actual repo/design artifact and scope | UNVERIFIED in this package | Publish only after audit confirms classification/scope. |
| Client work/testimonials/logos | Real client + permission + source evidence | DO NOT PUBLISH until real | Never fabricate. |
| “Trusted by X businesses” | Countable real customer evidence | DO NOT PUBLISH until true | Never estimate/fake. |
| Uptime guarantee | Contract + monitoring + service design | DO NOT PUBLISH by default | Never casually promise. |
| Cybersecurity as active service | Defined service, qualified delivery capability, process/insurance/legal readiness as applicable | UNVERIFIED | Future direction only until capability is established. |
| Digital marketing as active service | Defined offer + delivery capability | UNVERIFIED | Do not list as current proven offer until established. |
| International client experience | Actual client evidence | UNVERIFIED | Capability to work remotely can be stated only if operationally true; do not imply past clients. |
| Security practices | Actual implementation/checklist evidence | UNVERIFIED until audit | Describe specific implemented practices, never “100% secure.” |
| Enquiry durability/recovery | Real PostgreSQL staging/production acceptance + failure/recovery + migration evidence (01A unit simulation & 01B disposable local PG16 proof do not establish live Neon DB or live email delivery) | UNVERIFIED until M13 | Do not promise reliable receipt until proven. `01B` wired `/api/contact` to `acceptance.ts` (`0004`), recovery, non-echo visitor confirmation email, and draft notice `v1` (`test` only; production fails closed). |
| Legal pages (`/privacy`, `/terms` Draft v1) | Seat #1 draft rendered under `DECISION-063` Route B (**not professionally reviewed**); Seat #5 live-system claim check before M14/M15 launch + counsel review before first paid project or 13 May 2027 | UNVERIFIED / DRAFT (not professionally reviewed) | Must display `Version 1 · Draft · Not yet in force` (`noindex`). Before launch (`M14` / notice `v2`), reconcile: (1) `H4` `sessionStorage` writes in `MotionToggle.tsx` & entrance components alongside theme `localStorage`; (2) `H6` Sentry (`instrumentation.ts` / `scrub.ts`) disclosure before setting `SENTRY_DSN`; (3) backup & two-step login disclosures (`M13`); (4) naming approved production host (**Netlify Free**, `DECISION-063`); (5) `H1` confirmation email `Reply-To` -> `hello@ycnlabs.com` + Resend daily-quota alert protecting Owner notification priority (`M13`); (6) `H3` tested linked-row deletion across `leads` + `0003` `ON DELETE RESTRICT` child tables (`M13`); (7) restoring active-form E2E tests into CI once `v2` exists (`M14`); (8) M15 live check confirming `/contact` does not show `"Preview only..."` and `NEXT_PUBLIC_SITE_ENV === "production"`. |
| “Internal product”, “concept”, “deployed” statuses | Repo/runtime/source classification | UNVERIFIED until audit | Use explicit stage/limitations. |
| Six Core Digital Product Capabilities (Websites, Web apps, Automation, CRM & admin, Online store, Learning platform) | Owner capability commitment & engineering delivery readiness (DECISION-059) | COMMITMENT | Owner-approved commercial service commitment. Delivery capability offered if requested by a client. Does not claim or imply verified past client delivery. |
| Showroom & Hero Demonstration Businesses (Example Home Repairs, Example Home Supplies, Example Learning Hub, Shop.) | Explicit disclosures in UI, accessible captions, and screen reader text | VERIFIED (Fictional simulations) | Disclosed as fictional simulations/examples in UI, captions, and accessibility labels; never represented as past clients or real businesses. |

## Process

New public factual claim → add row → identify required evidence → gather evidence → independent review → Owner publication decision → publish exact supported wording.

A schema validator can prove required metadata exists; it cannot prove the external fact is true.
