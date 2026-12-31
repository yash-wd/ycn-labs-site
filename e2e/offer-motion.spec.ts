import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const offers = "#what-we-build .ycnr-offer[data-motion-card]";

async function visit(page: Page, reduced = false) {
  await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
  await page.goto("/");
  await expect(page.locator(offers)).toHaveCount(6);
  await expect(page.locator("[data-layout-ready]")).toBeAttached();
  if (!reduced) await expect(page.locator("#why-ycn")).toHaveAttribute("data-sequence", "");
  await page.mouse.move(1, 1);
}

// Cross both edges with every card, including the last row. Use the stationary
// grid for scroll destinations so a transform cannot move its own checkpoint.
async function traverse(page: Page, step: number) {
  return page.locator(offers).evaluateAll(async (cards, stride) => {
    const grid = cards[0].parentElement!.getBoundingClientRect();
    const start = Math.round(scrollY + grid.top - innerHeight - 80);
    const end = Math.round(scrollY + grid.bottom + 80);
    const frame = () => new Promise(requestAnimationFrame);
    const passes = [];
    for (const direction of [1, -1]) {
      if (direction === -1) {
        scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
        await frame();
        await frame();
        for (const card of cards) {
          const css = getComputedStyle(card);
          if (card.getBoundingClientRect().bottom > 0 || css.opacity !== "1" ||
              !new DOMMatrix(css.transform).isIdentity) {
            throw new Error("Unsettled offer at page end: " + card.textContent);
          }
        }
      }
      const results = cards.map(() => ({
        entered: false, exited: false, motion: false, crossed: false, still: true,
        prepared: false, firstOpacity: -1, lastOpacity: 0, popped: false,
        firstY: 0, firstScale: 1,
      }));
      const from = direction === 1 ? start : end;
      for (let distance = 0; distance < end - start + stride; distance += stride) {
        scrollTo({ top: from + direction * distance, behavior: "instant" });
        await frame();
        cards.forEach((card, i) => {
          const rect = card.getBoundingClientRect();
          const css = getComputedStyle(card);
          const opacity = Number(css.opacity);
          const matrix = new DOMMatrix(css.transform);
          const settled = opacity === 1 && matrix.isIdentity;
          const state = results[i];
          if (!settled) state.motion = true;
          if (direction === -1 && !state.crossed) {
            // Undo translation and centre scaling to check the actual layout edge.
            const bottom = rect.bottom - matrix.m42 + (rect.height / matrix.d - rect.height) / 2;
            if (bottom <= 0 && opacity === 0 && matrix.m42 === -56) state.prepared = true;
            if (rect.bottom > 0) {
              if (state.firstOpacity < 0) {
                state.firstOpacity = opacity;
                state.firstY = matrix.m42;
                state.firstScale = matrix.a;
              }
              if (opacity < state.lastOpacity) state.popped = true;
              state.lastOpacity = opacity;
            }
          }
          if (rect.top <= innerHeight / 2 && rect.bottom >= innerHeight / 2) {
            state.crossed = true;
            if (!settled) state.still = false;
          }
          if (rect.bottom <= 0 || rect.top >= innerHeight) return;
          if (opacity > 0 && opacity < 1 && matrix.a < 1) {
            if (!state.crossed && matrix.m42 * direction > 0) state.entered = true;
            if (state.crossed && matrix.m42 * direction < 0) state.exited = true;
          }
        });
      }
      passes.push(results);
    }
    return passes;
  }, step);
}

if (isCinematicEnabled()) {
  for (const [width, height] of [[393, 852], [1440, 900]]) {
    test.describe(`offer motion ${width}x${height}`, () => {
      test.use({ viewport: { width, height } });

      test("a section jump settles every in-view offer within 450 ms", async ({ page }) => {
        await visit(page);
        const elapsed = await page.evaluate(async selector => {
          const cards = [...document.querySelectorAll<HTMLElement>(selector)];
          const start = performance.now();
          document.querySelector("#what-we-build")!.scrollIntoView({ behavior: "instant" });
          const grid = cards[0].parentElement!.getBoundingClientRect();
          const first = cards[0].offsetTop;
          // Use layout positions so a translated card cannot escape the check.
          const visible = cards.filter(card => {
            const top = grid.top + card.offsetTop - first;
            return top < innerHeight && top + card.offsetHeight > 0;
          });
          if (!visible.length) throw new Error("No offers in view after jump");
          do {
            await new Promise(requestAnimationFrame);
            if (visible.every(card => {
              const css = getComputedStyle(card);
              return css.opacity === "1" && new DOMMatrix(css.transform).isIdentity;
            })) return performance.now() - start;
          } while (performance.now() - start < 450);
          throw new Error("Offers did not settle after jump");
        }, offers);
        expect(elapsed).toBeLessThanOrEqual(450);
      });

      test("replays rise and return, keeping the midpoint still even on a flick", async ({ page }) => {
        await visit(page);
        for (const step of [12, 12, 48]) {
          const passes = await traverse(page, step);
          for (const card of passes[1]) {
            expect(card).toMatchObject({ prepared: true, firstOpacity: 0, popped: false });
            expect(card.firstY).toBe(-56);
            expect(card.firstScale).toBeCloseTo(0.95, 5);
          }
          for (const pass of passes) {
            for (const card of pass) {
              expect(card).toMatchObject({ crossed: true, still: true });
              if (step === 12) expect(card).toMatchObject({ entered: true, exited: true });
            }
          }
        }
      });

      test("reduced motion keeps every card opaque and untransformed", async ({ page }) => {
        await visit(page, true);
        for (const pass of await traverse(page, 24)) {
          for (const card of pass) {
            expect(card).toMatchObject({ motion: false, crossed: true });
          }
        }
      });

      test("keyboard focus settles the card and Enter opens contact", async ({ page }) => {
        await visit(page);
        const cards = page.locator(offers);
        await cards.first().focus();
        for (let i = 1; i < 6; i++) {
          await page.keyboard.press("Tab");
          const card = cards.nth(i);
          await expect(card).toBeFocused();
          await expect(card).toHaveAttribute("href", "/contact");
          await expect(card).toHaveCSS("outline-style", "solid");
          expect(await card.evaluate(node => {
            const css = getComputedStyle(node);
            return node.matches(":focus-visible") && parseFloat(css.outlineWidth) > 0 &&
              css.opacity === "1" && new DOMMatrix(css.transform).isIdentity;
          })).toBe(true);
          // Native focus scrolling can round the bottom edge to the next CSS pixel.
          await expect.poll(() => card.evaluate(node => {
            const box = node.getBoundingClientRect();
            return box.top >= 0 && Math.floor(box.bottom) <= innerHeight;
          })).toBe(true);
        }
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/\/contact\/?$/);
      });

      test("settled offers stay clear through short steps and pauses in both directions", async ({ page }) => {
        await visit(page);
        const passes = await page.locator(offers).evaluateAll(async nodes => {
          const cards = nodes as HTMLElement[];
          const grid = cards[0].parentElement!;
          const box = grid.getBoundingClientRect();
          const start = Math.round(scrollY + box.top - innerHeight - 125);
          const steps = Math.ceil((scrollY + box.bottom + 125 - start) / 96);
          const frame = () => new Promise(requestAnimationFrame);
          scrollTo({ top: start, behavior: "instant" });
          await frame();
          const passes = [];
          for (const direction of [1, -1]) {
            const settled = new Set<HTMLElement>();
            const seen = new Set<HTMLElement>();
            const sample = async () => {
              await frame();
              const origin = grid.getBoundingClientRect().top;
              for (const card of cards) {
                const top = origin + card.offsetTop - cards[0].offsetTop;
                if (top >= innerHeight || top + card.offsetHeight <= 0) {
                  settled.delete(card);
                  continue;
                }
                const css = getComputedStyle(card);
                if (css.opacity === "1" && new DOMMatrix(css.transform).isIdentity) {
                  settled.add(card);
                  seen.add(card);
                } else if (settled.has(card)) {
                  throw new Error(`Settled offer moved at ${scrollY}: ${card.textContent}`);
                }
              }
            };
            for (let step = 0; step < steps; step++) {
              for (let i = 0; i < 8; i++) {
                scrollBy({ top: direction * 12, behavior: "instant" });
                await sample();
              }
              const until = performance.now() + 400;
              while (performance.now() < until) await sample();
            }
            passes.push({ seen: seen.size, remaining: settled.size });
          }
          return passes;
        });
        expect(passes).toEqual([{ seen: 6, remaining: 0 }, { seen: 6, remaining: 0 }]);
      });

      test("continuous upward travel releases the last rested offer for exit", async ({ page }) => {
        await visit(page);
        const result = await page.locator(offers).evaluateAll(async nodes => {
          const first = nodes[0] as HTMLElement, last = nodes[nodes.length - 1] as HTMLElement;
          const grid = first.parentElement!;
          const top = () => grid.getBoundingClientRect().top + last.offsetTop - first.offsetTop;
          const start = Math.round(scrollY + top() - innerHeight / 2);
          scrollTo({ top: start, behavior: "instant" });
          await new Promise(resolve => setTimeout(resolve, 1000));
          const css = getComputedStyle(last);
          const rested = Math.abs(top() - innerHeight / 2) <= 1 &&
            css.opacity === "1" && new DOMMatrix(css.transform).isIdentity;
          let exit = false;
          for (let distance = 8; distance < innerHeight; distance += 8) {
            scrollTo({ top: start - distance, behavior: "instant" });
            await new Promise(requestAnimationFrame);
            if (last.getBoundingClientRect().top >= innerHeight) break;
            const matrix = new DOMMatrix(css.transform);
            if (Number(css.opacity) < 1 && Number(css.opacity) > 0 && matrix.m42 > 0) {
              if (start - scrollY < innerHeight * .2) throw new Error("Early exit");
              exit = true;
            }
          }
          return { rested, exit };
        });
        expect(result).toEqual({ rested: true, exit: true });
      });

      test("the last row clears the note throughout a continuous downward pass", async ({ page }) => {
        await visit(page);
        const gaps = await page.locator(offers).evaluateAll(async nodes => {
          const cards = nodes as HTMLElement[];
          const row = cards.filter(card => card.offsetTop === cards[cards.length - 1].offsetTop);
          const note = document.querySelector("#what-we-build .ycnr-understated")!;
          const grid = cards[0].parentElement!.getBoundingClientRect();
          const start = Math.round(scrollY + grid.top - innerHeight - 125);
          const end = Math.ceil(scrollY + grid.bottom + 125);
          const minima = row.map(() => Infinity);
          const visible = (node: Element, box: DOMRect) =>
            box.top < innerHeight && box.bottom > 0 && Number(getComputedStyle(node).opacity) > .2;
          for (let y = start; y <= end; y += 8) {
            scrollTo({ top: y, behavior: "instant" });
            await new Promise(requestAnimationFrame);
            const below = note.getBoundingClientRect();
            if (!visible(note, below)) continue;
            row.forEach((card, i) => {
              const box = card.getBoundingClientRect();
              if (visible(card, box)) minima[i] = Math.min(minima[i], below.top - box.bottom);
            });
          }
          return minima;
        });
        expect(gaps).toHaveLength(width === 393 ? 1 : 3);
        for (const gap of gaps) {
          expect(Number.isFinite(gap)).toBe(true);
          expect(gap).toBeGreaterThanOrEqual(0);
        }
      });

      for (const stop of ["R1 below header", "R3 at 80%", "bottom peek under 9%"] as const) {
        test(`settles every intersecting offer at rest: ${stop}`, async ({ page }) => {
          await visit(page);
          const result = await page.locator(offers).evaluateAll(async (nodes, position) => {
            const cards = nodes as HTMLElement[];
            const first = cards[0], last = cards[cards.length - 1];
            const grid = first.parentElement!;
            const header = document.querySelector("#navbar-root")!;
            const origin = grid.getBoundingClientRect().top + scrollY;
            const lastTop = origin + last.offsetTop - first.offsetTop;
            const topStop = position === "R1 below header";
            const reverse = position === "R3 at 80%";
            const target = Math.round(topStop
              ? origin + first.offsetHeight - header.getBoundingClientRect().height - 60
              : lastTop - innerHeight * (reverse ? .8 : .92));
            const step = async (y: number) => {
              scrollTo({ top: y, behavior: "instant" });
              await new Promise(requestAnimationFrame);
            };
            // Walk into the stop to avoid the section-jump shortcut. Restore
            // the auto-hiding header before the last short downward step.
            const start = reverse ? Math.ceil(lastTop + last.offsetHeight + 80) : target - innerHeight;
            const end = topStop ? target + 32 : target;
            const stride = reverse ? -12 : 12;
            for (let y = start; reverse ? y > end : y < end; y += stride) await step(y);
            if (topStop) {
              await step(end);
              await new Promise(requestAnimationFrame);
              await step(target - 16);
              await new Promise(requestAnimationFrame);
            }
            await step(target);
            await new Promise(resolve => setTimeout(resolve, 1000));

            const gridTop = grid.getBoundingClientRect().top;
            const visible = cards.filter(card => {
              const box = card.getBoundingClientRect();
              const top = gridTop + card.offsetTop - first.offsetTop;
              return (top < innerHeight && top + card.offsetHeight > 0) ||
                (box.top < innerHeight && box.bottom > 0);
            });
            return {
              includesTarget: visible.includes(topStop ? first : last),
              belowHeader: first.getBoundingClientRect().bottom - header.getBoundingClientRect().bottom,
              bottomDepth: (innerHeight - last.getBoundingClientRect().top) / innerHeight,
              unsettled: visible.filter(card => {
                const css = getComputedStyle(card);
                return css.opacity !== "1" || !new DOMMatrix(css.transform).isIdentity;
              }).map(card => card.textContent),
            };
          }, stop);
          expect(result.includesTarget).toBe(true);
          expect(result.unsettled).toEqual([]);
          if (stop === "R1 below header") expect(Math.abs(result.belowHeader - 60)).toBeLessThan(2);
          else if (stop === "R3 at 80%") expect(result.bottomDepth).toBeCloseTo(.2, 2);
          else {
            expect(result.bottomDepth).toBeGreaterThan(0);
            expect(result.bottomDepth).toBeLessThan(.09);
          }
        });
      }
    });
  }
}
