'use client';

import React, { useState, useRef, useEffect, KeyboardEvent } from 'react';
import {
  Globe,
  Smartphone,
  Workflow,
  LayoutDashboard,
  ShoppingBag,
  GraduationCap,
  Info,
} from 'lucide-react';
import {
  SHOWROOM_MODES,
  SHOWROOM_DISCLOSURE,
  SELECTOR_GROUP_LABEL,
  ShowroomMode,
} from './showroomModes';
import { ExampleWebsite } from './demos/ExampleWebsite';
import { ExampleWebApp } from './demos/ExampleWebApp';
import { ExampleCrmAdmin } from './demos/ExampleCrmAdmin';
import { ExampleAutomation } from './demos/ExampleAutomation';
import { ExampleStore } from './demos/ExampleStore';
import { ExampleLearning } from './demos/ExampleLearning';
import styles from './ShowroomFoundation.module.css';

export function ShowroomFoundation({ cinematic = false }: { cinematic?: boolean }) {
  const [activeMode, setActiveMode] = useState<ShowroomMode>('website');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const stage = useRef<HTMLDivElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [phase, setPhase] = useState<"out" | "in" | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  const choose = (index: number) => {
    const mode = SHOWROOM_MODES[index].id;
    const frame = stage.current;
    if (!cinematic || !frame) {
      setActiveMode(mode);
      return;
    }
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    tabRefs.current[index]?.focus({ preventScroll: true });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Measure the stationary wrapper, even during a rapid second selection.
    // On short screens the options stick as the caption scrolls out of view.
    const wrap = frame.parentElement!;
    const controls = wrap.querySelector<HTMLElement>(".cinematic-controls")!;
    const tabs = controls.querySelector<HTMLElement>('[role="tablist"]')!;
    const height = window.innerHeight;
    const stageHeight = frame.offsetHeight;
    const gap = controls.offsetHeight;
    const available = height - stageHeight * .7;
    const centred = (height - stageHeight) / 2;
    const compact = gap + 8 > Math.min(available, centred + height * .2);
    const header = document.getElementById("navbar-root")?.offsetHeight ?? 0;
    const belowHeader = gap + header + 8;
    let target = compact ? tabs.offsetHeight + 1 : Math.min(belowHeader, available);
    if (reduced.matches) {
      // The static header stays visible. Keep the original instant centring
      // on short desktop screens, with the sticky controls below that header.
      target = compact ? header + tabs.offsetHeight + 2 : Math.max(centred, Math.min(available, belowHeader));
      if (height < stageHeight + header && tabs.offsetHeight < header) target = centred;
    }
    const delta = wrap.getBoundingClientRect().top + frame.offsetTop - target;
    const align = Math.abs(delta) > 1;
    setPhase(null);
    if (align) {
      window.scrollBy({ top: delta, behavior: reduced.matches ? "instant" : "smooth" });
    }
    if (reduced.matches || mode === activeMode) {
      setActiveMode(mode);
      pending.current = null;
      return;
    }

    // Native scroll duration varies by browser. Wait for it to settle, and
    // cancel pending changes if another option is selected in the meantime.
    let timer: number;
    const swap = () => {
      window.removeEventListener("scroll", settle);
      setPhase("out");
      timer = window.setTimeout(() => {
        setActiveMode(mode);
        setPhase("in");
        timer = window.setTimeout(() => {
          setPhase(null);
          pending.current = null;
        }, 450);
      }, 250);
    };
    const settle = () => {
      clearTimeout(timer);
      timer = window.setTimeout(swap, 90);
    };
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    if (align) {
      window.addEventListener("scroll", settle, { signal, passive: true });
      settle();
    } else swap();
  };

  const activeIndex = SHOWROOM_MODES.findIndex((m) => m.id === activeMode);
  const activeMeta = SHOWROOM_MODES[activeIndex] || SHOWROOM_MODES[0];

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = SHOWROOM_MODES.length;
    let nextIndex = index;

    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      nextIndex = (index + 1) % count;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      nextIndex = (index - 1 + count) % count;
    } else if (e.key === 'Home') {
      e.preventDefault();
      nextIndex = 0;
    } else if (e.key === 'End') {
      e.preventDefault();
      nextIndex = count - 1;
    } else {
      return;
    }

    const nextMode = SHOWROOM_MODES[nextIndex].id;
    if (pending.current) {
      pending.current.abort();
      pending.current = null;
      setPhase(null);
      window.scrollTo({ top: window.scrollY, behavior: "instant" });
    }
    setActiveMode(nextMode);
    tabRefs.current[nextIndex]?.focus({ preventScroll: cinematic });
  };

  const renderIcon = (iconName: string) => {
    switch (iconName) {
      case 'Globe':
        return <Globe className={styles.selectorIcon} aria-hidden="true" />;
      case 'Smartphone':
        return <Smartphone className={styles.selectorIcon} aria-hidden="true" />;
      case 'Workflow':
        return <Workflow className={styles.selectorIcon} aria-hidden="true" />;
      case 'LayoutDashboard':
        return <LayoutDashboard className={styles.selectorIcon} aria-hidden="true" />;
      case 'ShoppingBag':
        return <ShoppingBag className={styles.selectorIcon} aria-hidden="true" />;
      case 'GraduationCap':
        return <GraduationCap className={styles.selectorIcon} aria-hidden="true" />;
      default:
        return <Globe className={styles.selectorIcon} aria-hidden="true" />;
    }
  };

  const panels = SHOWROOM_MODES.map((mode) => {
    const isSelected = activeMode === mode.id;
    return (
      <div
        key={mode.id}
        id={`panel-${mode.id}`}
        role="tabpanel"
        aria-labelledby={`tab-${mode.id}`}
        aria-label={mode.stageLabel}
        hidden={!isSelected}
        inert={cinematic && !isSelected ? true : undefined}
        tabIndex={isSelected ? 0 : -1}
        className={styles.stage}
      >
        {mode.id === 'website' && <ExampleWebsite />}
        {mode.id === 'webapp' && <ExampleWebApp />}
        {mode.id === 'crm' && <ExampleCrmAdmin />}
        {mode.id === 'automation' && <ExampleAutomation />}
        {mode.id === 'store' && <ExampleStore isActive={isSelected} />}
        {mode.id === 'learning' && <ExampleLearning />}
      </div>
    );
  });

  const selectors = (
    <>
      <div
        role="tablist"
        aria-label={SELECTOR_GROUP_LABEL}
        className={styles.selectors}
      >
        {SHOWROOM_MODES.map((mode, index) => {
          const isSelected = activeMode === mode.id;
          return (
            <button
              key={mode.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`tab-${mode.id}`}
              role="tab"
              type="button"
              aria-selected={isSelected}
              aria-controls={`panel-${mode.id}`}
              tabIndex={isSelected ? 0 : -1}
              className={styles.selector}
              onClick={() => choose(index)}
              onKeyDown={(e) => handleKeyDown(e, index)}
            >
              {renderIcon(mode.icon)}
              <span>{mode.label}</span>
            </button>
          );
        })}
      </div>

      {/* Mode Caption */}
      <div className={styles.modeMeta}>
        <p id="mode-caption">{activeMeta.caption}</p>
      </div>
    </>
  );

  return (
    <section aria-labelledby="showroom-title" className={styles.showroom} id="showroom">
      <div className={styles.showroomWrap} data-demo-wrap={cinematic ? "" : undefined}>
        <h2 id="showroom-title" className={styles.showroomTitle}>
          Explore what we can build
        </h2>
        <p className={styles.showroomLead}>
          Pick an example and try it. Everything here is a demo.
        </p>

        {cinematic ? <div className="cinematic-controls">{selectors}</div> : selectors}

        {/* Live Announcement for Screen Readers */}
        <p role="status" aria-live="polite" className={styles.srOnly} id="mode-announcement">
          {`${activeMeta.label} example selected.`}
        </p>

        {/* Interactive Stage Region: Real M08-B interiors mounted in panels with persistent state */}
        {cinematic ? (
          <div ref={stage} data-cinematic-stage="" data-phase={phase}>
            {panels}
          </div>
        ) : panels}

        {/* Fictional Concept Disclosure Banner */}
        <div className={styles.disclosure} id="demo-disclosure">
          <Info className={styles.disclosureIcon} aria-hidden="true" />
          <p>{SHOWROOM_DISCLOSURE}</p>
        </div>
      </div>
    </section>
  );
}
