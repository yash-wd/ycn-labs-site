export function founderClearance() {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-height")) + 12;
}

// Shared by the pre-mount layout and the live ScrollTrigger.
export function founderTop(stage: HTMLElement) {
  const free = innerHeight - Math.ceil(stage.getBoundingClientRect().height);
  const top = Math.max(founderClearance(), Math.min(free / 2 + 24, free - 12));
  return top <= free - 12 ? top : null;
}
