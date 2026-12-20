# YCN Labs — Project Control & Evidence Readiness Checklist

- [ ] **[LOCAL-WIP]** M16 prototype · Owner revision 11. Restore shop hero. Showroom rotates every 3 seconds at >0–40% viewport height, holds above 40% or on interaction, no playback button. Shared smooth reveals, reading progress and return to top apply to existing and future public routes including 404, with reduced motion and keyboard support. Verify repeat navigation without refresh and review before publication. No change to readiness counts.

**Document Identifier:** `docs/YCN_READINESS_CHECKLIST.md`  
**Effective Date:** 2026-10-17  
**Controlling Authority:** Standing Owner Directive (Owner alone authorizes; AI seats advise and review)  
**Total Checkpoints:** 143 Discrete Verification Items (`CHK-001` through `CHK-143`)  
**Current Recorded Status (9 Dec 2026 — `m14-forms-01` `[LOCAL-WIP]` off `main` `8e5ab556dfcfdb08d60cbdaf23f155da4c5ffc99`; checklist counts remain at 83/143 pending PR merge & M14/M15 gates):**
- **Major Milestones (`v1.1` Fixed Baseline):** `10 / 15` (`66.7%` — `M01`–`M10` accepted; `M11`–`M15` `[PENDING]`).
- **Reconciled Checklist Coverage:** `83 / 143` (`58.0%`, up from `51 / 143` = `35.7%`): **`61` verified one-time checkpoints (`42.7%`)** + **`22` codified recurring operating rules (`15.4%`)** reported separately so governance rules are never conflated with product completion.
- **Proposed Obsolete / Superseded (Pending Explicit Owner Ratification):** `11 / 143` (`7.7%` — `1` obsolete + `10` superseded, kept unchecked `[ ]` pending Owner PR ratification; excluding those `11` retired items gives `83 / 132 = 62.9%` active coverage subject to Owner ratification).
- **Active Remaining Unchecked Scope (`49 / 143` = `34.3%`):** `1` `[LOCAL-WIP]` (`CHK-098`), `15` `[PARTIAL]`, `13` `[PENDING]`, and `20` `[OWNER-GATE]` checkpoint rows (note `CHK-107` and `CHK-125` track the same brand-library protection item, and `20` entries reflect checklist rows rather than 20 distinct decisions).
- **Remaining Core Execution Packages (`6`):** `M11` Business Intake → `01B` Legal & Contact Wiring (`M12`) → `02` Live Infra/Migration/Telemetry/Redirects (`M13`) → `02B` CSP Enforcement & WebKit (`M13`, `CSP-F01` open) → `03` Real-Device & 5-Person Comprehension (`M14`) → `04` Production Launch (`M15`). *Note: Reconciled counts include historical/governance items and are NOT a certification of production launch readiness.*
**Permanent Rule:** Every project requirement, architectural decision, development change, design token, test, bug fix, migration step, and Owner instruction must be tracked through this checklist. Nothing is marked completed without reproducible evidence (Git commit SHA, automated test output, or preserved hash).

---

## Standard Checkbox Format Legend
1. `[x] **[VERIFIED]**` — One-time deliverable or gate completed with verifiable evidence (Git commit SHA, CI run exit 0, or preserved proof hash).
2. `[x] **[VERIFIED — RECURRING RULE]**` — Operating/synchronization rule codified on `main` and maintained continuously per session (tracked separately from one-time deliverables).
3. `[ ] **[LOCAL-WIP]**` — Drafted or implemented locally/WIP; awaiting publication to `main` or Owner visual sign-off.
4. `[ ] **[PARTIAL]**` — Substantive work landed on `main`; specific listed gap remains open so item stays unchecked.
5. `[ ] **[PENDING]**` — Defined with clear scope and dependencies; awaiting turn in execution queue.
6. `[ ] **[OWNER-GATE]**` — Blocked on an explicit Owner decision, credential, external provider, consultation, or visual sitting.
7. `[ ] **[OBSOLETE — PENDING OWNER RATIFICATION]**` / `[ ] **[SUPERSEDED — PENDING OWNER RATIFICATION]**` — Retired prompt or design/host proposal replaced by later Owner decisions (`DECISION-055`–`062`, V3); kept unchecked pending explicit Owner ratification upon PR merge.

---

## Section 1: Verified Baseline & Session Readiness (15 items)

- [x] **[VERIFIED]** `CHK-001`: Cold-start verification gate run on `ycn-labs-site` (`23c6c86` → `134b0ec` verified on GitHub).
- [x] **[VERIFIED]** `CHK-002`: Gate E published at commit `134b0ec89854e57057f60f50905b219154eeaea2` on `origin/main` (9 files changed).
- [x] **[VERIFIED]** `CHK-003`: Gate E Gitleaks CI workflow verified green on GitHub (run `39018378717`: success).
- [x] **[VERIFIED]** `CHK-004`: Gate E Quality CI workflow verified green on GitHub (lint, check-types, test, build exit 0).
- [x] **[VERIFIED]** `CHK-005`: Published `main` baseline verified at 280/280 passing Vitest tests across 18 test files.
- [x] **[VERIFIED]** `CHK-006`: Historical production hotfix commit `5b0d971` pushed to `yash-wd/ycnlabs:hotfix/live-claims-2026-10`.
- [x] **[VERIFIED]** `CHK-007`: Historical hotfix Vercel Preview deployment confirmed ready on `ycnlabs-staging`.
- [x] **[VERIFIED]** `CHK-008`: Historical build warnings analyzed (3 Sentry warnings cleared as historical missing env variables).
- [x] **[VERIFIED]** `CHK-009`: Historical `.env.local` verified clean (single empty public variable).
- [ ] **[OWNER-GATE]** `CHK-010`: Historical live-claims hotfix promotion decision (HOLD by default; `ycnlabs:main` remains at `ed42684f`; promotion/retirement ruling tracked alongside `CHK-123`).
- [x] **[VERIFIED]** `CHK-011`: ChaiUI component skill installed locally to `~/.agents/skills/chaiui` and audited clean.
- [x] **[VERIFIED]** `CHK-012`: ChaiUI review skill installed locally to `~/.agents/skills/chaiui-review` and registered in `AGENTS.md`.
- [x] **[VERIFIED]** `CHK-013`: Task 07 technical implementation merged via PR #6 (`cf3b26a`, `wip/YCN-NAV-07`) and remediated for mobile keyboard/focus in M06 PR #44 (`d47fe73`); desktop-menu `e2e/site.spec.ts:321` stale-timeline watchpoint closed via PR #61 (`63802a0e01f1d974687d0383ffcb0e2853ac408c`, CI `47996362303`, Gitleaks `47996362369`).
- [x] **[VERIFIED]** `CHK-014`: Task 07 governance word ruling resolved by Owner merge of PR #6 (`cf3b26a`) and M06 PR #44 (`d47fe73`).
- [x] **[VERIFIED]** `CHK-015`: Local development server port 3005 verified terminated and port free (verified 17 Oct and re-verified 6 Dec after PR #58 dev checks).

---

## Section 2: Core Operating Rules & Checklist Discipline (15 items)

*(All 15 items codified on `origin/main@da057001` via `035e142`, PR #1 `4ca9232`, PR #41 `6caf77b`, PR #43 `d9b1039` `DECISION-057`, and PR #57 `d801f5d`; tracked as recurring operating rules.)*

- [x] **[VERIFIED — RECURRING RULE]** `CHK-016`: Universal checklist discipline codified in `AGENTS.md` §1 and applied per task in private proof `CHECKLIST.md`.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-017`: No unverified claims rule codified in `AGENTS.md` §1.3 & §2 rule 5.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-018`: Single active task rule codified in `AGENTS.md` §2 & `docs/YCN_MASTER_PLAN.md` §14.7.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-019`: Discrepancy rule codified in `AGENTS.md` §2.1: stop and report immediately on unexpected differences; never silently rebase, reset, or overwrite.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-020`: Owner exclusive approval authority codified in `AGENTS.md` §2 + GitHub `Protect main` ruleset + `DECISION-057` exact-SHA merge formula.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-021`: Proactive advice permission codified in `AGENTS.md` §1.5 & `DECISION-057` §2.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-022`: WIP branch routing rule codified in `AGENTS.md` §1.6 and technically enforced by `Protect main`.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-023`: Standard GitHub markdown checkbox format enforced (`- [ ]` and `- [x]`) in `AGENTS.md` §1.2.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-024`: PostgreSQL durable deduplication standard codified in `AGENTS.md` §3 and implemented in `0002` + `lib/contact/acceptance.ts` (`PR #55`).
- [x] **[VERIFIED — RECURRING RULE]** `CHK-025`: 80 px/s signature perimeter motion scope bounded strictly to Navigation Menu capsule (Task 07) and three CTAs (`AGENTS.md` §3).
- [x] **[VERIFIED — RECURRING RULE]** `CHK-026`: Design proposals boundary codified in `AGENTS.md` §3 & Selective UI/UX Skills Workflow §0.1.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-027`: Selective legacy migration rule codified in `AGENTS.md` §3: historical repo `yash-wd/ycnlabs` is never git-merged into `ycn-labs-site`.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-028`: Rollback capability and historical lead DB retention status recorded as plans/requirements (`AGENTS.md` §3).
- [x] **[VERIFIED — RECURRING RULE]** `CHK-029`: Frozen systems protection codified in `AGENTS.md` §3: `VF19`, `INPUT-GATE-01`, `NAV-07`, `POLISH-TYPE-01`, `HOME-01C` require explicit Owner ruling to modify.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-030`: Process deviation ledger maintained in `docs/YCN_OWNER_INSTRUCTIONS_REGISTER.md` and `docs/STATE.md` (`17 Nov`, `CLOSE` ledgers).

---

## Section 3: Daily Synchronization Protocol (10 items)

- [x] **[VERIFIED — RECURRING RULE]** `CHK-031`: Branch-aware daily start-of-day synchronization command codified across all 3 repositories in `AGENTS.md` §2.1 and `docs/CLOSE_PROTOCOL.md`.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-032`: Branch-aware daily end-of-day close synchronization command codified across all 3 repositories in `docs/CLOSE_PROTOCOL.md` and `AGENTS.md` §2.2.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-033`: Independent upstream verification rule codified (`git branch -vv`; `origin/main` recorded separately).
- [x] **[VERIFIED — RECURRING RULE]** `CHK-034`: Legitimate WIP differentiation rule codified in `AGENTS.md` §2.1 & `docs/CLOSE_PROTOCOL.md`.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-035`: Fail-safe close status codified (`CLOSE BLOCKED`) in `AGENTS.md` §2.2 & `docs/CLOSE_PROTOCOL.md`.
- [x] **[VERIFIED]** `CHK-036`: Three-repository registered scope verified (`ycn-labs-site`, `ycn-labs-brand-library`, `ycnlabs` historical).
- [x] **[VERIFIED]** `CHK-037`: Cold-start execution on `ycn-labs-site` verified (`134b0ec` baseline; re-verified 6 Dec `origin/main@da057001`).
- [x] **[VERIFIED]** `CHK-038`: Cold-start execution on `ycn-labs-brand-library`: `wip/brand-export-05` at `ffb7715`, clean, synced with origin.
- [x] **[VERIFIED]** `CHK-039`: Cold-start execution on historical `ycnlabs`: `main@ed42684f`, tracked files clean, synced with origin (`hotfix/live-claims-2026-10` preserved).
- [x] **[VERIFIED — RECURRING RULE]** `CHK-040`: Scripted raw proof logging with stdout/stderr and exit codes enforced in `AGENTS.md` §2 (`DECISION-057`, PR #43 `d9b1039`) & evidenced across private proof logs (`PR #44–#58`).

---

## Section 4: Foundation Documents & Milestone Gates (18 items)

- [x] **[VERIFIED]** `CHK-041`: Gate A business policy ratified: DECISION-052 (O-01 through O-10 policies approved on paper).
- [x] **[VERIFIED]** `CHK-042`: Gate A Hyderabad location and India-first business positioning ratified.
- [x] **[VERIFIED]** `CHK-043`: Gate A commercial policies ratified (websites lead, custom INR quotes, 50/30/20 billing, 30-day bug fixes, 12-month enquiry retention).
- [x] **[VERIFIED]** `CHK-044`: Gate B1 canonical copy and page review ratified (DECISION-053 and DECISION-054).
- [x] **[VERIFIED]** `CHK-045`: Gate B2 design-system rules ratified: DECISION-050 / `YCN-GATE-B2-DESIGN-01` in `docs/YCN_DESIGN_SYSTEM.md`.
- [x] **[VERIFIED]** `CHK-046`: Gate B2 cinematic display scale reserved for homepage Hero and designated chapter titles; standard scale elsewhere.
- [x] **[VERIFIED]** `CHK-047`: Gate B2 signature perimeter motion rules ratified (80 px/s ±5%, fading tail, continuous phase, shared ticker, pause off-screen/tab-hidden).
- [x] **[VERIFIED]** `CHK-048`: Gate B2 signature signal placements restricted to four existing locations (Menu pilot + three CTAs under 07b).
- [x] **[VERIFIED]** `CHK-049`: Gate B2 signal concurrency limit ratified (maximum two conspicuous signals animating simultaneously).
- [x] **[VERIFIED]** `CHK-050`: Gate C/D architecture documentation approved on paper (YCN-ARCH-V1-01 v1.0, 15 Oct 2026; implementation NOT started).
- [x] **[VERIFIED]** `CHK-051`: Gate E foundation alignment published on GitHub `main` at `134b0ec` (17 Oct 2026).
- [x] **[VERIFIED]** `CHK-052`: Operations runbook published: `docs/YCN_OPERATIONS_RUNBOOK.md`.
- [x] **[VERIFIED]** `CHK-053`: Discrepancy register published: `docs/YCN_DISCREPANCY_REGISTER.md`.
- [x] **[VERIFIED]** `CHK-054`: Acceptance criteria for Tasks 07–12 published: `docs/vnext/14_ACCEPTANCE_CRITERIA_TASKS_07_12.md`.
- [ ] **[PENDING]** `CHK-055`: Clean draft headers from published Gate E documents (still present at line 5 of `14_ACCEPTANCE_CRITERIA_TASKS_07_12.md`, `YCN_OPERATIONS_RUNBOOK.md`, and `YCN_DISCREPANCY_REGISTER.md`; non-blocking housekeeping).
- [x] **[VERIFIED]** `CHK-056`: Option 4 / V1 delivery strategy ruling resolved via `DECISION-055` (18 Oct) and superseded definitively by `DECISION-062` (5 Dec 2026: Full Launch of approved V1 scope selected).
- [ ] **[OBSOLETE — PENDING OWNER RATIFICATION]** `CHK-057`: Read `docs/YCN_DECISIONS.md` on next cold start *(one-time 17 Oct reminder superseded by `docs/CLOSE_PROTOCOL.md` §3 & `docs/YCN_AI_DELIVERY_PLAYBOOK.md`; pending Owner PR ratification)*.
- [x] **[VERIFIED]** `CHK-058`: Correct India-first metadata in `app/layout.tsx` (`locale: "en_IN"` verified at `app/layout.tsx:32`; zero `en_GB` or `addressCountry: "GB"` in `app/`, resolved via PR #11 / PR #33).

---

## Section 5: Design-to-Code Contract & Typography (20 items)

- [ ] **[PARTIAL]** `CHK-059`: Draft canonical Token Contract specification in `docs/YCN_DESIGN_TO_CODE_CONTRACT.md` (file exists on `main`, remains `DRAFT PRE-AUDIT` pre-V3; deferrable).
- [ ] **[SUPERSEDED — PENDING OWNER RATIFICATION]** `CHK-060`: Map semantic token `--ycn-surface-base` *(V3 `PR #29`/`#31`/`#33` adopted `--bg-canvas` `#FFFFFF`/`#0D111A` in `app/globals.css:61,80`; pending Owner ratification)*.
- [ ] **[SUPERSEDED — PENDING OWNER RATIFICATION]** `CHK-061`: Map semantic token `--ycn-surface-raised` *(adopted as `--bg-surface-elevated` in `app/globals.css:63,82`; hex drift tracked at `CHK-067`/`CHK-068`; pending Owner ratification)*.
- [ ] **[SUPERSEDED — PENDING OWNER RATIFICATION]** `CHK-062`: Map semantic token `--ycn-surface-overlay` *(V3 standardized `--bg-surface` / `--bg-surface-elevated`; pending Owner ratification)*.
- [ ] **[SUPERSEDED — PENDING OWNER RATIFICATION]** `CHK-063`: Map semantic token `--ycn-border-subtle` *(adopted as `--border-subtle` `#E2E8F0`/`#1E293B` in `app/globals.css:64,83`; pending Owner ratification)*.
- [ ] **[SUPERSEDED — PENDING OWNER RATIFICATION]** `CHK-064`: Map semantic token `--ycn-border-strong` *(adopted as `--border-strong` `#CBD5E1`/`#334155` in `app/globals.css:65,84`; pending Owner ratification)*.
- [ ] **[SUPERSEDED — PENDING OWNER RATIFICATION]** `CHK-065`: Map semantic token `--ycn-text-primary` *(adopted as `--text-primary` `#0A0C10`/`#F8FAFC` in `app/globals.css:68,87`; pending Owner ratification)*.
- [ ] **[SUPERSEDED — PENDING OWNER RATIFICATION]** `CHK-066`: Map semantic token `--ycn-text-secondary` *(adopted as `--text-secondary` `#475569`/`#A8B3C5` in `app/globals.css:69,88`; pending Owner ratification)*.
- [ ] **[PENDING]** `CHK-067`: Reconcile dark raised surface drift (`#182337` → `#182234`; `app/globals.css:82` still `#182337`; non-blocking deferrable).
- [ ] **[PENDING]** `CHK-068`: Reconcile light raised surface drift (`#FFFFFF` → `#F8FAFC`; `app/globals.css:63` still `#FFFFFF`; non-blocking deferrable).
- [ ] **[PARTIAL]** `CHK-069`: Reconcile hardcoded signal cyan/brand hexes to semantic tokens (`PR #29`/`#31` standardized `globals.css`/`ycn-r2.css`; `work.module.css` uses `--w-*` & CSS modules retain `#0470B4` fallback literals; deferrable).
- [x] **[VERIFIED]** `CHK-070`: Standardize typography hierarchy: Space Grotesk (display/headings) and Inter (body/UI) self-hosted (`PR #25` `4d8787f`), preloaded (`app/layout.tsx:84–85`), and applied (`app/globals.css:138–195`).
- [x] **[VERIFIED]** `CHK-071`: Enforce cinematic type scale restriction to Hero and designated chapter headings (`POLISH-TYPE-01` in `app/globals.css:200–240` + `M09-C` `D-04` `/how-we-work` hierarchy fix `PR #52`).
- [x] **[VERIFIED]** `CHK-072`: Enforce standard content type scale across UI components (`.type-display-page`, `.type-heading-*`, `.type-copy-*`, `.type-control`, `.type-kicker` + `M09-A` typographic floors `PR #50`).
- [ ] **[PARTIAL]** `CHK-073`: Map every hardcoded `font-size` in components to approved scale (`globals.css` classes applied cleanly; `m08` & `growth.module.css` remain unmapped in contract; deferrable).
- [ ] **[PARTIAL]** `CHK-074`: Audit and reconcile proposed container widths against `docs/YCN_DESIGN_SYSTEM.md` (`--container-max: 1200px` implemented in `app/globals.css:106`; contract doc status un-reconciled; deferrable).
- [ ] **[SUPERSEDED — PENDING OWNER RATIFICATION]** `CHK-075`: Enforce 12-column desktop / 8-column tablet / 4-column mobile grid rules *(V3/M08/M10-A adopted component-specific responsive CSS grids verified in Playwright; pending Owner ratification)*.
- [ ] **[SUPERSEDED — PENDING OWNER RATIFICATION]** `CHK-076`: Enforce 4px spacing rhythm *(YCN-V3-UI PR #33 ratified 8px modular `--space-1..6` rhythm in `app/globals.css:97–105`; pending Owner ratification)*.
- [ ] **[PARTIAL]** `CHK-077`: Standardize button variants, corner radii, and elevation states (`--radius-*` & `--elev-*` in `globals.css` + `YcnFlowButton`; local styles remain in `work`/`growth` modules).
- [ ] **[PARTIAL]** `CHK-078`: Enforce minimum 44x44px accessible tap targets across all interactive elements (verified on `D-05` `.situationToggleBtn`, M10-B discovery link, `.v3-step`/`.v3-faq`, menu controls; full real-device inline-link audit open at M14).

---

## Section 6: 5-Viewport Homepage Component Audit (18 items)

- [x] **[VERIFIED]** `CHK-079`: Verify WCAG AA contrast compliance (minimum 4.5:1 body text) in Dark Theme (homepage & M09-C contrast audit controls verified via PR #52 merged at `1f7a5bbc749e06338c831934452e5ff13f760978`, CI `46377002550`, Gitleaks `46377002538`, Seat #4/#5 PASS; not a site-wide WCAG certification).
- [x] **[VERIFIED]** `CHK-080`: Verify WCAG AA contrast compliance (minimum 4.5:1 body text) in Light Theme (homepage & M09-C contrast audit controls verified via PR #52 merged at `1f7a5bbc749e06338c831934452e5ff13f760978`, CI `46377002550`, Gitleaks `46377002538`, Seat #4/#5 PASS; not a site-wide WCAG certification).
- [x] **[VERIFIED]** `CHK-081`: Verify graphical and large text contrast compliance (minimum 3:1) in both themes (homepage & M09-C controls — `#navbar-theme-toggle` `D-02`, Hero link accessible name, Header decorative logo `alt=""`, Store `<div role="group">`, Owner Chrome 200% zoom, Seat #4/#5 PASS — verified via PR #52 merged at `1f7a5bbc749e06338c831934452e5ff13f760978`; not a site-wide WCAG certification).
- [x] **[VERIFIED]** `CHK-082`: Homepage Component Audit at 375px (Mobile Small) in Dark Theme (evidenced on `68405777` & post-fix vault manifest `SHA256SUMS.txt`).
- [x] **[VERIFIED]** `CHK-083`: Homepage Component Audit at 375px (Mobile Small) in Light Theme (evidenced on `68405777` & post-fix vault manifest `SHA256SUMS.txt`).
- [x] **[VERIFIED]** `CHK-084`: Homepage Component Audit at 768px (Tablet) in Dark Theme (evidenced on `68405777` & post-fix vault manifest `SHA256SUMS.txt`).
- [x] **[VERIFIED]** `CHK-085`: Homepage Component Audit at 768px (Tablet) in Light Theme (evidenced on `68405777` & post-fix vault manifest `SHA256SUMS.txt`).
- [x] **[VERIFIED]** `CHK-086`: Homepage Component Audit at 1024px (Laptop/Desktop Small) in Dark Theme (evidenced on `68405777` & post-fix vault manifest `SHA256SUMS.txt`).
- [x] **[VERIFIED]** `CHK-087`: Homepage Component Audit at 1024px (Laptop/Desktop Small) in Light Theme (evidenced on `68405777` & post-fix vault manifest `SHA256SUMS.txt`).
- [x] **[VERIFIED]** `CHK-088`: Homepage Component Audit at 1280px (Desktop) in Dark Theme (evidenced on `68405777` & post-fix vault manifest `SHA256SUMS.txt`).
- [x] **[VERIFIED]** `CHK-089`: Homepage Component Audit at 1280px (Desktop) in Light Theme (evidenced on `68405777` & post-fix vault manifest `SHA256SUMS.txt`).
- [x] **[VERIFIED]** `CHK-090`: Homepage Component Audit at 1440px (Wide Desktop) in Dark Theme (evidenced on `68405777` & post-fix vault manifest `SHA256SUMS.txt`).
- [x] **[VERIFIED]** `CHK-091`: Homepage Component Audit at 1440px (Wide Desktop) in Light Theme (evidenced on `68405777` & post-fix vault manifest `SHA256SUMS.txt`).
- [x] **[VERIFIED]** `CHK-092`: Verify `prefers-reduced-motion` compliance across all animated homepage sections (`reducedMotionAnimations` + `e2e/site.spec.ts` on `68405777`).
- [x] **[VERIFIED]** `CHK-093`: Compile Homepage Discrepancy Matrix classifying findings (`D-01`–`D-06` in M09-C audit report & vault JSON reports on `68405777`).
- [x] **[VERIFIED]** `CHK-094`: Owner ruling on frozen system collisions identified during homepage audit (Owner deferred `D-06` hero wrapping & logo geometry on 28 Nov 2026 and accepted M09 closure via PR #52 at `1f7a5bbc749e06338c831934452e5ff13f760978`; deferred hero/logo geometry remains unmodified).
- [x] **[VERIFIED]** `CHK-095`: Capture and hash baseline screenshots for all 10 viewport/theme permutations (`SHA256SUMS.txt` in `/home/ycn-labs/Desktop/YCN_LABS_MASTER/proof/YCN-M09-C-INTEGRATED-A11Y-PERF-01/`).
- [x] **[VERIFIED]** `CHK-096`: Review header and footer component heights against responsive specs (`64px` fixed header; `784px` mobile / `454px` desktop footer verified across all 18 `/` sweeps).

---

## Section 7: Brand & Logo Authority (12 items)

- [x] **[VERIFIED]** `CHK-097`: Master logo approved: Owner RULING-01 approved `Main_YCN_LABS_logo_black_8K__6675x5195.png` (`01_IMMUTABLE_SOURCE/`).
- [ ] **[LOCAL-WIP]** `CHK-098`: Derivative candidates inventory verified on `wip/brand-export-05` in brand library repo.
- [x] **[VERIFIED]** `CHK-099`: Directory `04_APPROVED_LOGO_VARIANTS/` confirmed empty; zero unapproved derivatives promoted.
- [ ] **[OWNER-GATE]** `CHK-100`: Owner 30-minute visual review sitting: dark transparent mark on dark canvas.
- [ ] **[OWNER-GATE]** `CHK-101`: Owner visual review sitting: light transparent mark on light canvas.
- [ ] **[OWNER-GATE]** `CHK-102`: Owner visual review sitting: favicon at 16x16, 32x32, and 48x48 px.
- [ ] **[OWNER-GATE]** `CHK-103`: Owner visual review sitting: OpenGraph social preview card.
- [ ] **[PENDING]** `CHK-104`: Promote approved variants from `wip/brand-export-05` to `04_APPROVED_LOGO_VARIANTS/` following Owner sitting.
- [ ] **[PENDING]** `CHK-105`: Compile site-wide logo placement map (Header, Footer, Favicon, Web Manifest, OG tags).
- [ ] **[PENDING]** `CHK-106`: Execute Task 11 brand asset integration strictly with approved variants.
- [ ] **[OWNER-GATE]** `CHK-107`: Brand library `main` currently unprotected on GitHub (`protected: false`); configuring GitHub branch protection is an Owner-gated action item.
- [ ] **[PARTIAL]** `CHK-108`: Audit and replace generic stock video footage per `docs/MEDIA_SOURCES.md` (stock clips, entrance `.mp4`, and historical Hero office photo `ycn-hero-team-v1.webp` removed in `PR #37` `9ef9d43` / `7904460`, `ENTRANCE_INTERIM_BYPASS = true`; `/gallery` `Learning gallery` placeholder updated to `MEDIA-01` post-launch preparation notice).

---

## Section 8: Selective Legacy Migration & 301 Cutover (15 items)

- [ ] **[PENDING]** `CHK-109`: Comprehensive inventory of legacy site routes, assets, integrations, and environment variable names.
- [ ] **[PARTIAL]** `CHK-110`: Map historical Vercel project configuration (`ycnlabs-staging`) and deployment settings (14 Nov Owner screenshots verified `YCN Labs (Hobby)` -> `ycnlabs-staging` -> `yash-wd/ycnlabs` `ycnlabs.com` & zero `ycn-labs-site` linkage; legacy env/config internals not exported).
- [ ] **[PARTIAL]** `CHK-111`: Draft 301 redirect architecture in `next.config.mjs` (`next.config.mjs:83–91` maps `/what-we-build` -> `/what-we-solve`; indexed `ycnlabs` legacy URLs pending `CHK-109`).
- [ ] **[PENDING]** `CHK-112`: Verify zero 404 errors for legacy inbound traffic across search engine indexed routes.
- [ ] **[PENDING]** `CHK-113`: Selective carry-over list compiled with SHA-256 hashes for Owner-approved historical assets.
- [x] **[VERIFIED — RECURRING RULE]** `CHK-114`: Zero bulk Git merge of `yash-wd/ycnlabs` into `ycn-labs-site` enforced (`AGENTS.md` §3; upheld across `PR #1`–`#58`).
- [ ] **[OWNER-GATE]** `CHK-115`: Neon lead database strategy decision: separate production Neon DB approved (`DECISION-064` `D1`, Owner-delegated 8 Dec 2026); provisioning separate Neon project, applying `0003`/`0004`, and checking one-time migration scope remain gated in `M13`.
- [x] **[VERIFIED]** `CHK-116`: Approved architecture constraint: production lead records and notifications prohibited from staging/preview environments; fail-closed 503 boundary verified (`PR #42` `0c164a0`, hardened `PR #56` `0665efe`).
- [ ] **[PENDING]** `CHK-117`: Verify 12-month legal retention compliance for pre-sales enquiries under `DECISION-052` (`YCN-FULL-V1-M13-CODE-01` `[LOCAL-WIP]` implemented complete single-transaction child-first deletion in `lib/db/recovery.ts`, `scripts/delete-enquiry.ts`, and `docs/RUNBOOK_ENQUIRY_DELETION.md` preserving `ON DELETE RESTRICT`; scheduled retention purge stays disabled pending Owner retention period & monthly day confirmation + live M13/Route B check).
- [ ] **[PARTIAL]** `CHK-118`: Scope Resend email provider configuration reuse across preview and production (`01B` wired `formatOperatorLeadNotification` + non-echo `VISITOR_ACK_EMAIL` in PR #60 `29cf991e`, plus `replyTo: "hello@ycnlabs.com"` on visitor acknowledgement in PR #62 `d8611099`; M13 requires SPF/DKIM/DMARC, daily-quota alert protecting Owner notification priority, & live staging acceptance).
- [ ] **[OWNER-GATE]** `CHK-119`: Provision dedicated Upstash Redis instance for Site V2 rate-limiting (`YCN-FULL-V1-M13-CODE-01` `[LOCAL-WIP]` requires Upstash + `x-nf-client-connection-ip` + `32`-char `RATE_LIMIT_HASH_SECRET` in production with zero in-memory fallback; live V2/prod provisioning & `429` spoof check open in M13/M15).
- [ ] **[OWNER-GATE]** `CHK-120`: Sentry error monitoring disposition (`DECISION-064` `D2`, Owner-delegated 8 Dec 2026: Sentry stays **OFF at launch** and is revisited post-launch; PII-scrubbing `instrumentation.ts` & `lib/monitoring/scrub.ts` retained cleanly on `main`; uptime monitor covers availability).
- [ ] **[PENDING]** `CHK-121`: Draft domain cutover procedure including DNS TTL lowering schedule.
- [ ] **[PENDING]** `CHK-122`: Verify 30-day rollback capability plan and cutover rehearsal.
- [ ] **[OWNER-GATE]** `CHK-123`: Historical hotfix `5b0d971` final disposition: promote to production or retire upon V2 cutover (`CHK-010`).

---

## Section 9: External Infrastructure, Production Readiness & Legal (13 items)

- [x] **[VERIFIED]** `CHK-124`: Configure GitHub branch protection on `yash-wd/ycn-labs-site:main` (`Protect main` ruleset active since 17 Nov 2026 requiring PR + `quality` + `gitleaks`, empty bypass list; `contact-test-mode-chromium` added as required status check on `"Protect main"`, Owner-confirmed 8 Dec 2026).
- [ ] **[OWNER-GATE]** `CHK-125`: Configure GitHub branch protection on brand library `main` (same item as `CHK-107`).
- [ ] **[SUPERSEDED — PENDING OWNER RATIFICATION]** `CHK-126`: Provision dedicated Vercel project for Site V2 with preview password protection *(staging superseded by Netlify `ycn-labs-site-staging` `DECISION-058` M05; Owner approved **Netlify Free** as production host on 7 Dec 2026 under `DECISION-063` with provider configuration gated at M13/M15; pending Owner ratification)*.
- [ ] **[OWNER-GATE]** `CHK-127`: Staging/prod environment isolation decision: Neon database branching vs tier separation (M13 `02`).
- [ ] **[PARTIAL]** `CHK-128`: Provision and verify active corporate mailboxes: `hello@ycnlabs.com` and `privacy@ycnlabs.com` (`hello@ycnlabs.com` verified on Zoho in Task 12 & `DECISION-062`; `privacy@ycnlabs.com` pending verification).
- [ ] **[OWNER-GATE]** `CHK-129`: Select and provide external encrypted backup destination drive for Task 03 private vault (same-SSD backups exist up to 5 Nov; off-device destination open).
- [ ] **[OWNER-GATE]** `CHK-130`: Chartered Accountant (CA) consultation on corporate structure and invoicing compliance.
- [ ] **[OWNER-GATE]** `CHK-131`: Legal consultation on privacy policy, terms of service, and DPDP Act compliance (`01B` PR #60 `29cf991e` published Draft `v1` pages as `not professionally reviewed` under `DECISION-063` Route B; Privacy Policy `v2` drafted by Seat #1 in private vault 8 Dec 2026; approved `v2` notice & Seat #5 live check required before M14/M15 launch; professional legal review required before first paid project or 13 May 2027).
- [ ] **[OWNER-GATE]** `CHK-132`: Formalize business entity type (proprietorship / LLP / Pvt Ltd).
- [ ] **[OWNER-GATE]** `CHK-133`: Select cookieless, privacy-respecting analytics provider (deferred until **after launch** per Owner decision, 7 Dec 2026; no longer required before Privacy `v2`, `02B` CSP domains, or V1 launch).
- [ ] **[OWNER-GATE]** `CHK-134`: Configure uptime monitoring service and alert thresholds (M13 `02`).
- [ ] **[OWNER-GATE]** `CHK-135`: Designate named incident & primary/backup lead response owners (M13 `02`).
- [ ] **[PENDING]** `CHK-136`: Modernize GitHub Actions CI workflow pins (`actions/checkout`, `gitleaks-action`, `setup-node`, `upload-artifact`) ahead of Node deprecation deadlines (still `@v4.x` on `main`; flagged in PR #57/#58 State Cards).

---

## Section 10: Master Plan Delivery Sequence Tasks 00–17 (7 items)

- [ ] **[PARTIAL]** `CHK-137`: Foundation tasks `00` (`df13f17`), `01` (`b3a1884`), `02`, `04` (investigation), `05` (folded), `06` (CI green), and Gate E (`134b0ec`) published on `main`; Phase 0 open only for Task 03 off-device vault backup (`CHK-138`).
- [ ] **[OWNER-GATE]** `CHK-138`: Task 03 (`YCN-VAULT-BACKUP-01`): offline encrypted vault backup (local SSD archives verified through 5 Nov; blocked on Owner off-device destination `CHK-129`).
- [x] **[VERIFIED]** `CHK-139`: Task 07 (`YCN-NAV-ORIGINAL-STYLE-01`): Navigation Menu motion pilot merged (`PR #6` `cf3b26a`, M06 accessibility remediated in `PR #44` `d47fe73`; desktop-menu reopen stale-timeline watchpoint closed via PR #61 `63802a0e01f1d974687d0383ffcb0e2853ac408c`).
- [x] **[VERIFIED]** `CHK-140`: Task 08 (`HOME-02-CAP-03-1024`): merged in `PR #4` (`4d930ce`) and superseded cleanly by M08/M09-B/M09-C showroom homepage.
- [ ] **[PARTIAL]** `CHK-141`: Task 09 (`YCN-HOME-FINAL-01`): live homepage rebuilt & Owner-accepted across V3/M07/M08/M09 (`PR #33`, `#45–#52`); minor non-blocking `globals.css` `#182337`/`#FFFFFF` drift deferrable.
- [ ] **[PARTIAL]** `CHK-142`: Tasks 10–12: `M02`/`10a/b`/`M10-A/B` content/SEO, `01A` (`PR #55` `c86fbe2` + PG16 proof), V2 Task 12 staging (`3804259`, `PR #42`), `01B` (PR #60 `29cf991e`), and `CONTENT-CORRECTIONS-01` (PR #62 `d8611099`) landed (draft notice `v1` & fail-closed production); remaining: `M11` business intake (`O-01..O-06`), Task 11 logo/media (`O-07`), approved `v2` notice & live M13 staging re-acceptance.
- [ ] **[PARTIAL]** `CHK-143`: Tasks 13–17 (`M13`–`M15` under Baseline v1.1): `PR #56` Env Isolation, `PR #57` Gitleaks `v8.30.1`, `PR #58` Report-Only CSP `02A` (`da057001`), `PR #60` (`29cf991e`), `PR #61` (`63802a0e`), `PR #62` (`d8611099`, adding required check `contact-test-mode-chromium`), `PR #64` (`7b15042b`), and `PR #65` (`f5fc473e`) closed; `YCN-FULL-V1-M14-NOTICE-01` `[LOCAL-WIP]` prepares Privacy Policy v2 + `FORM_NOTICE_V2` (`db/production/insert-notice-v2.sql`). Remaining: `02` live infra & `02B` CSP enforcement (`M13`, `CSP-F01` open), `03` 5-person comprehension & real-device/WebKit RC (`M14`), and `04` launch (`M15`).

---

## Section 11: Recorded Operational Decisions & Launch Sequence (`9 December 2026`)

- **`DECISION-065`:** Neon backup plan A (free; weekly manual snapshot plus Monday undelivered-enquiries check after launch).
- **`DECISION-066`:** Resend free plan plus weekly check.
- **`DECISION-067`:** Netlify function region **Singapore** (set at launch; Privacy Policy v2 depends on it).
- **`DECISION-068`:** Design, fonts, features, and GSAP motion work **after launch** as milestone **M16** (Owner, 9 Dec 2026).
- **`DECISION-069`:** Encrypted vault backup to Owner's personal Google Drive (Jio offer ends about early May 2027; reminder mid-April 2027).
- **Data Custody Rule:** The vault and Google Drive must never hold production enquiry data. The weekly database copy is a Neon snapshot in Singapore.
- **Ordered Launch Steps:** (1) Run `check-notice-scope-default` (read-only) on production Neon -> (2) Run `db/production/insert-notice-v2.sql` -> (3) Confirm `snapshot_hash_ok = true` -> (4) Set Netlify function region = **Singapore** -> (5) Keep production `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` **UNSET** (`D2`) -> (6) Merge the label change to `"Version 2 · In force from <date>"` and decide `noindex` -> (7) Deploy -> (8) Run M15 live checks, including Seat #5's data-statement check (`L3`).
