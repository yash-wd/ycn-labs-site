"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { localViewer25 } from "@/lib/motion/preview21";
import styles from "./CopyPreview.module.css";

const features = [
  {
    label: "Where to start",
    heading: "Losing enquiries? Doing it all by hand?",
    description: "Tell our founder where the work gets stuck. He will help you decide what is worth fixing first.",
  },
  {
    label: "What you get",
    heading: "Built to bring enquiries in, not just look good.",
    description: "Every page we make has one job: help a customer understand you, trust you and get in touch.",
  },
  {
    label: "How to begin",
    heading: "Come with a problem, not a plan.",
    description: "You do not need a brief or the right words. Explain it the way you would to a friend.",
  },
  {
    label: "Close to you",
    heading: "A studio in Hyderabad you can actually reach.",
    description: "Message the founder on WhatsApp or send a note. You get a reply from a person, in plain language.",
  },
  {
    label: "Who you work with",
    heading: "We speak business, not code.",
    description: "You describe the problem in your own words. We handle the technical side and explain each choice simply.",
  },
];

const lines = [
  "Have a problem to solve? Let's talk.",
  "Tell us what you'd like to make easier.",
  "No brief needed. Just start the conversation.",
  "Made in Hyderabad for businesses like yours.",
  "Small business? You are who we build for.",
];

type Key = "copy" | "foot";
const defaults = { copy: 3, foot: 2 };
const changed = "ycn:copy-preview";

function subscribe(update: () => void) {
  window.addEventListener("popstate", update);
  window.addEventListener(changed, update);
  return () => {
    window.removeEventListener("popstate", update);
    window.removeEventListener(changed, update);
  };
}

// Zero keeps the existing page content outside the local viewer.
function useChoice(key: Key) {
  const fallback = localViewer25 ? defaults[key] : 0;
  return useSyncExternalStore(subscribe, () => {
    const value = new URLSearchParams(location.search).get(key);
    return value && /^[1-5]$/.test(value) ? Number(value) : fallback;
  }, () => fallback);
}

export function useFeatureCopy() {
  return features[useChoice("copy") - 1];
}

export function FooterCopy({ children }: { children: ReactNode }) {
  return lines[useChoice("foot") - 1] ?? children;
}

export function CopyPicker() {
  const home = usePathname() === "/";
  const copy = useChoice("copy");
  const foot = useChoice("foot");

  function select(key: Key, number: number) {
    const url = new URL(location.href);
    if (home) url.searchParams.set("copy", String(copy));
    url.searchParams.set("foot", String(foot));
    url.searchParams.set(key, String(number));
    history.replaceState(null, "", url);
    // replaceState does not emit popstate.
    window.dispatchEvent(new Event(changed));
  }

  function row(key: Key, label: string, active: number) {
    return (
      <div role="group" aria-label={label} className={styles.row}>
        <span>{label}</span>
        {[1, 2, 3, 4, 5].map(number => (
          <button type="button" key={number} aria-pressed={active === number}
            onClick={() => select(key, number)}>
            {number}
          </button>
        ))}
      </div>
    );
  }

  return (
    <aside aria-label="Copy preview" className={styles.space}>
      <div className={styles.panel}>
        {home && row("copy", "Feature text", copy)}
        {row("foot", "Footer line", foot)}
      </div>
    </aside>
  );
}
