import { afterEach, describe, expect, it, vi } from "vitest";
import { isCalmRoute, isCinematicEnabled } from "@/lib/motion/config";
import { usePageMotion } from "@/lib/motion/use-page-motion";

let cleanup: (() => void) | undefined;
vi.mock("react", () => ({ useEffect: (effect: () => () => void) => { cleanup = effect(); } }));
vi.mock("gsap", () => ({ gsap: { registerPlugin: vi.fn() } }));
vi.mock("gsap/ScrollTrigger", () => ({ ScrollTrigger: {} }));
vi.mock("@/lib/motion/cinematic", () => { throw Error("test chunk unavailable"); });

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("cinematic page readiness", () => {
  it("requires both flags and excludes exactly the calm routes", () => {
    for (const first of ["true", "false"]) for (const second of ["true", "false"]) {
      vi.stubEnv("NEXT_PUBLIC_MOTION_ENABLED", first);
      vi.stubEnv("NEXT_PUBLIC_MOTION_CINEMATIC", second);
      expect(isCinematicEnabled()).toBe(first === "true" && second === "true");
    }
    for (const path of ["/contact", "/start", "/privacy", "/terms"]) expect(isCalmRoute(path)).toBe(true);
    for (const path of ["/", "/work", "/about", "/engineering"]) expect(isCalmRoute(path)).toBe(false);
  });

  it.each(["active", "leaving", "restored"])("releases content if loading fails while %s", async state => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NEXT_PUBLIC_MOTION_ENABLED", "true");
    vi.stubEnv("NEXT_PUBLIC_MOTION_CINEMATIC", "true");
    vi.stubGlobal("document", { fonts: { ready: Promise.resolve() } });
    vi.stubGlobal("window", Object.assign(new EventTarget(), { setTimeout, clearTimeout }));
    const root = { setAttribute: vi.fn(), removeAttribute: vi.fn() };
    usePageMotion({ current: root as unknown as HTMLElement }, { cinematic: true });
    if (state !== "active") window.dispatchEvent(new Event("pagehide"));
    if (state === "restored") window.dispatchEvent(new Event("pageshow"));
    await vi.waitFor(() => expect(root.setAttribute).toHaveBeenCalledWith("data-layout-ready", ""));
    await new Promise(resolve => setTimeout(resolve, 550));
    expect(log).toHaveBeenCalledTimes(state === "leaving" ? 0 : 1);
  });
});
