# YCN Labs — Decisions Log

**Revision:** 1.2

This file distinguishes owner-final facts from the development baseline. Do not convert agent recommendations into “Owner approved” by silence.

## Status vocabulary

- **OWNER-FINAL** — explicitly final from the Owner.
- **OWNER-STATED** — direction clearly stated by the Owner, but not necessarily a permanent lock.
- **BASELINE** — selected in this canonical package so development can proceed; changeable through the protocol.
- **PROPOSED** — awaiting explicit decision.
- **SUPERSEDED** — retained for history only.

## Current decisions

- **DECISION-001 · Logo · OWNER-FINAL**  
  The supplied YCN Labs logo is the final brand asset. Do not redraw, recolor, re-proportion or replace it. Supporting caption can remain in the lockup; the website must explain the broader business independently.

- **DECISION-002 · Brand name · OWNER-STATED**  
  YCN Labs remains the master brand. Do not force a public acronym expansion.

- **DECISION-003 · Company breadth · OWNER-STATED**  
  YCN is intended to grow beyond web development into apps, SaaS, digital services, cybersecurity, teaching and future technology areas. The website must not present unavailable future capability as a current proven service.

- **DECISION-004 · Audience comprehension · OWNER-STATED**  
  The site must be understandable to Tier 2/Tier 3 business owners without technical knowledge, by experience/story rather than dense explanation.

- **DECISION-005 · Communication order · BASELINE**  
  Business value → visual example → capability → process → engineering → honest proof → action.

- **DECISION-006 · Hero · BASELINE**  
  “Websites and software. Built around your business.” + “You don’t need a technical brief to start.”

- **DECISION-007 · Signature example · SUPERSEDED by DECISION-019**  
  ~~Use one coherent fictional mobile-shop journey across the main story. Enquiry/availability request is the mechanism, not YCN’s identity.~~ (Superseded on 2026-09-21 by DECISION-019: visual concept is vertical-agnostic "Between" with unnamed Indian business counter, objects and light only).

- **DECISION-008 · Scene 5 labels · BASELINE**  
  “What your customers use / What your business does next / Less repetitive work, optionally / What keeps it dependable.”

- **DECISION-009 · Experience format · BASELINE**  
  Seven narrative beats are compact, skippable and natural-scroll; complete static/reduced-motion version exists; no scroll-jacking.

- **DECISION-010 · Design character · BASELINE**  
  Editorial storytelling + software precision + cinematic transformation + restraint. HTML/CSS/SVG first; WebGL only with justified value and measured budget.

- **DECISION-011 · Color policy · BASELINE**  
  Semantic neutral + blue/cyan system defined by Design. Logo cyan is decorative/brand only; readable link/button roles have separate tokens. No green/purple brand drift.

- **DECISION-012 · Typography policy · BASELINE**  
  Retain existing suitable licensed font when it works; otherwise Inter body/UI, optional Space Grotesk display after comparison; max two web-font families by default.

- **DECISION-013 · Honesty system · BASELINE**  
  Client Work / Internal Product / Concept Build are distinct. Stage and evidence are separate. Targets never render as achieved. No fake proof.

- **DECISION-014 · Enquiry reliability · BASELINE**  
  Validate → durable acceptance → visitor receipt → retryable operator notification → recovery. Success is not “email attempted.” Budget/timeline are optional planning fields by default.

- **DECISION-015 · Real-user gate · BASELINE**  
  A five-person comprehension pilot is required before release; AI agreement is not a substitute.

- **DECISION-016 · Documentation system · BASELINE**  
  These eleven files are the canonical website documentation set after M0 migration. Do not create another competing master plan.

- **DECISION-017 · First execution step · BASELINE**  
  A0 current-truth inspection precedes implementation when this package has not yet been reconciled with the actual repository.

- **DECISION-018 · Development Documentation Model & Final Closeout Pack · OWNER-FINAL**  
  Lean documentation during active development; complete final MNC/GCC-grade technical documentation generated at project closeout from actual implementation and evidence. No daily development journals, session-by-session notes, per-task paperwork, or empty enterprise templates during active building. Development living records are strictly restricted to: Decisions (`YCN_DECISIONS.md`), Changelog (`YCN_CHANGELOG.md`), Claims & Proof (`YCN_CLAIMS_AND_PROOF.md`), Risks & Tech Debt (`YCN_RISKS_AND_TECH_DEBT.md`), and raw task output in `evidence/`. At release (Task D3), a comprehensive 16-document technical documentation package will be generated from the verified codebase, architecture, tests, and production evidence.

## New decisions

- **DECISION-019 · Visual Story Amendment ("Between" Concept) · SUPERSEDED by DECISION-020 (2026-09-21)**  
  ~~Supersedes DECISION-007 and mobile-phone-shop scenario. The story is vertical-agnostic: no mobile shop, salon, restaurant, clinic, office or any named business type. The visual concept is "Between": photography shows an unnamed Indian business counter and the customer's side of the exchange, objects and light only — no faces, no hands, no people. The customer request (#YCN-8041) is the protagonist and is always real DOM/SVG; the signal, layers, and Scene 5 3D remain code. Architecture D1–D8, dark-first #0D111A canvas, the four ratified captions (Scene 2: "Calls. Messages. Notes. Nobody sees all of it." / Scene 3: "Sent is not the same as received." / Scene 5: "One request. One clear path." / Scene 6 support: "Same customer. Same question. This time it arrives."), no Hero kicker, and no Scene 7 pre-line remain unchanged. No copy changes. Media pack replaces the character sheet: (1) styleframe, (2) Hero 16:9, (3) Hero 4:5, (4) Scene 3 16:9, (5) Scene 3 4:5, (6) Scene 6 16:9 matched to Scene 3, (7) Scene 6 4:5 matched. Scene 2/7 imagery deferred; Scene 4 is DOM/SVG/GSAP; no video.~~ (Superseded on 2026-09-21 by DECISION-020 and the Product-led vNext direction).

- **DECISION-020 · Homepage Subject = Product Object (Forge Pattern) · OWNER-STATED (2026-09-21)**  
  The homepage is about **YCN Labs and the digital products/business outcomes YCN creates**, not about a fictional shop or business scenario. The product YCN creates is the conceptual visual protagonist, shown as a live DOM screen the customer and business actually use (Forge pattern: one recurring subject). Supersedes DECISION-019 "Between" for current homepage direction.

- **DECISION-021 · Outcome-First Communication & No Tech Logo Wall · OWNER-STATED (2026-09-21)**  
  Do not organize the homepage as service cards such as web development, app development, e-commerce, digital marketing or custom software. Do not make technology names or framework logos (React, Next, TypeScript, SQL, MongoDB, AWS…) the sales argument. Show what the product makes easier for customers and the business.

- **DECISION-022 · Recurring Product Object · OWNER-STATED (2026-09-21)**  
  A product/device becomes YCN's visual protagonist in the first homepage chapter cluster, inspired by the recurring-subject principle of Forge.

- **DECISION-023 · Phone Continuity is Bounded · OWNER-STATED (2026-09-21)**  
  The phone can transfer from Hero into the next/pinned chapter and its screen can change while content moves. After the chapter completes, the phone settles and a new visual concept begins. Do not repeat the phone pattern across the entire site.

- **DECISION-024 · Laptop Portal · OWNER-STATED (2026-09-21)**  
  A later section uses a laptop with an initially quiet/blank screen. On scroll, product content appears, camera moves toward the screen, and the next full-screen section emerges from the screen. Reverse scroll reconstructs the transition.

- **DECISION-025 · Motion Reversibility · OWNER-STATED (2026-09-21)**  
  Scroll-linked narrative transitions must reverse correctly on upward scroll. The entrance film is the exception and does not replay on reverse scroll.

- **DECISION-026 · Motion Variety · OWNER-STATED (2026-09-21)**  
  Use multiple section-appropriate motion concepts. Do not repeat the same gimmick every section.

- **DECISION-027 · Premium Quality Bar · OWNER-STATED (2026-09-21)**  
  The finished site must feel like senior MNC/principal-level product design and frontend engineering: premium, professional, precise, not funky, not AI-slop.

- **DECISION-028 · Reference Set · OWNER-STATED (2026-09-21)**  
  Primary references: Forge Automotive, Celsior, Octaboot, ULMIND. Secondary interaction references: Fourmula, E Dey Happen, Frontify, Kal Store, Honda Wing Mark, BudgetDev. References provide principles only; do not copy.

- **DECISION-029 · Entrance Variant & Assets · OWNER-FINAL (2026-09-21)**  
  Variant B (Owner-supplied horizontal/vertical video entrance) is RATIFIED. Implementation uses Owner-created horizontal (desktop) and vertical (mobile) films, transitioning to a full-screen official YCN logo, which then scales/moves into the navbar on scroll. Requirements: clean re-export before production without watermarks or portrait taglines; muted autoplay by default (audio requires explicit user interaction); Skip/Esc available immediately; once per session/tab; full reduced-motion, Save-Data, and failure fallbacks directly revealing the navbar and Hero without blocking access.

- **DECISION-030 · Standing Frontend Skills · OWNER-STATED (2026-09-21)**  
  Relevant installed frontend skills/MCPs (`frontend-design`, `design-taste-frontend`, `ui-ux-pro-max`, `gsap-master`, `vercel-react-best-practices`, etc.) must be actively consulted throughout the project. The Owner does not need to repeat this instruction.

- **DECISION-031 · Prototypes are Directional Only · OWNER-STATED (2026-09-21)**  
  Current v3 HTML prototypes represent roughly 20% of the expected final experience. They are references, not production source of truth.

- **DECISION-032 · Claims Remain Evidence-Controlled · BASELINE (2026-09-21)**  
  No fake clients, testimonials, metrics, growth numbers, partnerships or performance/accessibility claims. Result graphs require real proof or explicit illustrative labeling.

- **DECISION-033 · Brand Fundamentals Retained · BASELINE (2026-09-21)**  
  Official logo only; YCN Labs master brand; no forced public acronym; Space Grotesk / Inter baseline; YCN semantic blue/cyan palette; "Software, engineered to hold up." retained as descriptor unless Owner later changes it.

- **DECISION-034 · Technology Depth Location · OWNER-STATED / BASELINE (2026-09-21)**  
  Technology details belong primarily on Engineering (`/engineering`) and technical case-study depth. Homepage first reading remains business/product/outcome-led.

- **DECISION-035 · Proof & Results Data Contract (Illustrative vs Verified) · OWNER-FINAL (2026-09-21)**  
  The results section is retained for launch as an illustrative, clearly labelled workflow progression. It must display an explicit "Illustrative workflow" label and avoid fake numbers, percentages (+48%), multipliers (3.2×), or invented metrics. It illustrates qualitative operational flow (e.g., Unclear → Assigned → In progress → Done; Waiting ↓ / Owned ↑). Verified metrics can replace this section only when real permissioned client data exists per `YCN_CLAIMS_AND_PROOF.md`.

- **DECISION-036 · Three.js Policy (None for Launch) · OWNER-FINAL (2026-09-21)**  
  Three.js is excluded from the homepage for launch. The entire cinematic experience is built using performant DOM, CSS, SVG, and GSAP. No Three.js/WebGL bundles or chunks will be fetched or executed on the homepage. Three.js is parked until an isolated scene explicitly earns it through performance and design review.

- **DECISION-037 · Authoritative Live DOM / Interface Rendering · OWNER-FINAL (2026-09-21)**  
  The product object is rendered exclusively as an authored, responsive live DOM/SVG interface within device shells. Static screenshots, mocked photo wrappers, and generated UI images are prohibited. The sample interface is clearly marked "Sample · nothing is sent".

- **DECISION-038 · Mobile Viewport Separately Composed · OWNER-FINAL (2026-09-21)**  
  Mobile viewports (≤768px) must be composed independently, never as a clipped or scaled desktop layout. Pinned scrollytelling is restrained on mobile to preserve natural touch momentum, prevent viewport overflow, and maintain readability.

- **DECISION-039 · Site Navigation & Outcome Route (/what-we-solve) · OWNER-FINAL (2026-09-21)**  
  `/what-we-solve` (nav label "What We Solve") is ratified as the outcome-led primary route and concept, replacing the former `/what-we-build` when the supporting-page implementation phase is reached. Primary navigation: Work · What We Solve · How We Work · About (with Engineering accessible secondary/depth). Primary CTA: Start a Project.

- **DECISION-040 · Homepage Candidate Copy Ratification · OWNER-FINAL (2026-09-21)**  
  The Owner ratifies the refined candidate copy set for the homepage production pass with the canonical Hero H1 retained: Hero H1 ("Websites and software. Built around your business." retained; candidate "Build what moves your business forward." REJECTED / SUPERSEDED for Hero H1), refined Hero support ("We turn business problems into digital products that help customers act, teams work clearly, and the business keep moving."), Statement ("Your customers shouldn't need an explanation."), Chapters 01–04 titles/bodies, Editorial hand-off, Laptop portal, Customer/Business split, Flow lead ("One action. A clear next step."), Needs finder ("What would you like to make easier?"), and Quiet close. These ratified lines are incorporated into `docs/YCN_CONTENT_SPEC.md` as canon. Needs Finder option 'Turn an idea or business process into a web, mobile or SaaS product.' superseded by DECISION-053 (15 Oct 2026); all other DECISION-040 lines unchanged. FAQ §10 answer 6 sentence 'You will always know exactly what code and assets belong to you.' is separately superseded by DECISION-054 (15 Oct 2026); its first sentence and all other ratified FAQ responses remain unchanged.

- **DECISION-041 · Phone Chapter Boundary (Four Chapters Locked; Chapter 05 Dropped) · OWNER-FINAL (2026-09-21)**  
  The phone cluster is strictly limited to four chapters: Chapter 01 (Be understood), Chapter 02 (Make action easy), Chapter 03 (Make every request visible), and Chapter 04 (Keep the work moving). Proposed Chapter 05 ("Room for what comes next") is dropped from the phone chapter to avoid repeating the device gimmick. After Chapter 04, the phone treatment ends and hands off to the editorial reset and laptop portal.

- **DECISION-042 · Final Technical Documentation Closeout Pack · BASELINE (2026-09-21)**  
  Reaffirms and points to **DECISION-018**: at release/closeout (Phase 11 / Task D3), the comprehensive 16-document MNC/GCC technical documentation suite will be generated from the verified codebase, architecture, tests, and production evidence. Lean documentation remains active during development.

- **DECISION-043 · Device Architecture (Modular 3D DOM/CSS Shell & Compact Hero Scale) · OWNER-FINAL (2026-09-21)**  
  The product device is authored strictly as a modular 3D-looking DOM/CSS shell (`Phone3D`: Chassis, Edge bevels, BackPlate, FrontGlass, ScreenViewport holding live DOM product UI) using CSS `perspective` and `preserve-3d`. Raster phone photos and Three.js are prohibited for the launch device. All future device choreography (perspective rotation, tilts, section transfers, backscroll reversal) is controlled via GSAP transform-only properties (`translate3d`, `rotateX`, `rotateY`, `rotateZ`, `scale`). Initial Hero composition must be compact and understated: desktop object approximately 24–30vw (sensible physical max ~380px); mobile separately composed at ~58–68vw (sensible max ~270–300px). Camera push-in is reserved for later scroll chapters, not the Hero opening.

- **DECISION-044 · Asset Quality, Master Archive & CDN Delivery · OWNER-FINAL (2026-09-21)**  
  All final YCN visual and media assets must originate from professional high-resolution masters (still images 4K minimum, 8K where beneficial; video masters at 4K). Masters are preserved in the protected brand master archive outside the public delivery payload. Web delivery must use responsive, optimized derivatives (AVIF, WebP, modern codecs) sized strictly for target breakpoints; visitors are never forced to download heavy master assets. ImageKit or an equivalent media CDN is approved for responsive transformation, delivery, and caching. The execution agent must request missing media from the Owner rather than generating substitute production assets without explicit approval.

- **DECISION-045 · Architecture Model (Next.js Modular Monolith) · OWNER-FINAL (2026-09-21)**  
  The public YCN platform is architected and maintained as a Next.js modular monolith (`app/`, `components/{devices,homepage,brand,motion,ui}`, `lib/{animation,media}`). Microservices, auxiliary frontend frameworks, separate animation services, or multi-repo infrastructure are prohibited for the website. Heavy media assets reside in external object/CDN storage, not application services.

- **DECISION-046 · Development Replay & Skip Diagnostics · OWNER-FINAL (2026-09-21)**  
  To ensure reliable developer and reviewer inspection of the entrance sequence without breaking production once-per-tab session behavior, the entrance architecture must support a development-only forced replay parameter (`?intro=1`). Additionally, development console diagnostics must explicitly log which branch evaluated the entrance on page load (session storage flag, media error, `prefers-reduced-motion`, or Save-Data / constrained network).

- **DECISION-047 · Visual QA & Device Emulation Protocol · OWNER-FINAL (2026-09-21)**  
  For all intermediate design iterations and visual checkpoints, Chrome DevTools device emulation across standard viewports (375 × 812, 390 × 844, 430 × 932, 768 × 1024, 1024 × 768) is accepted for visual review. Physical device validation (one real iOS Safari pass and one real Android Chrome pass) is required strictly at final pre-release QA, not during iterative component development.

- **DECISION-048 · Code-Driven Entrance Continuum Superseding Video · OWNER-FINAL (2026-09-24)**  
  The homepage entrance experience is authored and executed strictly as a code-driven SVG/DOM + GSAP continuum experience (`CodeEntranceContinuum`). This supersedes the earlier entrance-video direction in **DECISION-029**. No entrance video (`.mp4`) is fetched or executed on the homepage. The entrance experience enforces accessible Skip controls, immediate Escape-key handling, reduced-motion bypass, dev replay (`?intro=1`), and seamless transition into the logo takeover stage.

- **DECISION-049 · Mobile Phone3D Sizing & Viewport Band Ratification · OWNER-FINAL (2026-09-24)**  
  Supersedes the mobile sizing band in **DECISION-043** where they conflict. Mobile Phone3D width is ratified at approximately 48–53vw (maximum physical width ~207px) rather than the earlier 58–68vw / 270–300px band. This ensures proportionate negative space, eliminates vertical viewport cutoff on compact mobile screens (375–390px widths), and preserves visual balance between the product shell and supporting copy.

- **DECISION-050 · Homepage Logo Architecture (Path 2: RGBA MASTER Lineage & Deferred Replacement) · OWNER-FINAL (2026-09-24)**  
  The existing private RGBA MASTER files (`../ycn-brand-masters/masters/ycn-logo-{dark,light}-transparent-MASTER.png`) are ratified as the authoritative source for entrance and presentation derivatives (`public/brand/ycn-labs-full-{dark,light}.*`, 2048×1669). The canonical navbar marks (`public/brand/ycn-logo-{dark,light}-transparent-448.png`) are retained, establishing a single verified deterministic Lanczos lineage from full-screen presentation through takeover to navbar without background removal. The 23 Sep 2026 opaque 8K files (`Main_YCN_LABS_logo_*_8K.png`) are private alternate renders, not production assets, and are removed from the repository root. Final official logo replacement is established as a separate, independently scoped task following B2 acceptance and documentation closeout.

Append unique IDs only after checking the active log. Never reuse an ID for a different topic. Supersede; do not silently rewrite historical meaning.

### DECISION-051: YCN Labs is a business system, not only a website (Owner, 13 Oct 2026)
Status: Owner-stated strategic direction; does not by itself expand v1.0 scope.
1. YCN Labs is built as the foundation of a scalable business: website → lead capture → client communication → quotations/invoices → integrations → future SaaS.
2. Consent first, from v1.0: each lead stores purpose-specific consent (enquiry handling; separately and optionally, updates about YCN products), the notice version shown, timestamp, source and withdrawal state. Enquiry consent is never reused for marketing. Design to the DPDP Act 2023 and DPDP Rules 2025 now (core notice, consent, security and breach duties apply 18 months after the Rules' publication, i.e. mid-May 2027); legal review before launch.
3. Buy before build: quotations, invoices and CRM start on off-the-shelf GST-compliant tools with YCN templates; own modules only when client volume and revenue justify them.
4. Architecture: one HLD plus a lead/consent LLD (task 11a) precede backend work; module boundaries leave room for CRM, billing and SaaS without building them early.
5. Quality bar: senior-level content from Owner-supplied facts with professional editorial review; a complete design system (colour, type, spacing, motion tokens); accessibility, security and operations to production standard.
6. Every new capability passes its own requirements, design, build and verification gates, justified by customer value, cost, revenue and maintainability.
7. Experience: the public site must feel visionary, modern and product-led — conceptual storytelling of a technology company, never a template or AI-generated look. Governed by Master Plan §7 and the vNext specifications; content and visuals pass Owner acceptance.

### DECISION-052: Gate A — business foundation and initial operating policies (14 Oct 2026)

**Status: OWNER-APPROVED policies (Owner, 14 Oct 2026). Facts marked OWNER-STATED are not independently verified. Items marked OPEN remain release prerequisites and are not approved by this entry.**

**Scope:** Implements Master Plan §14.5 (O-01–O-10) and is subordinate to the existing DECISION-051 / Master Plan §14. This decision does not approve source-code changes, deployment, legal compliance, logo candidates, spending, automatic file cleanup, or public claims unsupported by `docs/YCN_CLAIMS_AND_PROOF.md`.

1. **O-01 — Identity and market.** OWNER-STATED: Operations based in Hyderabad, India; registrations not yet completed. APPROVED: India-first, serving SMEs, especially Tier 2/3 businesses, plus growing companies/startups; INR quotations for Indian clients, selective international enquiries without foreign-office or experience claims. OPEN: Legal contracting entity and registration choice, CA advice, GST/Udyam position, final jurisdiction/company copy. UK/GBP on existing site must be reconciled in the scoped content phase.
2. **O-02 — Offers.** OWNER-STATED: Owner will lead delivery with team support when needed; exact bench capacity unverified. APPROVED: business websites as lead service; selective web applications; suitably scoped automation/integrations; optional paid maintenance. Do not advertise unsupported cybersecurity, ERP, native mobile, digital marketing or 24/7 delivery as proven services. OPEN: Verified capacity, team responsibility, support hours and concurrent workload.
3. **O-03 — Leads.** OWNER-STATED: Domain email and WhatsApp Business reportedly work. APPROVED: primary monitored `hello@ycnlabs.com` when address confirmed; approved WhatsApp Business channel as optional; durable acceptance before receipt; personal response within two working days as **internal target only** until operator/backups and process are verified. Marketing requires separate lawful permission. OPEN: Named lead/backup operators, official public WhatsApp number, authentication (SPF/DKIM/DMARC), inbox testing and staging acceptance.
4. **O-04 — Evidence.** OWNER-STATED: No projects currently approved for a public client portfolio; future permissions will be requested. APPROVED: verified client work with permission, otherwise clearly labeled internal products or concept builds with real scope and limitations. Never invent customer references or numeric results. OPEN: Proof for actual internal examples and future permissions.
5. **O-05 — Commercial and backup boundaries.** OWNER-STATED: Owner intends to maintain client backups until handover, and throughout purchased maintenance terms; operational restore capability not proven. APPROVED: custom INR pricing, 50/30/20 milestone billing template, contracts governing scope, client rights in bespoke deliverables after payment, YCN retained reusable components and applicable third-party licences, proposed 30-day specification-defect correction, and separately paid maintenance. Backup obligations must specify cadence, restore checks, retention, handover and termination. OPEN: Formal contractual/IP/payment approval, CA/legal review, delivery/backups evidence; no blanket ownership or warranty claim in public copy.
6. **O-06 — Privacy.** APPROVED: inactive pre-sales enquiries retained up to 12 months from last meaningful contact, subject to counsel-approved schedules/exceptions; separate records for client/tax matters; notice version and purpose-specific legal basis, separate optional marketing permission off by default, verified privacy contact, controlled rights requests. No automated purge or children's-data collection targeting. OPEN: Explicit retention and policy approval, registered entity, jurisdiction, legal counsel, privacy-contact operation and DPDP/privacy analysis.
7. **O-07 — Interim logo.** APPROVED: existing verified site logo can be considered for launch only following Owner visual acceptance; authoritative logo source untouched. Brand candidate work remains on `wip/brand-export-05`, not brand `main`. OPEN: Visual ruling on exact assets, future approved derivatives; no automatic logo work.
8. **O-08 — CLOSE and Downloads.** AGY-REPORTED: `YCN-DOWNLOADS-VERIFY-01` traced all inventoried unique YCN project work into preserved GitHub/vault archives, including eight older intake entries; six loose copies were not individually hashed before deletion and there was no exhaustive original Downloads manifest, so zero loss beyond inventory is not certifiable. APPROVED: plan-first CLOSE, no automatic deletion/move/overwrite or unreviewed repository pushes, exact per-file manifests and Owner approval, no brand-main push of WIP artwork. RATIFIED: supersedes the automatic deletion and CLOSE push exception in docs/CLOSE_PROTOCOL.md. No guarantee of an exhaustive whole-computer audit.
9. **O-09 — Date and reviews.** OWNER-STATED: Owner can review 10 hours per week. APPROVED: 30 November 2026 provisional planning target, not a public promise; reforecast once based on actual status after business decisions, with production go/no-go unchanged. OPEN: Explicit launch-date approval and feasible delivery forecast.
10. **O-10 — Access and budget.** OWNER-STATED: Owner reports domain/DNS login, Vercel account and working domain-based business mailbox. These do NOT establish correct live project mapping or email-provider admin access. APPROVED: retain the existing modular Next.js/Postgres/Upstash/Resend/Sentry stack; ₹5,000/month candidate ceiling plus separately approved CA/legal and encrypted external backup costs. OPEN: Actual provider-admin/domain permissions, live deployment/repo/branch, Postgres, Upstash, Resend, Sentry, analytics, Search Console and budget authorization. No secrets or personal credentials in the repo.

**Gate A:** COMPLETE for business policy (Owner-approved 14 Oct 2026). OPEN items above remain release prerequisites. Architecture v0.9 stays CANDIDATE; application coding remains paused until Gate E and a separate Owner authorization.


### DECISION-053: Gate B1 — V1 Service Copy and Start a Project Destination (Owner, 15 October 2026)

**Status: OWNER-FINAL (Owner-delegated decisions, 15 October 2026).** The Owner expressly delegated Decisions A and B to the AI review team and directed it to select the sensible approach. GPT adopted the consistent YES/YES recommendation following Claude's review. This approval concerns only the exact V1 content decisions below.

1. **Primary enquiry destination.** The ratified CTA label remains "Start a Project". Its single V1 destination is the existing `/contact` route. Do not create another enquiry system or implement any route change through this decision. Any future redirect or code change requires a separate authorized task.
2. **Two exact Content Spec replacements.** In `docs/YCN_CONTENT_SPEC.md` §3 PATHS-01, replace "Turn an idea or business process into a web, mobile or SaaS product." with "Turn a defined idea or business workflow into a useful web application." In §4 What We Build, Need 4, replace "Web apps, mobile products and SaaS built from a useful first version outward." with "Selected web applications designed around a clearly agreed first version."
3. **Prior ratification preserved.** The §3 Needs Finder description is expressly superseded within DECISION-040's homepage candidate copy. All other DECISION-040 copy, headings, chapter structure and CTA labels remain unchanged.
4. **Completeness and vNext disposition.** These are the only two canonical Content Spec lines changed by DECISION-053, not a claim that no other mobile/SaaS references exist. Existing vNext planning references, including `docs/vnext/03_INFORMATION_ARCHITECTURE_AND_PAGE_PLAN.md` and `docs/vnext/16_PAGE_BLUEPRINTS_DETAILED.md`, remain unchanged and are not automatically approved as public V1 service claims. The complete logged search results will be reviewed during the relevant Gate B1 page pass before implementation.
5. **Authority and messaging.** DECISION-005's order remains: business value → visual example → capability → process → engineering → honest proof → action. DECISION-052 O-02 governs V1 offers; DECISION-003 and DECISION-051 preserve future mobile/SaaS ambitions without representing them as currently proven services. India-first/INR direction and truthful-claims rules remain binding. Legal identity, children's-data wording and privacy notice requirements remain subject to their existing approval gates.

**Scope limitation:** DECISION-053 authorizes only the two specified canonical copy changes and their decision-log recording through this task. It does not authorize application code, redirects, design changes, provider configuration, spending, legal clearance, deployment or a Git push.

### DECISION-054: Gate B1 — Canonical Messaging, India-First Contact and Legal Requirements (Owner, 15 October 2026)

**Status: OWNER-FINAL (Owner-delegated decisions, 15 October 2026).** The Owner delegated the selection of sensible V1 content decisions to the GPT, Claude and AGY review process. This decision records the team's reviewed and agreed scope under that delegation; it does not represent that the Owner personally selected each sentence. It authorizes the specific canonical documentation changes below, not their implementation or legal publication clearance.

1. **India-first business identity.** The approved About operating-location statement is "Based in Hyderabad, India, working with businesses across India." Hyderabad is Owner-stated operational context, not independently verified company-registration or registered-office evidence. DECISION-052 O-01 remains binding.
2. **Problem-first contact.** `/contact` remains the only V1 Start a Project destination under DECISION-053. The approved additional first-step line is "Tell us what is slow, lost or difficult in your business today. We'll tell you plainly what could help and what it would cost, before you commit to anything." Do not imply a guaranteed technical solution. Quotation and scope are agreed before a commercial commitment.
3. **INR and planning defaults.** Indian quotations use INR. No preset V1 monetary budget bands are authorized without a further explicit decision; an optional free-text budget estimate may default to "Not sure yet". The project-type control defaults to "Not sure yet — need guidance on the right digital format", not an assumed website requirement. Do not carry historical GBP bands into V1.
4. **Limited FAQ supersession.** In Content Spec §10, FAQ answer 6 retains the first sentence about the written agreement but replaces "You will always know exactly what code and assets belong to you." with "Before work starts, the agreement sets out plainly what you own and what is licensed." This supersedes only that previously ratified sentence. Client rights, YCN reusable components and third-party licences follow the actual approved agreement under DECISION-052 O-05.
5. **Engineering introduction and claims.** The approved Engineering public introduction is "Technical choices follow the actual problem. Here we explain how we choose technology, the practices behind this website, and how we check them before release." A definite technical performance, conformance, security or reliability claim requires evidence supporting that exact statement in the Claims & Proof Register. Unverified targets and planned architecture remain distinguishable from implemented and staging-verified facts.
6. **Business-directed services and children's data.** The approved candidate public statement is "YCN Labs works with businesses. Our services are not directed at people under 18." It is subject to counsel's approval before publication. No age-verification system, children's-data targeting or automatic purge is authorized for V1. Incidental receipt of a minor's data requires a legally reviewed handling procedure.
7. **Privacy and legal publication requirements.** Privacy and Terms publication requires competent legal review of entity and jurisdiction, applicable Indian DPDP and any other relevant legal duties, purposes/basis, notices, service providers, analytics, retention and rights, marketing permissions, security statements, intellectual-property limitations, affirmative permission for portfolio publication, warranty boundaries and verified contact channels. This decision is not a Privacy Policy, Terms of Service, legal opinion or clearance to deploy existing legal-page copy.
8. **Truthful enquiry acceptance.** A successful visitor receipt must follow committed durable lead acceptance and an affirmative accepted response, not simply HTTP status 200 or attempted email delivery. Preserve the two distinct problem questions in the V1 journey; their clean DTO/API implementation, append-only processing evidence, atomic deduplication and recovery tests remain under Architecture v1.0 and Task 12. Redis is not the durable acceptance record.
9. **Authority preserved.** DECISION-040 is superseded only as expressly identified here, DECISION-053 remains binding, and all other ratified copy remains unchanged. Historical vNext blueprints are preserved. H-03 homepage chapter implementation and the W-06 five-panel layout disposition remain separately governed by Gate E. No website-code, infrastructure, provider, migration, spending or release authorization is granted.

**Scope limitation:** DECISION-054 authorizes only the specified changes to `docs/YCN_CONTENT_SPEC.md` and `docs/YCN_DECISIONS.md` through the bounded task `YCN-B1-DEC-054-01`. Publication of legal text, application implementation and Git push remain separately gated.


### DECISION-055: Lean Launch, Preserved V2.0 Scope and Business Proof

**Status: ADOPTED by Owner, 18 Oct 2026**

**Effective on approval:** From acceptance through the June 2027 review; commercial focus to October 2027.

**Precedence:** Supersedes *delivery priorities and routine review/demo procedures* only to the extent explicitly described. Previously approved business policies and security, privacy, data-integrity, brand, frozen-system, main-merge and deploy authority are preserved. Keep Master Plan §14 and existing Task IDs.

## 1. Direction and success definition

**The website is a tool to help a small studio earn trust and start conversations, not an enterprise software platform to administer.** Finish the actual current Site V2 codebase as a lean, honest, responsive, commercial studio site; prove the visitor can contact YCN; show only genuine attributable work; and initiate client outreach immediately. June 2027 is a decision about V2.0, not a mandate to build it.

Success by January 2027 is measured with evidence: a live working studio site, verified customer-contact path, genuinely working demonstration or client project, regular outreach, proposals and an initial paid engagement if demand supports one. There is no guaranteed conversion, revenue, Lighthouse score or customer count.

## 2. Eight consolidated amendments to the previous strategy

**A1 — Proportional reviews and GitHub PRs.** AGY remains the only local workstation builder. For routine, bounded work use **one independent reviewer** (GPT or Claude, alternating). Review the actual GitHub diff plus tests; Owner authorizes merge into `main` and any deployment. Elevate independently for data migrations, security, sensitive customer data, legal publication, destructive operations and live production. A single PR is the communication center instead of forwarding transcripts. Owner must ratify changes to standing three-seat rules and explicitly scope any WIP push delegation.

**A2 — Keep integrity; consolidate tests, don't just delete them.** Task 12's minimum five *smoke journeys* are: valid durable acceptance plus tested notification; DB unavailable gives truthful failure; email/status-update fails after commit yet acceptance remains true and recoverable; concurrent retries yield one stored lead, original reference and no duplicate email; malformed/invalid input is rejected. The existing architecture's 12 staging scenarios still include consent, provider failure, analytics, retention, operational recovery and rollback. Group by risk and avoid repeating tests, but do **not** silently waive requirements for a publicly active custom form. If verified staging remains blocked, propose a **separately approved** direct-email/WhatsApp contact path that never falsely claims server-side receipt, and disable the unfinished custom form.

**A3 — Bounded pilot projects, not speculative free work.** Aim for small, realistically priced pilot work with explicit written scope, milestones, acceptance, revision limits, publishing permission and truthful attribution. Discount only when the exchange is commercially reasonable. Never promise a fixed price or a two-week delivery without estimating and verifying capacity.

**A4 — Recovery with accurate labels.** First verify critical source and private records are preserved. The `proof/` subset is not the whole 18.9 GB master. Local Restic snapshots to `/mnt/workSpace` are optional convenience recovery on the **same physical SSD**. A second physical/off-device copy is the stronger resilience measure but remains deferred by Owner pending an explicit ruling. No unreviewed `ycnbackup` installation, source deletion, pruning or scripted full-folder move.

**A5 — No invented pricing, metrics or capabilities.** The business foundation specifies India-first positioning, **custom INR quotes**, and a proposed 50/30/20 commercial framework—not publicly authorized price bands, a ₹35,000 one-size-fits-all offer or unmeasured 99/100 Lighthouse promises. Measure performance, demonstrate actual scope and cost the first project before publishing pricing promises. Retain claims register.

**A6 — Launch with authentic evidence, not a portfolio deadline.** The YCN Labs site itself may be a truthful internal project **once it is live**, with verified code, measured performance, limitations and test outcomes. A working local-business pilot or an honestly labelled independent demonstration may be added when complete. Do not block launch waiting for two or three invented case studies or purchased testimonials.

**A7 — Parking lot by pointers, not duplicate copies.** Create one `docs/V2_PARKING_LOT.md` on Site V2 `main`, pointing to current canonical documents, historical SHAs, WIP branches and private vault locations; keep existing files and evidence intact. A scope-freeze Git tag goes on the exact **Owner-adopted scope commit after approved integration**, not on the old governance merge. Do not move/copy hundreds of files into a second archive or delete original records.

**A8 — Minimal administration, real business setup.** No daily full governance reviews, hours tables, cold-start-generator rollout or ordinary typo deviation numbering. Keep a short native Git preflight, single scoped task, raw necessary test evidence, one reviewer, actual approval and a truthful close note. Log material destructive, provenance, security, privacy or wrong-push incidents. Consult an India-qualified CA before commercial invoicing for the actual legal form, GST/RCM on foreign SaaS, TDS classification, invoices, accounts and tax thresholds; don't codify unverified tax interpretations or defer essential setup to 2027.

## 3. Immediate V1 deliverables (keep existing task IDs)

| Task | Ship/resolve now | Explicitly *not* required for the first launch |
|---|---|---|
| `03` | Record source and recoverability risk, a safe minimum recovery method and honest limits; implement local automation only if specifically approved | Backup-dashboard programme, automatic pruning, invented whole-master backup claims |
| `04` | Inspect the historical live-claims hotfix Preview, then Owner decides promote/hold separately | Direct merging of historical private site into Site V2 |
| `07` | Owner visually accept or reject the preserved navigation WIP; test and integrate only if approved | New multi-round glow/CTA exploration |
| `08` | Fix actual Capability-03 overflow at 1024px and verify at 375px plus desktop | New page architecture |
| `09` | Correct only verified severe visual, motion, accessibility and mobile performance defects | Additional cinematic scene invention |
| `10` | Honest India-first services, contact and identity; GBP/UK metadata cleanup; no fabricated projects, price bands or service guarantees | New blog, multilingual funnel, CMS |
| `11` | Use only explicitly Owner-approved logo/brand assets, with actual source/licensing rights | All future crop/derivative campaigns |
| `12` | Fix false-503, atomic per-intent idempotency and original-ID recovery; staging acceptance or verified fallback contact | CRM, notification dashboard, marketing funnel tracking |
| `13–14` | CI, real phones/375px, keyboard/theme/reduced motion, credible performance checks; show a few real owners the site | A new formal user-research programme |
| `15–16` | Verify privacy, operators/inbox, commercial hosting, alerts, rollback/cutover and obtain exact-SHA Owner deploy authorization | Unverified commercial claims, automatic production deploy |
| `17` | Basic postlaunch monitoring, inbox response ownership and incident recovery | Custom internal operating suite |

No new Task 18/19 is silently created. Deferred OI-19 items stay indexed with reopen evidence.

## 4. Release acceptance: ten outcome-based checks

1. Exact release SHA is clean; lint, types, tests, build, secret scanning and scoped regression checks pass.
2. Public identity, service scope, portfolio/project provenance, copy, India market and currency/metadata are truthful.
3. All critical routes, main CTA, keyboard, links, responsive layouts at 375/1024px, both themes and reduced motion work on real devices.
4. The actual customer contact route is tested end-to-end, accurately distinguishes *stored* from *not stored*, and reaches a monitored human (or an explicitly approved tested fallback replaces the custom form).
5. Real email sender/inbox and DNS authentication work **if the selected route sends email**; an accountable lead/backup operator owns failures.
6. Public notices, terms, privacy contact, retention, marketing permissions and data-processing disclosures are accurate and receive applicable professional/legal review.
7. Mobile performance is measured on a representative physical phone and agreed test profile; no fabricated Lighthouse/Core Web Vitals claims.
8. Secrets, essential abuse controls, error/uptime alerts and incident response responsibility are verified for the actual environment.
9. The selected commercial hosting plan, exact repository/branch, staging, domain/DNS cutover, rollback and relevant data recovery are verified; no automatic unapproved deployment.
10. Owner visually accepts the **actual** candidate and issues an explicit separate deployment decision for the exact commit and environment; postlaunch smoke test and follow-up operator are scheduled.

The 143-item control list stays as historical reference and a source of risk-specific checks, not a daily daily sign-off requirement.

## 5. Timeboxed execution

| When | Work | Proof of progress |
|---|---|---|
| **18–20 Oct 2026** | Owner adopts scoped decision; single no-delete source index and canonical reconciliation prepared/reviewed; Task 07 visual verdict; first customer-contact conversations start | Adopted SHA, one approved PR, owner decisions, outreach log |
| **19–25 Oct** | Authorized Task 12 bug fix on isolated WIP, Task 08 overflow preflight, staged lead operator access; select actual V1 contact path | Code diff, targeted tests, real staging blockers named |
| **26 Oct–1 Nov** | Task 10 copy, metadata/INR correction, logo decision, honest Work page plan, privacy wording and real-device perf sampling | Reviewed route-level changes and factual screenshots |
| **2–8 Nov** | Contact staging or fallback acceptance, responsive/perf corrections, monitoring and hosting/cutover preparation | Working verified Preview, real enquiry, measurable page results |
| **9–15 Nov** | Ten release outcomes, Owner acceptance, controlled production cutover only when safe | Exact live SHA, customer journey smoke, rollback path |
| **16–30 Nov** | Existing fallback launch checkpoint if critical issues hold the accelerated target; begin/continue external pilot | No falsely rushed go-live, signed small pilot scope |
| **Dec 2026–Jan 2027** | Outreach, deliver scoped pilot, publish verified work; lean studio maintenance | Conversations → proposals → paid work, attributable case evidence |
| **Feb–May 2027** | Repeat what sells, define viable optional client maintenance, track costs/revenue | Measured delivery effort, invoices and support obligations |
| **June 2027** | Decide whether to invest in V2.0 using demand, lead volume, repeat asks, cash, and capacity | Continue V1, make one targeted enhancement or explicitly start V2.0 |
| **Jul–Oct 2027** | If justified, build one V2.0 improvement at a time; otherwise prioritize client delivery | Incremental customer value rather than new imagined platform scope |

**Commercial experiment:** list 30 warm contacts; make ~10 relevant personalized outreaches weekly; record *replies, conversations, proposals, paid wins, revenue collected* in one simple sheet. Do not wait for site launch to initiate genuine conversations. Spend at most about 3 hours/day of your own time on the YCN marketing site during launch and ~3 hours/week on routine site upkeep afterward (exceptions for incidents).

## 6. Source-control and Owner authority

1. One builder (AGY), one independent reviewer for ordinary approved tasks; elevated appropriate reviewers when safety/customer-data/legal/release risks demand. One PR per bounded change. Reviewer should inspect the actual diff, tests and impact—not re-review other reviewers' prose.
2. AGY cannot author or revise GPT/Claude standalone visual demos. Proposed narrower demo requirement applies only after Owner approves the change to OI-18. Approved demo is not authorization for coding or release.
3. Owner explicitly authorizes protected merges, public pushes where required by standing rules, schema migrations, deletions, file moves, spend, frozen-system edits, live hotfixes and production releases. PR creation or WIP push is allowed only within the exact delegation granted by the Owner.
4. Existing foundation/historical records remain recoverable. No blanket `git clean`, `reset`, `restore`, bulk moves, or new source-of-truth duplicate files.
5. A new control/process document is added only to remedy a demonstrable operational risk or an actual approved decision. No governance ceremony for its own sake.

## 7. Adoption words (Owner only)

`ADOPT DECISION-055: lean-launch scope and operating changes as written in this candidate. Authorize AGY to prepare a docs-only canonical reconciliation on a new WIP branch for one reviewer. Do not move/delete files, commit/push/merge/deploy, spend, install timers, change frozen systems or run database migrations without separate approval. After integration, prioritize Task 12 and actual customer outreach.`

If the Owner wants to allow a WIP commit/push for that single doc reconciliation, grant it explicitly with its allowed file list. Do **not** treat the candidate as adopted merely because other AI seats recommend it.

**Evidence boundary:** All launch dates, customer count and price conclusions above are targets/hypotheses, not verified results.

### DECISION-055 Amendment 1: Local Builder Role Change (Owner, 4 Nov 2026)

**Status: ADOPTED by Owner.** Decided in the Owner's 4 Nov 2026 handover; this record authorized by the Owner on 5 Nov 2026. The DECISION-055 text above is preserved unchanged as the historical record.

1. **Builder.** Local Claude Code, running in VS Code on host `YCN-labs`, replaces AGY as the sole local workstation builder and execution seat. This amends the sentence in A1 that names AGY as the only local workstation builder, §6 item 1 ("One builder (AGY)"), and every DECISION-055 reference to AGY preparing changes or opening PRs. The §6 item 2 demo rule is not amended here; it remains an OI-18 matter for a separate Owner ruling.
2. **Review.** Each PR has exactly one independent reviewer, designated by the Owner. GPT reviews PRs authored by local Claude Code. A separate Claude chat may review only work it did not author. This replaces "GPT or Claude, alternating" in A1.
3. **Authority.** The Owner alone authorizes merges, deployments and releases, as already set out in §6.
4. **AGY.** AGY is retired from project execution. Its installed tools, configurations, skills, MCP setup, records and proof are preserved; nothing is deleted.
5. **Scope.** No other DECISION-055 amendment, approval rule, safety rule, evidence rule or frozen-system protection changes.

### DECISION-055 Amendment 2: Local Executor Reassignment and Governance Synchronization (Owner, 14 Nov 2026)

**Status: ADOPTED by Owner.** Decided in the Owner's 14 Nov 2026 review and execution instruction. The DECISION-055 and Amendment 1 texts above are preserved unchanged as the historical record.

1. **Local Executor.** Google Antigravity (AGY), running on host `YCN-labs`, is restored and designated as the sole local workstation executor and builder seat. This supersedes DECISION-055 Amendment 1 item 1 and item 4's statement that AGY is retired, while keeping Amendment 1's preservation of AGY's installed tools, configurations, records, and proof.
2. **Independent Review.** GPT is the designated independent reviewer for PRs authored by AGY, unless the Owner designates another. This supersedes DECISION-055 Amendment 1 item 2.
3. **Research and Advisory Seat.** Claude (chat) is designated as the independent research and strategic advisory seat, authoring strategy briefs, legal analysis, test protocols, and architectural guidance without direct local file execution.
4. **Local Claude Code Preservation.** Local Claude Code is no longer an execution seat. Its installation, configuration, notes and past proof are preserved; nothing is deleted. It does not edit, commit or push in YCN repositories without a new Owner ruling.
5. **Owner Authority Preserved.** The Owner alone authorizes PR preparation, branch creation, commits, pushes, merges, deployments, releases, spending and file deletions. AGY may execute a protected operation only after the Owner explicitly authorizes that specific operation. Approval to draft or review does not authorize committing, pushing, merging, deploying, spending or deleting.
6. **Verifiable Evidence Standard.** Claims about current repository files, Git state, runtime behaviour, tests and tool execution must be supported by verifiable evidence, including relevant command output and exit codes, exact file and line references, pinned GitHub SHAs, CI runs or preserved proof artifacts. Legal and research findings require authoritative citations. Earlier evidence must retain its date and limitations and must not be represented as a fresh test. Owner-provided facts are identified as Owner-stated. Agent memory or narrative summaries alone are not verification. Failed commands and their consequences must be disclosed. Inaccessible sandbox paths must be reported as `NOT VISIBLE IN SANDBOX`.
7. **Scope.** All other approval rules, safety boundaries, design tokens, test requirements, frozen-system protections, and close protocols remain binding and unchanged.

### DECISION-048 Amendment 1: Interim First-Impression Correction (Owner, 9 Nov 2026)

**Status: ADOPTED by Owner — temporary.** Owner ruling of 9 Nov 2026, given after the read-only UI/UX audit (YCN-UI-AUDIT-01) and GPT's independent review. Task: `YCN-FIRST-IMPRESSION-01`. The DECISION-048 text above is preserved unchanged.

1. **Why.** The entrance film currently played on the homepage shows "Mobile App" and "SaaS Platform", which are outside the approved V1 services (DECISION-052 O-02, DECISION-053), plus garbled AI-generated text. Playing an `.mp4` entrance also conflicts with DECISION-048. The Hero's team/office photograph does not represent YCN Labs or its customers.
2. **Entrance (VF19 / INPUT-GATE-01 exception).** Until a truthful entrance is separately approved, every homepage visit takes the existing returning-visitor path: no entrance stage, no film request, no input lock, and the navbar and Hero are visible from first paint. This is controlled by one switch, `ENTRANCE_INTERIM_BYPASS` in `components/homepage/vnext/entrance-interim.ts`.
3. **Hero (HOME-01C exception).** The team/office photograph is removed from the Hero. The existing device image is kept and the media column is rebalanced around it. Approved copy, CTAs, colours, typography and interactions are unchanged.
4. **Preserved.** No file is deleted. The films, logo assets, `BrandContinuumStage`, `BrandContinuumFilm`, `CodeEntranceContinuum` and the team photograph file all remain in the repository, and the bypass is reversible.
5. **Intended direction unchanged.** DECISION-048 (code-driven SVG/DOM + GSAP entrance) remains the intended architecture. Re-enabling any entrance, or replacing the Hero image, needs a separate Owner approval.
6. **Scope.** The exceptions cover only the entrance and Hero components named above. Every other frozen system (NAV-07, POLISH-TYPE-01 and the rest) is unchanged.

### DECISION-048 Amendment 1 — Update: Hero Restored (Owner, 9 Nov 2026)

**Status: ADOPTED by Owner.** Task: `YCN-HERO-RESTORE-01`. This updates item 3 of DECISION-048 Amendment 1 only; the amendment text above is preserved unchanged as the record.

1. **Hero.** After reviewing two-visual alternatives (a connected phone-and-dashboard illustration, and the device photo with a requests card), the Owner chose to restore the previous two-image Hero exactly as it was before PR #24: the team/office photograph plus the device image (HOME-01C as of 28 Sep 2026).
2. **Entrance unchanged.** The entrance film stays bypassed under item 2 of the amendment.
3. **Image check.** The office photograph was inspected at full size (1672×941) before restoring: it contains no readable text, signage or logos. Its style suggests it may be AI-generated, like the entrance film. Its source and licence remain unconfirmed: the pre-launch item in `docs/BACKLOG.md` (Task 11) still applies.
4. **Honest representation.** The Owner confirmed working with real collaborators. The Hero photograph must not be described anywhere as the YCN Labs team or office.

### DECISION-048 Amendment 1 — Update: Non-Overlapping Hero (Owner, 9 Nov 2026)

**Status: ADOPTED by Owner.** Task: `YCN-HERO-STACKED-01`. The Owner chose layout 2 from three private non-overlapping previews. This updates the Hero composition only; the records above are preserved unchanged.

1. **Hero (HOME-01C exception).** Both photographs stay, and neither covers or hides the other. Desktop: headline and CTAs on the left; on the right, a staggered stack (Owner choice C after reviewing the first build): the device photograph above and to the left, the office photograph below and to the right, at the same width with a 28px gap and softer shadows that do not reach the other photograph. The device photograph is shown at 4:3 on desktop (empty desk trimmed; phone, hands and laptop kept); the office photograph is uncropped at every width.
2. **Tablet and mobile.** Tablet: the two photographs side by side at equal height, both uncropped. Mobile: headline and CTAs first, then the device photograph, then the office photograph.
3. **Unchanged.** Copy, CTAs, typography, colours, borders and alt text are unchanged. The entrance film stays bypassed, the image files are unchanged, and the pre-launch source/licence check in `docs/BACKLOG.md` still applies.

### DECISION-048 Amendment 1 — Update: Overlapping Hero, Content-Safe (Owner, 9 Nov 2026)

**Status: ADOPTED by Owner.** Task: `YCN-HERO-OVERLAP-01`. The Owner preferred the depth of the original overlapping Hero over the stacked versions, and chose option A from private previews. This replaces the stacked/staggered composition recorded in the update above; that record is preserved unchanged.

1. **Hero (HOME-01C exception).** The office photograph sits top-right, uncropped; the device photograph sits bottom-left in front of it. The device photograph overlaps only the empty bottom-left sideboard and floor of the office photograph (about the left 20% and lower 36% of the image). No person, face, screen or laptop is covered. The same composition scales down to tablet and mobile.
2. **Hover zoom removed.** The photographs are not links, so they no longer zoom on hover.
3. **Unchanged.** Copy, CTAs, typography, colours, alt text and image files are unchanged. The entrance film stays bypassed, and the pre-launch source/licence check in `docs/BACKLOG.md` still applies.

### DECISION-056: Homepage Hero Headline Harmonization and CI Playwright Browser Testing Policy

**Status: ADOPTED by Owner, 17 Nov 2026**  
**Task:** `YCN-INNER-PAGES-01` (PR #40)

1. **Homepage Hero Headline.** The current R2 homepage H1 `"Websites that earn trust. Software that saves time."` is formally ratified as the production homepage headline, harmonized across `components/r2/HomepageR2.tsx` and `docs/YCN_CONTENT_SPEC.md` §3. This supersedes the earlier DECISION-040 baseline headline (`"Websites and software. Built around your business."`), which is preserved for historical record.
2. **Chromium Playwright Browser Testing in GitHub CI.** The full Chromium Playwright test suite (38 tests) is integrated into automated GitHub CI (`.github/workflows/ci.yml`) to run on every push and pull request to `main`. This supersedes the 13 November 2026 local-only browser testing policy recorded in `playwright.config.ts`, which is preserved for historical record.
3. **Preserved Authority.** All other architectural, brand, and governance decisions (including DECISION-054, DECISION-055, and frozen systems) remain in full effect.

### DECISION-057: Five-Seat AI Delivery Model, Numbered Routing Protocol, and Faster Delivery Governance

**Status: ADOPTED by Owner, 18 Nov 2026**  
**Task:** `YCN-OPS-PLAYBOOK-01`

1. **Ratification of the Five-Seat Delivery Model.** The Owner formally ratifies the five-seat operational model detailed in `docs/YCN_AI_DELIVERY_PLAYBOOK.md`, defining explicit division of labor across AI assistants:
   - **#1 Working Claude (Strategy, Content & Commercial):** Sole owner of strategy briefs, legal/privacy analysis, commercial positioning, and approved public copy drafting.
   - **#2 Working GPT (Tech Lead & Diff Reviewer):** Sole author of consolidated execution instructions for AGY, technical architecture design, independent diff review of AGY PRs, and GitHub Actions CI log verification.
   - **#3 AGY (Workstation Builder & Local Executor):** Google Antigravity running on host `YCN-labs`. Sole local workstation builder, branch creation, local edits, tests, commits, pushes, and draft PR preparation.
   - **#4 Claude Judge (Design, A11y & Content Compliance):** Independent critique on visual craft, accessibility (WCAG), copy compliance, and operational risk analysis.
   - **#5 GPT Judge (CI, Security & Final Technical Gate):** Independent verification of automated GitHub Actions logs, security/gitleaks scanning, and final technical merge recommendation.
   - **Owner:** Sole decision maker and operational authority for releases, merges, deployments, spend, and protected actions.
2. **Numbered Routing Protocol.** All intra-team communication adheres strictly to the numbered routing system (#1 through #5). Every turn ends with the mandatory 4-line routing block (`STATUS`, `SHARE TO`, `PURPOSE`, `OWNER ACTION`). The Owner forwards messages strictly to the designated recipient number, eliminating redundant broad broadcasts.
3. **Faster Delivery Governance.** AI seats operate proactively as senior leads: anticipating dependencies, pre-drafting reviews, defining exact verification criteria, and proposing the single next logical task. Routine GitHub PR metadata management (titles, descriptions, readiness state) is delegated to AGY upon explicit proposal and Owner approval.
4. **Routine AGY Reporting Standard.** AGY reports are concise and strictly factual: commit SHA, changed files, summary of changes, and evidence links. Terminal outputs and CI results are never reconstructed or paraphrased; automated GitHub Actions logs (`quality`, `gitleaks`) are the sole authoritative evidence for CI status.
5. **Private Vault Operational Archive.** Internal operational templates, improvement ideas, and handover records are maintained in the private master vault (`YCN_LABS_MASTER/02_BUSINESS_OPERATIONS/AI_DELIVERY_SYSTEM/`), completely isolated from the public Git repository.
6. **Preserved Authority.** All frozen systems, design tokens, safety boundaries, and the Owner-only exact-SHA merge formula (`Approved, merge PR #<number> at <full reviewed SHA>`) remain strictly binding and in full effect.

### DECISION-057 Clarification: Major Milestone Completion, Progress Dashboard, and Safe CLOSE (Owner, 18 Nov 2026)

**Status: ADOPTED by Owner, 18 Nov 2026**  
**Task:** `YCN-OPS-PLAYBOOK-01` (Milestone & Safe-CLOSE Amendment)

1. **Major Milestone Completion Gate.** A major milestone is defined strictly by an Owner-accepted, verifiable business or engineering outcome (merged PR on `main` with passing GitHub CI/Gitleaks, verified deployment, or Owner-approved deliverable). At milestone completion, #2 Working GPT provides a concise delivery briefing with standardized fields (JUST COMPLETED, LAST THREE COMPLETED, CURRENT WORK, NEXT THREE TASKS, COMPLETED/PENDING counts, PROGRESS PERCENTAGES, BLOCKERS, CLOSE RECOMMENDATION, OWNER ACTION).
2. **V1 Milestone Baseline.** The V1 delivery program is summarized into a fixed 15-milestone baseline in `docs/BACKLOG.md` (M01–M15; with `MEDIA-01` tracked in parallel outside the launch denominator). Milestone completion progress is measured as accepted milestones / 15 (currently 4/15 = 26.7%). The baseline denominator is fixed at 15 and requires explicit Owner approval to revise. (History note: An initial draft proposing 14 milestones at 28.6% was superseded before merge). Detailed readiness continues to be tracked separately through the 143-point checklist in `docs/YCN_READINESS_CHECKLIST.md` (currently 33/143 = 23.1%; 110 unchecked, 24 Owner gates).
3. **Safe Session CLOSE Contract.** Only the Owner's explicit command `CLOSE` triggers closure; sessions never close automatically. A safe CLOSE is routinely recommended at an accepted major milestone, but may be requested mid-task via safe checkpointing without false completion claims. Zero direct pushes to `main`, zero AGY merges. Unmerged status is safely recorded in the private vault handover (`PRIVATE_SEAT_HANDOVERS.md`).
4. **Judge Role Clarification.** #2 Working GPT is the sole author of execution briefs and designated reviewer of normal AGY-authored PRs. #4 Claude Judge and #5 GPT Judge are convened for independent risk evaluation at material design, personal data, legal, security, or release gates, or upon Owner request. Judges advise and assess risk; they have no merge, commit, or approval authority.
5. **Scope Distinction.** CLOSE ends a working session safely; it does NOT mean the entire YCN Labs project is finished.

### DECISION-058: Staging-Only Hosting Provider Selection (Netlify) and Operational Isolation Boundaries

**Status: ADOPTED by Owner, 18 Nov 2026**  
**Task:** `YCN-STAGING-DEPLOY-01` (Milestone M05 Acceptance)

1. **Staging Provider Selection.** The Owner has designated and verified Netlify as the isolated staging host (`ycn-labs-site-staging`) for private review builds of `ycn-labs-site` deployed from verified `main@d9b1039`.
2. **Strict Operational Boundaries.** Staging deployment is authorized solely under verified access controls:
   - Default project and preview visibility configured as Private; search engine indexing disallowed via `robots.txt`.
   - Staging environment variables configured exclusively with synthetic/preview values; zero production database, Redis, or Resend credentials provisioned.
   - Automatic publishing locked; deploy logs configured as Private; Git-based deployment enforcement enabled.
   - Fail-closed contact boundary active: preview contact form displays warning notice with disabled submit; synthetic POST requests receive HTTP 503 without storing enquiries or triggering notifications.
3. **No Production Hosting or DNS Decision.** This decision does NOT authorize production deployment, DNS changes, or public launch on Netlify. Production hosting, domain cutover, and live credentials remain separate Owner gates.
4. **Preserved Authority.** All frozen systems, design tokens, security boundaries, and Owner merge controls remain in full effect.

### DECISION-059: Adoption of Candidate 04 Hero Polish & Six-Capability Showroom Architecture (Owner, 20 Nov 2026)

**Status: ADOPTED by Owner, 20 Nov 2026**  
**Task:** `YCN-M08-A-FOUNDATION-01` (Milestone M07 Ratification & M08 Architecture)

1. **Approved Homepage & Hero Architecture.** The Owner formally ratifies the architecture established in `YCN_M07_Candidate_04_Hero_Polish.html` (SHA-256: `d779c92af7b339ec9146118c381e8c37d4219f9d86f561706e121852249e748f`):
   - **Hero Section:** Lightweight two-device composition (landscape laptop + overlapping portrait phone) showcasing an example online store (*Shop.*) with original vector artwork.
   - **Hero Copy & Transparency:** Approved H1 (*"Websites that earn trust. Software that saves time."*), supporting reassurance (*"You don't need a technical brief to start."*), and ratified shop copy (*"Showcase your products."* / *"Discover products in a responsive online shop."*). Accompanied by accessible caption: *"Example shop. Not a real business or client."* and screen-reader description: *"Example shop on a laptop and a phone. See the interactive examples below."*.
   - **Showroom Section:** Separate interactive product showroom section below the hero (*"Explore what we can build"*), featuring an accessible 6-button selector grid (W3C APG Tablist) and dedicated device stage.
2. **Commercial Scope vs. Fictional Demonstrations.**
   - **Commercial Services Scope:** YCN Labs and its team offer and deliver all six core digital product capabilities: (1) Websites, (2) Web apps, (3) Automation, (4) CRM & admin, (5) Online stores, and (6) Learning platforms. If a client needs any of these, YCN Labs delivers it.
   - **Demonstration Business Disclosures:** All simulated businesses shown inside the interactive device demonstrations (*Example Home Repairs*, *Example Home Supplies*, *Example Learning Hub*, and *Shop.*) are fictional illustrative examples created exclusively for demonstration purposes so no visitor mistakes them for past client work.
3. **Development Isolation Boundary (`/m08-preview`).** To maintain production integrity and prevent unlaunched showroom states from polluting the public homepage before all interactive device interiors are completed, the M08 components are previewed via a dedicated development-only route (`/m08-preview`). This route strictly returns HTTP 404 (`notFound()`) in production, Netlify staging, branch deploys, and deploy previews.
4. **Preserved Authority.** The public homepage (`app/page.tsx`), header navigation, contact safety boundaries, and frozen systems remain untouched until all six device demonstrations and accessibility reviews are formally accepted.

### DECISION-060: M10-A Content Alignment — Six Outcome-Led Service Cards, Eight Business Situations & First Guide Refinements (Owner, 3 Dec 2026)

**Status: ADOPTED by Owner, 3 Dec 2026**  
**Task:** `YCN-M10-A-CONTENT-ALIGNMENT-01`

1. **Approved Visual & Copy Reference.** The Owner ratified `YCN_M10A_Content_Review_Candidate_01.html` (`26,208` bytes, SHA-256 `2a563f5412eac761d2edad5ac426e63db1ff77f6c80047a7d6a380b8448257c1`, decision `M10-A COPY AND DEMO PASS`) for exact wording, layout, and interactions.
2. **Homepage `#what-we-build` Reconciliation with `DECISION-021`, `DECISION-052 O-02` & `DECISION-059`.**
   - Expands homepage `#what-we-build` from three cards to six equal-width cards (`3` desktop / `2` tablet / `1` mobile columns): `01 / BUSINESS WEBSITES`, `02 / WEB APPLICATIONS`, `03 / AUTOMATION`, `04 / CRM & ADMIN`, `05 / ONLINE STORES`, and `06 / LEARNING PLATFORMS`, all linking to `/contact`.
   - **Outcome-First Alignment (`DECISION-021`):** Preserves `DECISION-021`'s outcome-first communication rule — each card leads with the customer/team outcome headline while the numbered capability category serves as secondary orientation.
   - **Commercial Offer Alignment (`DECISION-059` vs `DECISION-052 O-02`):** `DECISION-059` previously expanded YCN's active commercial service scope to all six digital product capabilities beyond the four-item baseline in historical `DECISION-052 O-02`; this reconciliation does NOT authorize unsupported services or claims of prior client delivery. Historical decisions remain preserved.
3. **`/what-we-solve` Expansion & Accessible Naming.** Expands `SituationExplorer` to eight situations (adding `07 / ONLINE STORE` and `08 / LEARNING PLATFORM`, correcting Card 05 build copy to remove the duplicated sentence, updating the region label to `"Eight common business situations"`, updating button accessible names to `Select` / `Selected situation <num>: <quote>`, and aligning the `/what-we-solve` metadata description).
4. **First Guide Draft Boundary (`before-you-rebuild-your-business-website`).** Applies the five Owner-approved editorial refinements (numbered 1–6 opening checklist with later list kept unordered, and the four wording updates) strictly as an unpublished `draft` with no `reviewedOn` date; publication and SEO belong to separate task `M10-B`.
5. **M09 Closure & Prospective Scope Retention Record.** Records Owner acceptance of M09 (PR #52 merged on `main` at `1f7a5bbc749e06338c831934452e5ff13f760978` on 30 Nov 2026) and preserves prospective Owner retention (not retrospective authorization) of the three M09-C deviations (`#C2410C`, `Header.tsx` `prefetch={false}`, and `__tests__/m08-foundation.test.tsx`).

### DECISION-061: M10-B First Approved Editorial Guide, Contextual Discovery & Release-Candidate SEO (Owner, 3 Dec 2026)

**Status: ADOPTED by Owner, 3 Dec 2026**  
**Task:** `YCN-M10-B-FIRST-GUIDE-PUBLICATION-01` (following M10-A PR #53 merge at `af0df1fd0da92f8e6a2812116ee58a0466074525`, 3 Dec 2026 15:42 IST)

1. **Approved Reference & Execution Authorization.** The Owner approved the M10-B editorial decisions on 3 Dec 2026, ratified `YCN_M10B_Publication_Review_Candidate_01.html` (`18,854` bytes, SHA-256 `74313b81da1d5f9181f55198760031618b2a0ba105307dec53e67dbd122ebcce`, ruling `M10-B DEMO PASS`), and separately issued `OWNER EXECUTION AUTHORIZATION` for `YCN-M10-B-FIRST-GUIDE-PUBLICATION-01`.
2. **Release-Candidate Publication vs. Actual Public Launch.** Marking `before-you-rebuild-your-business-website` `status: 'published'` in `lib/ycn-growth-content.ts` (with `reviewedOn: '2026-12-03'`) establishes editorial eligibility inside the unlaunched release candidate only. It does NOT claim `ycnlabs.com` has launched or been publicly indexed. Actual public `publishedOn` (and Schema.org `datePublished`/`dateModified`) remain omitted until real public launch is verified and authorized (M15). No production deployment or legal clearance is implied or authorized.
3. **Approved Byline, SEO & Contextual Discovery.** Sets visible author line `Yaseen · YCN Labs`, removes `"Clear advice, no sales guarantee"`, applies approved unbranded leaf SEO title (`Before you rebuild your website: 6 things to check`), description, `https://ycnlabs.com` canonical URL, Open Graph/Twitter article metadata, and truthful Schema.org `Article` JSON-LD (`Person` `Yaseen`, `Organization` `YCN Labs`). Adds `Read: Before you rebuild your website` linking to `/blog/before-you-rebuild-your-business-website` inside Situation 05 (`quiet-website`) only, outside its selection button, while leaving navigation (`NAV-07`), Footer, and remaining situations untouched.
4. **Hardened Draft & Environment Isolation.** Tightens `isEditorialPreviewEnabled()` so `YCN_EDITORIAL_PREVIEW=1` permits draft preview strictly inside local loopback `NODE_ENV=development` (refusing production, staging, preview, hosted `NETLIFY`/`VERCEL`/`CI`, unknown, or conflicting env values). Requires explicit `NEXT_PUBLIC_SITE_ENV=production` (ignoring legacy `NEXT_PUBLIC_ENV` fallback) for `/blog` indexability and `/blog` sitemap entries. All remaining three guides remain unchanged (`draft`) and HTTP 404 in hosted/production builds. Preserves `DECISION-060` and prior decisions.
5. **Option A Copy Correction Addendum (Owner, 3 Dec 2026):** Following Seat #4's `CONDITIONAL PASS` and Owner `OWNER EXECUTION AUTHORIZATION` (Option A), removes `<section aria-labelledby="learning-more">` (which promoted `/gallery` and referenced `"verified YouTube or Instagram posts"`) from `app/blog/page.tsx` with no replacement copy. Leaves `app/gallery/page.tsx` unmodified (`noindex, follow`, excluded from `/sitemap.xml`), and tracks hiding or replacing `/gallery`'s placeholder wording before public launch (`MEDIA-01` / M14 gate).

### DECISION-062: Owner Approval of Full Launch Operating Model & Packet 01A (`YCN-FULL-V1-ENQUIRY-01A`) (Owner, 5 Dec 2026)

**Status: ADOPTED by Owner, 5 Dec 2026**  
**Task:** `YCN-FULL-V1-ENQUIRY-01A` (following M10-B PR #54 merge at `77614f6f628d588603e918337523bdc70d746eaf`, 5 Dec 2026)

1. **Full Launch Selected Over Lean/Hybrid Conversion.** The Owner formally selected Full Launch of the existing approved V1 scope (`Lean` and `Hybrid` conversions are NOT executed; `Zoho` confirmed as business mailbox provider for `hello@ycnlabs.com`; free/low-cost service tiers retained where reliable without compromising privacy, recovery, or security; minimal V1 launch analytics retained under Master Plan §14/C7 and System Architecture §4.9 pending legal and provider verification).
2. **Optimized Five-Seat Delivery Protocol (`DECISION-057` Clarification).** Retains all five seats (`#1`–`#5`) with clearer scope boundaries, proportional risk-based review tiers (`Tier A/B/C`), machine-generated checksums/diff statistics only, exact archived task packets with SHA-256 verification, and concise State Cards after verified merges.
3. **Backend/Legal Split (`01A` vs `01B`) & Non-Routed Core Boundary.** Authorizes `YCN-FULL-V1-ENQUIRY-01A` (additive Drizzle/SQL model, `0003_enquiry_privacy_evidence.sql`, `STAGING_BOOTSTRAP_ALL.sql`, split DTO `enquirySubmissionSchema`, non-routed transactional acceptance core `lib/contact/acceptance.ts`, and pure notification formatter `lib/contact/notification.ts`) independently of external legal-review turnaround. Public `/api/contact` wiring, split form submission wiring, `lib/db/recovery.ts` updates, live DB migrations, and legally reviewed notice/Privacy/Terms publication remain pending `01B` and `M13`.
4. **Authorized Exact Copy Removals.** Authorizes removing `"We respect your privacy. No data is shared or sold."` from `components/ContactForm.tsx` and `"Your information is never sold or used for marketing lists."` from `app/contact/page.tsx`, with no replacement claims until `01B` + competent legal review.
5. **Analytics Deferral Amendment (`01B` / Owner, 7 Dec 2026 — clarified 8 Dec 2026):** Analytics provider selection, Privacy/CSP disclosure, and wiring are deferred until **after V1 launch** (`DECISION-062` amendment; no longer required before launch).

### DECISION-063: Packet 01B Prior to Counsel Review, Route B Legal Review, and Netlify Free Production Host (Owner, 7 Dec 2026)

**Status: ADOPTED by Owner, 7 Dec 2026** (`wip/YCN-FULL-V1-ENQUIRY-01B`, Amendment 8 / Revision 8)

1. **Build `01B` Now With Draft Notice v1 (`Fail-Closed Production`).** Owner decides to build `YCN-FULL-V1-ENQUIRY-01B` prior to external lawyer review using draft notice `v1` (`environment_scope = 'nonproduction'`, allowed solely when `NEXT_PUBLIC_SITE_ENV === 'test'` and local DB host `localhost` / `127.0.0.1` / `::1`). Production (`NEXT_PUBLIC_SITE_ENV === 'production'`) refuses all enquiries (HTTP `503`, form replaced by unavailability copy) until an approved production notice `v2` is cleared and approved before launch. Hosted staging remains `503` preview-only (`DECISION-058`).
2. **Route B Amendment to `DECISION-054` (Owner's Own Words, 7 Dec 2026):** *"I choose Route B: launch with the AI-reviewed Privacy Policy and Terms; professional legal review before my first paid project or 13 May 2027, whichever comes first. This amends DECISION-054."* (`/privacy` and `/terms` remain `Draft · Not yet in force` and `noindex` in `01B`; reviewed `v2` approval and Seat #5 live-system claim verification remain mandatory before M14/M15 launch.)
3. **Production Host Selection (`Netlify Free`):** Owner approves **Netlify Free** as the production host (7 Dec 2026). Provider provisioning, custom domain/DNS cutover, and live credentials remain separately gated at M13/M15. Repository stays public for now and is revisited at M14.

### DECISION-064: M13 Production Infrastructure Architecture, Trusted Client IP, Required Upstash & Deletion Controls (Owner-Delegated, 8 Dec 2026)

**Status: ADOPTED via Owner Delegation to Seat #2 (`D1`–`D3`, `8 Dec 2026`) & `YCN-FULL-V1-M13-CODE-01`**

1. **`D1` — Separate Live Neon Production Database:** Production uses a separate Neon project isolated from staging/preview databases.
2. **`D2` — Sentry Off at Launch:** Sentry (`SENTRY_DSN`) stays disabled at V1 launch and is revisited post-launch; uptime monitoring covers site availability.
3. **`D3` — Cloudflare DNS-Only (`Grey Cloud`):** Cloudflare MUST remain in **DNS-only** mode (`grey cloud`); Netlify serves the site directly so Netlify's trusted `x-nf-client-connection-ip` header reflects the client connection.
4. **Fail-Closed Rate-Limit Safety (`M13 C4` & Outage Policy):** When `NEXT_PUBLIC_SITE_ENV === "production"`, `/api/contact` derives the client IP strictly from `x-nf-client-connection-ip` (single valid IPv4 or IPv6 normalized to `/64` prefix; ignoring `x-forwarded-for`/`x-real-ip`), requires `RATE_LIMIT_HASH_SECRET` >= 32 characters, requires configured Upstash Redis (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`), enforces an explicit Upstash timeout (`<= 3 s`), and fails closed (`HTTP 503`) on any missing/invalid IP, secret, credential, error, or timeout with zero in-memory fallback. Rate-limit service unavailability intentionally disables the form while direct channels (calls `[personal number removed]`, WhatsApp `+91 85000 98868`, email `hello@ycnlabs.com`) remain available.
5. **Single-Request Deletion Ready; Automatic Retention Pending:** Complete child-first single-enquiry deletion (`scripts/delete-enquiry.ts` + `lib/db/recovery.ts`, preserving `ON DELETE RESTRICT`) and read-only scope-default check (`scripts/check-notice-scope-default.ts`) are active controls in `docs/RUNBOOK_ENQUIRY_DELETION.md`. Scheduled monthly retention cleanup remains disabled until the Owner locks the final retention period and monthly schedule.

1 Jan 2027: business calls and WhatsApp use +91 85000 98868 only.

### DECISION-072: Two-Forms Enquiry Architecture (`/contact` + `/start`), No GSAP on Form Pages, and Zero Browser Storage (Owner, 9 Dec 2026)

**Status: ADOPTED by Owner, 9 Dec 2026** (`YCN-FULL-V1-M14-FORMS-01`)

1. **Two Separate Forms:** Split the enquiry flow into two forms: (a) Quick Contact (`kind: "contact"`, `/contact`) with topic, message, name, and email, plus a card linking to `/start`; and (b) 5-step tap-to-choose Project Brief (`kind: "brief"`, `/start`) covering business type, service, goals, features, pages, content readiness, budget range (`₹`), timeline, name, email, and optional note. Header `"Start a Project"` links to `/start` while existing `/contact` links remain active.
2. **No GSAP on Form Pages (`F2b`):** Neither `/contact` nor `/start` loads GSAP or motion primitives (superseding `G1` on the `/contact` heading).
3. **Zero Browser Storage (`F2a`):** Neither form stores answers in `localStorage`, `sessionStorage`, or cookies; step answers live strictly in React memory (`?step=N` history state only).
4. **Exact Policy §2 Parity & Legacy Columns:** Both forms strictly accept only the fields listed in Privacy Policy v2 Rev 2 section 2 and require `privacyNoticeVersion`. The legacy `leads.company` and `leads.preferred_contact_method` columns are never written on new submissions (`enquiry_kind` is `"contact"` or `"brief"`).






