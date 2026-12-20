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

// The threshold is a share of the screen, even when a demo is taller than it.
// Only the leading and trailing glimpses rotate. Stop while the visitor reads.
function coverage(node: HTMLElement) {
  const view = window.visualViewport;
  const top = view?.offsetTop ?? 0;
  const height = view?.height ?? innerHeight;
  const box = node.getBoundingClientRect();
  return Math.max(0, Math.min(top + height, box.bottom) - Math.max(top, box.top)) / height;
}

function useRotation(enabled: boolean, activeMode: ShowroomMode, advance: () => void) {
  const section = useRef<HTMLElement>(null);
  const manual = useRef(false);
  const playback = useRef<HTMLButtonElement>(null);
  const [paused, setPaused] = useState(false);
  const pointerSelection = useRef<Element | null>(null);
  const [running, setRunning] = useState(false);
  // A clock belongs to the active tab, not to a CSS animation or re-render.
  const next = React.useEffectEvent(advance);

  useEffect(() => {
    const node = section.current;
    if (!enabled || !node) return;
    const events = new AbortController();
    const { signal } = events;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    let timer = 0;
    let frame = 0;

    const stage = node.querySelector<HTMLElement>("[data-cinematic-stage]")!;
    let pressing = false;
    const shouldRun = () => {
      const fraction = coverage(node);
      const focused = node.contains(document.activeElement) ? document.activeElement : null;
      // A clicked tab can retain mouse focus through a whole scroll away.
      // Keep keyboard and form focus protected without locking future visits.
      if (!fraction) {
        manual.current = false;
        node.removeAttribute("data-manual");
        pointerSelection.current = focused?.matches('[role="tab"]:not(:focus-visible)') ? focused : null;
      }
      const holdFocus = focused && focused !== playback.current && (focused !== pointerSelection.current || focused.matches(":focus-visible"));
      return fraction > 0 && fraction <= .4 && !paused && !manual.current && !media.matches &&
        !document.hidden && !holdFocus && !pressing;
    };
    function update() {
      frame = 0;
      const play = shouldRun();
      setRunning(play);
      if (!play) {
        clearTimeout(timer);
        timer = 0;
      } else if (!timer) {
        timer = window.setTimeout(() => {
          timer = 0;
          if (shouldRun()) next();
          else setRunning(false);
        }, rotationMs);
      }
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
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
    node.addEventListener("focusin", () => { pointerSelection.current = null; schedule(); }, { signal });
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
    };
  }, [enabled, activeMode, paused]);

  return {
    section, running, playback, paused,
    toggle: () => {
      if (paused) {
        manual.current = false;
        section.current?.removeAttribute("data-manual");
      }
      setPaused(!paused);
    },
    stop: () => {
      // Once selected, the demo stays stationary while the visitor aims
      // at successive controls. Full exit or explicit Play restores entry.
      manual.current = true;
      section.current?.setAttribute("data-manual", "");
      setRunning(false);
    },
  };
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
  const rotation = useRotation(cinematic, activeMode, () => {
    setAnnouncement("");
    setActiveMode(SHOWROOM_MODES[(activeIndex + 1) % SHOWROOM_MODES.length].id);
  });

  const select = (index: number) => {
    setActiveMode(SHOWROOM_MODES[index].id);
    setAnnouncement(SHOWROOM_MODES[index].label + " example selected.");
  };

  const choose = (index: number) => {
    if (cinematic) {
      rotation.stop();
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

    if (cinematic) rotation.stop();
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
              onClick={rotation.toggle}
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
          <div
            data-cinematic-stage=""
            onClick={rotation.stop}
            onChange={rotation.stop}
            onKeyDown={rotation.stop}
          >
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
