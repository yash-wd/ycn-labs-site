// Do not compete with first paint. Each subscriber gets its own idle task.
export function afterLoadIdle(run: () => void) {
  let cancel = () => window.removeEventListener("load", schedule);
  function schedule() {
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(run, { timeout: 800 });
      cancel = () => window.cancelIdleCallback(id);
    } else {
      const id = window.setTimeout(run, 32);
      cancel = () => window.clearTimeout(id);
    }
  }
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
  return () => cancel();
}
