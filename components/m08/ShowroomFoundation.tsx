'use client';

import { afterLoadIdle } from '@/lib/motion/after-load-idle';
import React, { useState, useRef, useEffect, KeyboardEvent } from 'react';
import {
  Globe,
  Smartphone,
  Workflow,
  LayoutDashboard,
  ShoppingBag,
  GraduationCap,
  Info,
  Pause,
  Play,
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

const rotationMs = 4000;
const idleMs = 8000;

function onScreen(node: HTMLElement) {
  const view = window.visualViewport;
  const top = view?.offsetTop ?? 0;
  const box = node.getBoundingClientRect();
  return box.bottom > top && box.top < top + (view?.height ?? innerHeight);
}

function useRotation(enabled: boolean, advance: () => void) {
  const section = useRef<HTMLElement>(null);
  const playback = useRef<HTMLButtonElement>(null);
  const [paused, setPaused] = useState(false);
  const [running, setRunning] = useState(false);
  const next = React.useEffectEvent(advance);

  useEffect(() => {
    const node = section.current;
    const button = playback.current;
    if (!enabled || !node || !button) return;
    const events = new AbortController();
    const { signal } = events;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const stage = node.querySelector<HTMLElement>("[data-cinematic-stage]")!;
    let timer = 0;
    let idle = 0;
    let frame = 0;
    let pressing = false;
    let inside = false;
    let manual = false;
    let explicit = false;
    let lastInteraction = 0;

    const resume = () => {
      clearTimeout(idle);
      manual = false;
      explicit = false;
      setPaused(false);
      node.removeAttribute("data-manual");
    };
    const update = () => {
      const visible = onScreen(node);
      const focus = document.activeElement;
      const keyboard = focus && node.contains(focus) && focus.matches(":focus-visible");
      if (!visible && (manual || explicit)) resume();
      // Hover alone never locks playback. After engagement the visitor gets
      // at least eight seconds, and as long as they keep pointing or reading.
      if (manual && !inside && !pressing && !keyboard && !explicit) {
        const remaining = lastInteraction + idleMs - performance.now();
        if (remaining <= 0) resume();
        else {
          clearTimeout(idle);
          idle = window.setTimeout(update, remaining);
        }
      }
      const play = visible && !keyboard && !explicit && !manual && !pressing && !media.matches && !document.hidden;
      setRunning(play);
      if (!play) {
        clearTimeout(timer);
        timer = 0;
      } else if (!timer) {
        timer = window.setTimeout(() => {
          timer = 0;
          if (update()) next();
        }, rotationMs);
      }
      return play;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; update(); });
    };
    const engage = (event: Event) => {
      if (!(event.target instanceof Element) || button.contains(event.target)) return;
      if (!event.target.closest('[role="tab"], [role="tabpanel"]')) return;
      lastInteraction = performance.now();
      manual = true;
      node.setAttribute("data-manual", "");
      update();
    };
    button.addEventListener("click", () => {
      if (explicit) resume();
      else {
        explicit = true;
        setPaused(true);
      }
      update();
    }, { signal });
    node.addEventListener("click", engage, { signal, capture: true });
    node.addEventListener("input", engage, { signal });
    node.addEventListener("change", engage, { signal });
    node.addEventListener("keydown", event => {
      if (event.key !== "Tab") engage(event);
      schedule();
    }, { signal });
    node.addEventListener("pointerenter", event => {
      if (event.pointerType !== "touch") inside = true;
    }, { signal });
    node.addEventListener("pointerleave", () => { inside = false; schedule(); }, { signal });
    // A touch need not focus a button. Do not advance while it is held.
    node.addEventListener("pointerdown", event => {
      if (!event.isPrimary) return;
      // Preserve the actual on-screen frame, even if a scroll or reading
      // deadline completes the entrance while the pointer is still down.
      const panel = stage.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!;
      stage.style.setProperty("--pressed-frame", getComputedStyle(panel).transform);
      stage.setAttribute("data-pressed", "");
      pressing = true;
      update();
    }, { signal, capture: true });
    const clearFrame = () => {
      stage.removeAttribute("data-pressed");
      stage.style.removeProperty("--pressed-frame");
    };
    const release = () => {
      if (!pressing) return;
      pressing = false;
      clearFrame();
      schedule();
    };
    for (const type of ["pointerup", "pointercancel"] as const) {
      window.addEventListener(type, event => {
        if (event.isPrimary) release();
      }, { signal });
    }
    window.addEventListener("blur", release, { signal });
    const resize = new ResizeObserver(schedule);
    resize.observe(node);
    for (const target of [window, window.visualViewport]) {
      target?.addEventListener("scroll", schedule, { signal, passive: true });
      target?.addEventListener("resize", schedule, { signal });
    }
    window.addEventListener("pageshow", schedule, { signal });
    node.addEventListener("focusin", schedule, { signal });
    node.addEventListener("focusout", schedule, { signal });
    document.addEventListener("visibilitychange", schedule, { signal });
    media.addEventListener("change", schedule, { signal });
    update();
    return () => {
      events.abort();
      clearFrame();
      resize.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      clearTimeout(idle);
    };
  }, [enabled]);

  return { section, running, playback, paused };
}

export function ShowroomFoundation({ cinematic = false }: { cinematic?: boolean }) {
  // The visible example is server-rendered. Prime the two sizing panels
  // before scroll measurements, then keep every visited demo mounted.
  const [{ activeMode, visited }, setMode] = useState({
    activeMode: 'website' as ShowroomMode,
    visited: new Set<ShowroomMode>(['website']),
  });
  useEffect(() => {
    if (!cinematic) return;
    return afterLoadIdle(() => {
      setMode(prev => ({
        ...prev,
        visited: new Set(prev.visited).add('webapp').add('automation'),
      }));
    });
  }, [cinematic]);
  const setActiveMode = (mode: ShowroomMode) => setMode(prev => ({
    activeMode: mode,
    visited: prev.visited.has(mode) ? prev.visited : new Set(prev.visited).add(mode),
  }));
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [announcement, setAnnouncement] = useState("");
  const activeIndex = SHOWROOM_MODES.findIndex(mode => mode.id === activeMode);
  const rotation = useRotation(cinematic, () => {
    setAnnouncement("");
    setActiveMode(SHOWROOM_MODES[(activeIndex + 1) % SHOWROOM_MODES.length].id);
  });

  const select = (index: number) => {
    setActiveMode(SHOWROOM_MODES[index].id);
    setAnnouncement(SHOWROOM_MODES[index].label + " example selected.");
  };

  const choose = (index: number) => {
    if (cinematic) {
      tabRefs.current[index]?.focus({ preventScroll: true });
    }
    select(index);
  };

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

    select(nextIndex);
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

  // Keep the six stateful demonstrations stable until the selection changes.
  const panels = React.useMemo(() => SHOWROOM_MODES.map((mode) => {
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
        {(!cinematic || visited.has(mode.id)) && <>
          {mode.id === 'website' && <ExampleWebsite />}
          {mode.id === 'webapp' && <ExampleWebApp />}
          {mode.id === 'crm' && <ExampleCrmAdmin />}
          {mode.id === 'automation' && <ExampleAutomation />}
          {mode.id === 'store' && <ExampleStore isActive={isSelected} />}
          {mode.id === 'learning' && <ExampleLearning />}
        </>}
      </div>
    );
  }), [activeMode, cinematic, visited]);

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
              {isSelected && rotation.running && (
                <span
                  aria-hidden="true"
                  className={styles.progress}
                  style={{ animationDuration: rotationMs + "ms" }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Mode Caption */}
      <div className={styles.modeMeta}>
        {cinematic ? (
          <div className={styles.captions}>
            {SHOWROOM_MODES.map(mode => (
              <p key={mode.id} id={mode.id === activeMode ? "mode-caption" : undefined}
                aria-hidden={mode.id !== activeMode}>{mode.caption}</p>
            ))}
          </div>
        ) : <p id="mode-caption">{SHOWROOM_MODES[activeIndex].caption}</p>}
      </div>
    </>
  );

  return (
    <section ref={rotation.section} aria-labelledby="showroom-title" className={styles.showroom} id="showroom">
      <div className={styles.showroomWrap}>
        <div className={styles.titleRow}>
          <h2 id="showroom-title" className={styles.showroomTitle}>
            Explore what we can build
          </h2>
          {cinematic && (
            <button
              ref={rotation.playback}
              type="button"
              className={styles.playback}
              aria-label={rotation.paused ? "Play examples" : "Pause examples"}
            >
              {rotation.paused ? <Play aria-hidden="true" size={16} /> : <Pause aria-hidden="true" size={16} />}
            </button>
          )}
        </div>
        <p className={styles.showroomLead}>
          Pick an example and try it. Everything here is a demo.
        </p>

        {selectors}

        {/* Live Announcement for Screen Readers */}
        <p role="status" aria-live="polite" className={styles.srOnly} id="mode-announcement">
          {cinematic ? announcement : `${SHOWROOM_MODES[activeIndex].label} example selected.`}
        </p>

        {/* Interactive Stage Region: Real M08-B interiors mounted in panels with persistent state */}
        {cinematic ? (
          <div data-cinematic-stage="">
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
