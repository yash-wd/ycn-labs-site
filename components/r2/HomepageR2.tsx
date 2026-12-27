"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import { usePageMotion } from "@/lib/motion/use-page-motion";
import { isCinematicEnabled } from "@/lib/motion/config";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Circle,
  Globe,
  GraduationCap,
  LayoutDashboard,
  PanelLeft,
  RotateCcw,
  ShoppingBag,
  Smartphone,
  Workflow,
} from "lucide-react";
import { HeroSection } from "@/components/m08/HeroSection";
import { ShowroomFoundation } from "@/components/m08/ShowroomFoundation";
import storyStyles from "@/components/inner/inner-pages.module.css";
import { GUIDE_PRICES } from "@/lib/guide-prices";

type SceneType = "website" | "app" | "automation";

interface SceneMeta {
  title: string;
  tagline: string;
  description: string;
}

export const SCENE_META: Record<SceneType, SceneMeta> = {
  website: {
    title: "Websites",
    tagline: "Make the next step obvious.",
    description: "A service business page with services, opening hours and one clear 'Book a visit' button. No glowing square.",
  },
  app: {
    title: "Web apps",
    tagline: "Every request in one place.",
    description: "Three requests moving from New to Assigned to Replied, each with a person's role against it.",
  },
  automation: {
    title: "Automation",
    tagline: "Stop typing it twice.",
    description: "A form comes in, the sheet updates, the owner gets a message.",
  },
};

// Preserved legacy demonstration label: CONCEPT · NOT CLIENT WORK

/* -------------------------------------------------------------------------- */
/* SCENE 1: REALISTIC MINI BUSINESS WEBSITE (INTERACTIVE IN CODE)              */
/* -------------------------------------------------------------------------- */
export interface RealisticWebsiteDemoProps {
  initialBookingStatus?: "idle" | "booked";
}

export function RealisticWebsiteDemo({ initialBookingStatus = "idle" }: RealisticWebsiteDemoProps = {}) {
  const [selectedService, setSelectedService] = useState<string>("consultation");
  const [bookingStatus, setBookingStatus] = useState<"idle" | "booked">(initialBookingStatus);

  const services = [
    {
      id: "consultation",
      title: "Initial Consultation",
      duration: "45 mins",
      summary: "In-person or video evaluation with clinical history review.",
    },
    {
      id: "review",
      title: "Annual Health Review",
      duration: "60 mins",
      summary: "Full preventative wellness checkup and diagnostic discussion.",
    },
  ];

  return (
    <div className="ycnr-scene" id="scene-website">
      <div className="ycnr-labelrow">
        <b>01 / A CLEAR FIRST IMPRESSION</b>
        <span>Make the next step obvious</span>
      </div>

      <div className="ycnr-browser" aria-label="Illustrative healthcare service website demonstration">
        <div className="ycnr-browser-head" aria-hidden="true">
          <span className="ycnr-dot" />
          <span className="ycnr-dot" />
          <span className="ycnr-dot" />
          <span className="ycnr-url">sample-care.in / book-visit</span>
        </div>

        <div className="ycnr-site-realistic">
          {/* Mini Nav */}
          <div className="ycnr-mini-nav" aria-hidden="true">
            <div className="ycnr-mini-brand">
              <span className="ycnr-mini-logo-dot" />
              <strong>APEX CARE PRACTICE</strong>
            </div>
            <div className="ycnr-mini-links">
              <span>Services</span>
              <span>Hours: Mon–Sat 9AM–7PM</span>
              <span className="ycnr-mini-nav-btn">Call Clinic</span>
            </div>
          </div>

          {/* Mini Hero */}
          <div className="ycnr-mini-hero">
            <span className="ycnr-mini-badge">SERVICE BUSINESS CONCEPT · SAMPLE STUDIO</span>
            <h4 className="ycnr-mini-title">
              Clear Healthcare Consultations. Easy Scheduling.
            </h4>
            <p className="ycnr-mini-sub">
              What we offer, when we are open, and one simple button to request an appointment.
            </p>
          </div>

          {/* Service Selector (Interactive) */}
          <div className="ycnr-service-selector" role="group" aria-label="Select sample service">
            {services.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`ycnr-service-card ${selectedService === s.id ? "active" : ""}`}
                onClick={() => {
                  setSelectedService(s.id);
                  setBookingStatus("idle");
                }}
                aria-pressed={selectedService === s.id}
              >
                <div className="ycnr-service-head">
                  <strong>{s.title}</strong>
                  <span className="ycnr-service-tag">{s.duration}</span>
                </div>
                <p>{s.summary}</p>
              </button>
            ))}
          </div>

          {/* Interactive Booking Action */}
          <div className="ycnr-mini-booking-bar">
            {bookingStatus === "idle" ? (
              <button
                type="button"
                className="ycnr-demo-action-btn"
                onClick={() => setBookingStatus("booked")}
              >
                Request a visit
              </button>
            ) : (
              <div className="ycnr-booked-notice" role="status">
                <CheckCircle2 size={16} strokeWidth={2.2} className="ycnr-icon-success" style={{ flexShrink: 0 }} />
                <span>Example only. On a real site, the clinic would receive this request.</span>
                <button
                  type="button"
                  className="ycnr-reset-demo-btn"
                  onClick={() => setBookingStatus("idle")}
                >
                  <RotateCcw size={12} strokeWidth={2} style={{ display: "inline", marginRight: "4px", verticalAlign: "middle" }} />
                  Reset example
                </button>
              </div>
            )}
            <small className="ycnr-hint-text">
              Interactive concept: click services or button to test the flow. Nothing is sent.
            </small>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SCENE 2: REALISTIC OPERATIONS & REQUEST PORTAL (INTERACTIVE IN CODE)       */
/* -------------------------------------------------------------------------- */
interface SampleRequest {
  id: string;
  title: string;
  role: string;
  status: "new" | "assigned" | "replied";
}

export function RealisticWebAppDemo() {
  const [filter, setFilter] = useState<"all" | "new" | "assigned" | "replied">("all");
  const [requests, setRequests] = useState<SampleRequest[]>([
    {
      id: "#REQ-101",
      title: "Commercial site inspection inquiry",
      role: "Lead: Senior Surveyor",
      status: "new",
    },
    {
      id: "#REQ-102",
      title: "Equipment preventive maintenance",
      role: "Lead: Field Operations",
      status: "assigned",
    },
    {
      id: "#REQ-103",
      title: "Customer rescheduling request",
      role: "Lead: Client Support",
      status: "replied",
    },
  ]);

  const advanceStatus = (id: string) => {
    setRequests((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        if (r.status === "replied") return r;
        const nextStatus = r.status === "new" ? "assigned" : "replied";
        return { ...r, status: nextStatus };
      })
    );
  };

  const resetRequests = () => {
    setRequests([
      {
        id: "#REQ-101",
        title: "Commercial site inspection inquiry",
        role: "Lead: Senior Surveyor",
        status: "new",
      },
      {
        id: "#REQ-102",
        title: "Equipment preventive maintenance",
        role: "Lead: Field Operations",
        status: "assigned",
      },
      {
        id: "#REQ-103",
        title: "Customer rescheduling request",
        role: "Lead: Client Support",
        status: "replied",
      },
    ]);
  };

  const filtered = requests.filter((r) => (filter === "all" ? true : r.status === filter));

  const counts = {
    all: requests.length,
    new: requests.filter((r) => r.status === "new").length,
    assigned: requests.filter((r) => r.status === "assigned").length,
    replied: requests.filter((r) => r.status === "replied").length,
  };

  return (
    <div className="ycnr-scene" id="scene-app">
      <div className="ycnr-labelrow">
        <b>02 / WORK IN ONE PLACE</b>
        <span>Every request in one place</span>
      </div>

      <div className="ycnr-browser" aria-label="Illustrative request queue web app demonstration">
        <div className="ycnr-browser-head" aria-hidden="true">
          <span className="ycnr-dot" />
          <span className="ycnr-dot" />
          <span className="ycnr-dot" />
          <span className="ycnr-url">ops.samplehub.in / request-board</span>
        </div>

        <div className="ycnr-app-realistic">
          {/* Top Operational Bar */}
          <div className="ycnr-app-topbar">
            <div>
              <strong className="ycnr-app-company">Operations Hub</strong>
              <span className="ycnr-app-active-tag">Active Queue</span>
            </div>
            <div className="ycnr-app-filter-tabs" role="group" aria-label="Filter requests by status">
              {(["all", "new", "assigned", "replied"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  className={`ycnr-app-tab ${filter === key ? "active" : ""}`}
                  onClick={() => setFilter(key)}
                >
                  {key.charAt(0).toUpperCase() + key.slice(1)} ({counts[key]})
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Request Queue */}
          <div className="ycnr-app-table" role="region" aria-label="Sample requests list">
            {filtered.map((item) => (
              <div key={item.id} className="ycnr-table-row">
                <div className="ycnr-row-left">
                  <span className="ycnr-id">{item.id}</span>
                  <div>
                    <strong className="ycnr-row-title">{item.title}</strong>
                    <small className="ycnr-row-role">{item.role}</small>
                  </div>
                </div>
                <div className="ycnr-row-right">
                  <button
                    type="button"
                    className={`ycnr-badge-${item.status}`}
                    onClick={() => advanceStatus(item.id)}
                    disabled={item.status === "replied"}
                    title={item.status === "replied" ? "Status is Replied (terminal). Click Reset example to restart." : "Click to advance status"}
                    aria-label={`Advance status for ${item.id}, currently ${item.status}`}
                  >
                    {item.status === "replied" ? (
                      <>
                        REPLIED <Check size={11} strokeWidth={2.5} style={{ display: "inline", verticalAlign: "middle" }} />
                      </>
                    ) : (
                      <>
                        {item.status.toUpperCase()} <ArrowRight size={11} strokeWidth={2} style={{ display: "inline", verticalAlign: "middle" }} />
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="ycnr-interactive-guide">
            <small>Advance status: New ➔ Assigned ➔ Replied (Terminal until reset)</small>
            <button
              type="button"
              className="ycnr-reset-demo-btn"
              onClick={resetRequests}
              style={{ marginLeft: "12px" }}
            >
              <RotateCcw size={12} strokeWidth={2} style={{ display: "inline", marginRight: "4px", verticalAlign: "middle" }} />
              Reset example
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SCENE 3: REALISTIC INTAKE & DISPATCH AUTOMATION (INTERACTIVE IN CODE)       */
/* -------------------------------------------------------------------------- */
export interface RealisticAutomationDemoProps {
  initialStep?: number;
}

export function RealisticAutomationDemo({ initialStep = 1 }: RealisticAutomationDemoProps = {}) {
  const [activeStep, setActiveStep] = useState<number>(initialStep);

  const steps = [
    {
      num: "01",
      name: "Form intake",
      channel: "Simulated Web Form",
      desc: "Concept: A structured form collects only what the team needs to reply.",
      status: "Form received (example)",
    },
    {
      num: "02",
      name: "Structured record",
      channel: "Illustrative Database",
      desc: "Concept: Data stores reliably before notifications to prevent lost leads.",
      status: "Record created (example)",
    },
    {
      num: "03",
      name: "Internal alert",
      channel: "Notification Concept",
      desc: "Concept: An automated notification alerts the responsible owner.",
      status: "Owner notified (example)",
    },
  ];

  const handleNext = () => {
    setActiveStep((prev) => (prev < 3 ? prev + 1 : 1));
  };

  return (
    <div className="ycnr-scene" id="scene-automation">
      <div className="ycnr-labelrow">
        <b>03 / LESS REPETITION</b>
        <span>Stop typing it twice</span>
      </div>

      <div className="ycnr-browser" aria-label="Illustrative automated workflow simulation">
        <div className="ycnr-browser-head" aria-hidden="true">
          <span className="ycnr-dot" />
          <span className="ycnr-dot" />
          <span className="ycnr-dot" />
          <span className="ycnr-url">pipeline.sampleworkflow.in / intake-flow</span>
        </div>

        <div className="ycnr-flow-realistic">
          <div className="ycnr-automation-controls">
            <span className="ycnr-flow-indicator">
              Active stage: <strong>{activeStep} of 3</strong>
            </span>
            <button
              type="button"
              className="ycnr-run-flow-btn"
              onClick={handleNext}
            >
              {activeStep < 3 ? (
                <>
                  Simulate next step <ArrowRight size={13} strokeWidth={2} style={{ display: "inline", marginLeft: "4px", verticalAlign: "middle" }} />
                </>
              ) : (
                <>
                  Reset example <RotateCcw size={13} strokeWidth={2} style={{ display: "inline", marginLeft: "4px", verticalAlign: "middle" }} />
                </>
              )}
            </button>
          </div>

          <div className="ycnr-pipeline-steps">
            {steps.map((st, idx) => {
              const stepNumber = idx + 1;
              const isActive = activeStep >= stepNumber;
              const isCurrent = activeStep === stepNumber;

              return (
                <div
                  key={st.num}
                  className={`ycnr-pipeline-card ${isActive ? "active" : ""} ${isCurrent ? "highlight" : ""}`}
                >
                  <div className="ycnr-card-head">
                    <span className="ycnr-step-num">
                      {st.num} / {st.name.toUpperCase()}
                    </span>
                    <span className="ycnr-step-pill">{st.channel}</span>
                  </div>
                  <div className="ycnr-card-body">
                    <strong>{st.name}</strong>
                    <p>{st.desc}</p>
                    <div className="ycnr-card-status">
                      <span className="ycnr-check">
                        {isActive ? (
                          <Check size={11} strokeWidth={2.5} />
                        ) : (
                          <Circle size={8} strokeWidth={2} opacity={0.35} />
                        )}
                      </span>
                      <span>{isActive ? st.status : "Waiting for trigger..."}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {activeStep === 3 && (
            <div className="ycnr-whatsapp-bubble" role="status">
              <div className="ycnr-wa-head">
                <Smartphone size={18} strokeWidth={1.8} style={{ display: "inline", marginRight: "6px", verticalAlign: "text-bottom" }} aria-hidden="true" />
                Illustrative Team Alert Concept
              </div>
              <p>
                &quot;Simulation: New project inquiry from sample customer. All details mapped to sheet preview.&quot;
              </p>
              <small style={{ display: "block", marginTop: "4px", opacity: 0.8 }}>
                Example only. Nothing is actually sent.
              </small>
            </div>
          )}

          <div className="ycnr-interactive-guide">
            <small>Simulation demonstration only. No real data is recorded, and no mobile message is delivered.</small>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* MAIN HOMEPAGE R2 COMPONENT                                                 */
/* -------------------------------------------------------------------------- */
export function HomepageR2() {
  const motionRef = useRef<HTMLDivElement>(null);
  // M4 fix: Home hero G1/G2 use CSS-only first-paint keyframes; GSAP handles sections/cards only.
  usePageMotion(motionRef, { deferHero: true, cinematic: isCinematicEnabled() });

  return (
    <div ref={motionRef} className="ycnr">
      {/* 1. HERO SECTION (Approved Two-Device Hero) */}
      <div id="hero-foundation-root">
        <HeroSection />
      </div>

      {/* 2. SIX-MODE INTERACTIVE SHOWROOM */}
      <ShowroomFoundation cinematic={isCinematicEnabled()} />

      {/* 3. WHAT WE BUILD (Bento Services) */}
      <section
        id="what-we-build"
        className="ycnr-section alt"
        aria-labelledby="ycnr-build-heading"
        data-motion-section
      >
        <div className="ycnr-container">
          <div className="ycnr-split-head">
            <div>
              <p className="ycnr-kicker">What we build</p>
              <h2 id="ycnr-build-heading" className="ycnr-h2">
                Clear for your customers.
                <br />
                Useful for your team.
              </h2>
            </div>
            <p className="ycnr-section-lead">
              Look professional. Be found. Be easy to reach. The right digital tools
              should remove friction—not add another complicated system to manage.
            </p>
          </div>
          <div className="ycnr-offers">
            <Link className="ycnr-offer" href="/contact" data-motion-card>
              <div className="ycnr-offer-top">
                <span className="ycnr-offer-num">01 / BUSINESS WEBSITES</span>
                <span className="ycnr-offer-icon" aria-hidden="true">
                  <Globe size={24} strokeWidth={1.8} />
                </span>
              </div>
              <h3>Make a strong first impression.</h3>
              <p>
                A clear, fast website: what you offer, where you are, how to reach you.
              </p>
            </Link>
            <Link className="ycnr-offer" href="/contact" data-motion-card>
              <div className="ycnr-offer-top">
                <span className="ycnr-offer-num">02 / WEB APPLICATIONS</span>
                <span className="ycnr-offer-icon" aria-hidden="true">
                  <LayoutDashboard size={24} strokeWidth={1.8} />
                </span>
              </div>
              <h3>Bring the work together.</h3>
              <p>
                Orders, bookings and requests on one screen, with a name against each.
              </p>
            </Link>
            <Link className="ycnr-offer" href="/contact" data-motion-card>
              <div className="ycnr-offer-top">
                <span className="ycnr-offer-num">03 / AUTOMATION</span>
                <span className="ycnr-offer-icon" aria-hidden="true">
                  <Workflow size={24} strokeWidth={1.8} />
                </span>
              </div>
              <h3>Less copying. More doing.</h3>
              <p>
                When a form comes in, the sheet updates and the right person is told.
              </p>
            </Link>
            <Link className="ycnr-offer" href="/contact" data-motion-card>
              <div className="ycnr-offer-top">
                <span className="ycnr-offer-num">04 / CRM &amp; ADMIN</span>
                <span className="ycnr-offer-icon" aria-hidden="true">
                  <PanelLeft size={24} strokeWidth={1.8} />
                </span>
              </div>
              <h3>Know where each customer stands.</h3>
              <p>
                Every enquiry in one list, with its status and who is handling it.
              </p>
            </Link>
            <Link className="ycnr-offer" href="/contact" data-motion-card>
              <div className="ycnr-offer-top">
                <span className="ycnr-offer-num">05 / ONLINE STORES</span>
                <span className="ycnr-offer-icon" aria-hidden="true">
                  <ShoppingBag size={24} strokeWidth={1.8} />
                </span>
              </div>
              <h3>Let customers order on their own.</h3>
              <p>
                Customers browse products, fill a cart and place an order.
              </p>
            </Link>
            <Link className="ycnr-offer" href="/contact" data-motion-card>
              <div className="ycnr-offer-top">
                <span className="ycnr-offer-num">06 / LEARNING PLATFORMS</span>
                <span className="ycnr-offer-icon" aria-hidden="true">
                  <GraduationCap size={24} strokeWidth={1.8} />
                </span>
              </div>
              <h3>See who has finished what.</h3>
              <p>
                Students follow lessons at their own pace and see their progress.
              </p>
            </Link>
          </div>
          <p className="ycnr-understated">
            Need support after launch? We also offer maintenance under an agreed
            scope.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <p className="ycnr-section-lead">Seen something close to what you need?</p>
            <Link className="ycnr-cta ycnr-cta-primary ycn-v2-cta" href="/start">
              Start a Project{" "}
              <ArrowUpRight size={15} strokeWidth={2.2} className="ycnr-cta-arrow ycn-v2-arrow" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* 3. HOW WE WORK (Step-by-Step Delivery) */}
      <section
        className="ycnr-section"
        id="how-it-works"
        aria-labelledby="ycnr-process-heading"
        data-motion-section
      >
        <div className="ycnr-container">
          <div className="ycnr-split-head">
            <div>
              <p className="ycnr-kicker">How we work</p>
              <h2 id="ycnr-process-heading" className="ycnr-h2">
                A clear plan.
                <br />
                From day one.
              </h2>
            </div>
            <p className="ycnr-section-lead">
              A practical process that starts with your business, not a
              technology sales pitch.
            </p>
          </div>
          <ol className="ycnr-numbergrid">
            <li>
              <span>01 / UNDERSTAND</span>
              <h3>Talk through the problem.</h3>
              <p>
                Tell us what is difficult today, in your own words.
              </p>
            </li>
            <li>
              <span>02 / SHOW</span>
              <h3>See the plan and the price.</h3>
              <p>
                A written scope and a quote in rupees before work starts.
              </p>
            </li>
            <li>
              <span>03 / DELIVER</span>
              <h3>Build. Test. Hand over.</h3>
              <p>
                You see progress, check it, and receive what was agreed.
              </p>
            </li>
          </ol>
        </div>
      </section>

      <section className="ycnr-section alt" id="story" aria-labelledby="story-question">
        <div className="ycnr-container">
          <div className="ycnr-split-head">
            <div>
              <p className="ycnr-kicker">YCN Labs</p>
              <h2 id="story-question" className="ycnr-h2">What does YCN stand for?</h2>
            </div>
            <div className={storyStyles.proofItem}>
              <div className={storyStyles.proofHeader}>
                <h3>For us, Your Clear Next step.</h3>
              </div>
              <p>
                A small business rarely needs a big technology plan. It needs to know what to do next:
                fix the website, stop missing enquiries, or get one repeated task off someone&apos;s hands.
                So every conversation with us is meant to end the same way: with one clear next step,
                in plain words, that you are free to take or leave.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. TRUST & ACCOUNTABILITY (One Person. Full Responsibility.) */}
      <section
        className="ycnr-section ycnr-trust-section"
        id="why-ycn"
        aria-labelledby="ycnr-trust-heading"
        data-motion-section
      >
        <div className="ycnr-container">
          <div className="ycnr-founder-track">
            <div>
              <div className="ycnr-split-head">
                <div>
                  <p className="ycnr-kicker">Accountability</p>
                  <h2 className="ycnr-h2" id="ycnr-trust-heading">
                    Founder-led.
                    <br />
                    Fully accountable.
                  </h2>
                </div>
                <p className="ycnr-section-lead">
                  The founder leads every project. When a project needs more hands, we will bring in others to help, and you will be told who is doing what before work starts.
                </p>
              </div>
              <div className="ycnr-trust-layout">
                <div className="ycnr-trust-feature">
                  <span className="ycnr-trust-overline">Who you work with</span>
                  <div className="ycnr-trust-glyph" aria-hidden="true">
                    YCN
                  </div>
                  <h3>We speak business, not code.</h3>
                  <p>You describe the problem in your own words. We handle the technical side and explain each choice simply.</p>
                  <Link href="/about" className="ycn-v3-link">
                    Meet the founder{" "}
                    <ArrowUpRight
                      size={14}
                      strokeWidth={2}
                      style={{ display: "inline", verticalAlign: "middle" }}
                      aria-hidden="true"
                    />
                  </Link>
                </div>
                <div className="ycnr-trust-notes">
                  <div tabIndex={0}>
                    <span>01</span>
                    <div>
                      <h3>Agree on the scope.</h3>
                      <p>Know what is included before development begins.</p>
                    </div>
                  </div>
                  <div tabIndex={0}>
                    <span>02</span>
                    <div>
                      <h3>Review the work.</h3>
                      <p>
                        See progress and ask questions without needing technical
                        language.
                      </p>
                    </div>
                  </div>
                  <div tabIndex={0}>
                    <span>03</span>
                    <div>
                      <h3>Own your custom work.</h3>
                      <p>
                        Your domain and accounts stay in your name. Custom code is yours once paid in full.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="ycnr-faq-mini">
            <h3>Before we talk</h3>
            <div>
              <details>
                <summary>Do I need a technical brief?</summary>
                <p>
                  No. Explain what is difficult today and what you would like to
                  improve.
                </p>
              </details>
              <details>
                <summary>What does it cost?</summary>
                <p>
                  Business website: from ₹{GUIDE_PRICES.businessWebsite.toLocaleString("en-IN")}<br />
                  Online store: from ₹{GUIDE_PRICES.onlineStore.toLocaleString("en-IN")}<br />
                  Web app, CRM or admin system: from ₹{GUIDE_PRICES.webApp.toLocaleString("en-IN")}<br />
                  Automation and larger work: quoted after we talk.<br /><br />
                  These are guide prices, not a quote. Domain, hosting, paid third-party services and
                  content writing are extra unless your quote includes them. You get a written quote in rupees
                  before work starts.
                </p>
              </details>
              <details>
                <summary>Are the demonstrations real client projects?</summary>
                <p>
                  No. Anything marked example, demo or concept is a demonstration of what we can build, not completed client work.
                </p>
              </details>
              <details>
                <summary>How do we agree on the timeline?</summary>
                <p>
                  We agree it in writing once the scope is clear. It also depends on
                  receiving your content, access and feedback on time.
                </p>
              </details>
              <details>
                <summary>What support do I get after launch?</summary>
                <p>
                  For 30 days after launch, we fix anything in our own work that does
                  not match the agreed specification, free of charge. Changes, new
                  features and content updates are quoted separately or covered by
                  optional maintenance.
                </p>
              </details>
              <details>
                <summary>How soon will I hear back?</summary>
                <p>
                  On WhatsApp, within one business day. By email or through the forms on this site,
                  within two business days. If your question needs some research first, it can take
                  up to three business days. Business days are Monday to Friday.
                </p>
              </details>
            </div>
          </div>
        </div>
      </section>

      {/* 5. FINAL CALL TO ACTION */}
      <section
        className="ycnr-final"
        id="start"
        aria-labelledby="ycnr-final-heading"
        data-motion-section
      >
        <div className="ycnr-container">
          <div className="ycnr-final-box">
            <div>
              <p className="ycnr-kicker">Start with a conversation</p>
              <h2 id="ycnr-final-heading">
                What would you like to make easier?
              </h2>
              <p>
                Tell us what is happening today. We&apos;ll suggest a first step.
              </p>
            </div>
            <div className="grid min-w-0 gap-4">
              <div className="ycnr-final-actions flex flex-wrap gap-4">
                <Link className="ycnr-cta ycnr-cta-primary ycn-v2-cta" href="/start">
                  Start a Project{" "}
                  <ArrowUpRight
                    size={15}
                    strokeWidth={2.2}
                    className="ycnr-cta-arrow ycn-v2-arrow"
                    aria-hidden="true"
                  />
                </Link>
                <a
                  className="ycnr-cta ycnr-cta-outline"
                  href="https://wa.me/918500098868"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Chat on WhatsApp
                </a>
              </div>
              <p>We reply within one business day on WhatsApp and two by email.</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
