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

// Automatic changes never call the tab-selection handlers. Those handlers
// intentionally focus a tab and announce a visitor's explicit selection.
function useRotation(cinematic: boolean) {
  const section = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [idle, setIdle] = useState(true);
  const [manual, setManual] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const node = section.current;
    if (!cinematic || !node) return;
    const events = new AbortController();
    const { signal } = events;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    let hovering = matchMedia("(hover: hover)").matches && node.matches(":hover");
    const update = () => {
      setReduced(media.matches);
      setIdle(!document.hidden && !hovering && !node.contains(document.activeElement));
    };
    node.addEventListener("pointerenter", event => {
      hovering = event.pointerType !== "touch";
      update();
    }, { signal });
    node.addEventListener("pointerleave", () => { hovering = false; update(); }, { signal });
    node.addEventListener("focusin", update, { signal });
    node.addEventListener("focusout", () => queueMicrotask(update), { signal });
    document.addEventListener("visibilitychange", update, { signal });
    media.addEventListener("change", update, { signal });
    update();

    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.intersectionRatio >= .5);
      // A partial scroll out of view must not undo a deliberate selection.
      if (!entry.isIntersecting) setManual(false);
    }, { threshold: [0, .5] });
    const cancel = afterLoadIdle(() => observer.observe(node));
    return () => {
      cancel();
      observer.disconnect();
      events.abort();
    };
  }, [cinematic]);

  const stopped = paused || manual;
  return {
    section, stopped, idle,
    enabled: cinematic && !reduced,
    showProgress: cinematic && !reduced && visible && !stopped,
    stop: () => setManual(true),
    toggle: () => {
      setManual(false);
      setPaused(!stopped);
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

  const rotation = useRotation(cinematic);
  const [announcement, setAnnouncement] = useState("");
  const pending = useRef<AbortController | null>(null);
  const [phase, setPhase] = useState<"out" | "in" | "auto" | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  const select = (index: number) => {
    setActiveMode(SHOWROOM_MODES[index].id);
    setAnnouncement(SHOWROOM_MODES[index].label + " example selected.");
  };

  const choose = (index: number) => {
    const mode = SHOWROOM_MODES[index].id;
    if (!cinematic) {
      select(index);
      return;
    }
    rotation.stop();
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    tabRefs.current[index]?.focus({ preventScroll: true });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPhase(null);
    if (reduced.matches || mode === activeMode) {
      select(index);
      pending.current = null;
      return;
    }

    setPhase("out");
    let timer = window.setTimeout(() => {
      select(index);
      setPhase("in");
      timer = window.setTimeout(() => {
        setPhase(null);
        pending.current = null;
      }, 400);
    }, 400);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  };

  const activeIndex = SHOWROOM_MODES.findIndex((m) => m.id === activeMode);
  const advance = () => {
    if (!rotation.showProgress || !rotation.idle || document.hidden ||
        rotation.section.current?.contains(document.activeElement)) return;
    setAnnouncement("");
    setActiveMode(SHOWROOM_MODES[(activeIndex + 1) % SHOWROOM_MODES.length].id);
    setPhase("auto");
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
    if (pending.current) {
      pending.current.abort();
      pending.current = null;
      setPhase(null);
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

  // Hover, focus and playback state only affect the timer and controls.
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
              {isSelected && rotation.showProgress && (
                <span
                  aria-hidden="true"
                  className={styles.progress}
                  style={{ animationPlayState: rotation.idle ? "running" : "paused" }}
                  onAnimationEnd={advance}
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
        <h2 id="showroom-title" className={styles.showroomTitle}>
          Explore what we can build
        </h2>
        {rotation.enabled && (
          <button
            type="button"
            className={`${styles.selector} ${styles.playback}`}
            aria-label={rotation.stopped ? "Play examples" : "Pause examples"}
            onClick={rotation.toggle}
          >
            {rotation.stopped ? <Play size={18} aria-hidden /> : <Pause size={18} aria-hidden />}
          </button>
        )}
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
            data-phase={phase}
            onClick={rotation.stop}
            onChange={rotation.stop}
            onKeyDown={rotation.stop}
            onAnimationEnd={event => {
              if (event.target === event.currentTarget && phase === "auto") setPhase(null);
            }}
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
