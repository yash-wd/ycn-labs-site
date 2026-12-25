import { ScrollTrigger } from "gsap/ScrollTrigger";

const ns = "http://www.w3.org/2000/svg";
function circle(radius: number) {
  const dot = document.createElementNS(ns, "circle");
  dot.setAttribute("r", String(radius));
  return dot;
}

// Use layout coordinates. The device, heading masks, magnetic button and pin
// all move independently of the places they occupy in the document.
function offset(el: HTMLElement, axis: "x" | "y") {
  let result = 0;
  for (let node: HTMLElement | null = el; node; node = node.offsetParent as HTMLElement | null) {
    result += axis === "y" ? node.offsetTop + (node.offsetParent?.clientTop ?? 0)
      : node.offsetLeft + (node.offsetParent?.clientLeft ?? 0);
  }
  return result;
}

export function signalThread(root: HTMLElement, phone: HTMLElement, desktop: boolean, signal: AbortSignal, highlightNotes: boolean) {
  // Leave the phone on the right of the centred mobile example disclaimer,
  // then turn into the left gutter below the text.
  const attachment = desktop ? .5 : .85;
  const button = root.querySelector<HTMLElement>("#start .ycnr-cta-primary")!;
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.classList.add("cinematic-thread");
  const path = document.createElementNS(ns, "path");
  const head = circle(4);
  head.classList.add("thread-head");
  const stops = Array.from(root.querySelectorAll<HTMLElement>(
    "#showroom-title, #ycnr-build-heading, #ycnr-process-heading, #ycnr-trust-heading, #ycnr-final-heading"
  ), title => ({ title, section: title.closest("section")!, node: circle(4), length: 0 }));
  svg.append(path, ...stops.map(stop => stop.node), head);
  root.append(svg);

  // Map the path length between landmarks to the corresponding scroll distance.
  // Otherwise wide horizontal runs push the glowing point outside the viewport.
  // Use the actual moving point, including on reverse scroll. Measure the
  // stationary rows only during layout refresh, never on each scroll.
  const notes = highlightNotes ? Array.from(root.querySelectorAll<HTMLElement>(".ycnr-trust-notes > div"),
    el => ({ el, top: 0, bottom: 0 })) : [];
  let lit: HTMLElement | undefined;
  let anchors: { y: number; length: number }[] = [];
  let length = 0;
  let arrived = false;
  let founderReached = false;
  let source: { x: number; y: number; tail: string };
  let extension = 0;
  function draw() {
    if (!length) return;
    const y = Math.max(0, window.scrollY);
    // While the device is on screen, tether the first segment to the lower
    // edge of the phone. Only this short segment changes during the hero.
    if (y <= source.y || extension) {
      let x = source.x;
      let start = source.y;
      if (y > 0 && y <= source.y) {
        const box = phone.getBoundingClientRect();
        const transform = new DOMMatrix(getComputedStyle(phone).transform);
        x = box.left + box.width * attachment + transform.m21 * phone.offsetHeight / 2;
        start = y + box.top + box.height / 2 + transform.m22 * phone.offsetHeight / 2;
      }
      extension = Math.hypot(source.x - x, source.y + 6 - start) - 6;
      path.setAttribute("d", `M${x},${start} L${source.x},${source.y + 6}${source.tail}`);
      path.style.strokeDasharray = String(length + extension);
    }
    let i = 1;
    while (i < anchors.length - 1 && y > anchors[i].y) i++;
    const a = anchors[i - 1], b = anchors[i];
    const fraction = Math.min(1, (y - a.y) / (b.y - a.y));
    const drawn = a.length + (b.length - a.length) * fraction;
    path.style.strokeDashoffset = String(length - drawn);
    const point = path.getPointAtLength(drawn + extension);
    head.style.transform = "translate(" + point.x + "px," + point.y + "px)";
    head.style.opacity = drawn > 0 ? "1" : "0";
    for (const stop of stops) stop.node.style.opacity = drawn >= stop.length ? "1" : "0";
    if (highlightNotes) {
      const next = notes.find(row => point.y >= row.top && point.y < row.bottom)?.el;
      if (next !== lit) {
        lit?.removeAttribute("data-lit-note");
        next?.setAttribute("data-lit-note", "");
        lit = next;
      }
    }
    const founder = stops[3];
    const reached = drawn >= founder.length;
    if (reached && !founderReached) {
      founder.node.animate([{ r: "4px" }, { r: "7px" }, { r: "4px" }], {
        duration: 380, easing: "ease-out",
      });
    }
    founderReached = reached;
    if (!arrived && drawn >= length) {
      arrived = true;
      button.setAttribute("data-thread-arrived", "");
    }
  }

  function measure() {
    const width = root.clientWidth;
    const edge = desktop ? Math.max(9, (width - 1216) / 4) : 7;
    const top = offset(root, "y");
    const left = offset(root, "x");
    notes.forEach((row, index) => {
      row.top = offset(row.el, "y") - top;
      row.bottom = row.top + row.el.offsetHeight;
      if (index) notes[index - 1].bottom = row.top;
    });
    const px = offset(phone, "x") - left + phone.offsetWidth * attachment;
    const py = offset(phone, "y") - top + phone.offsetHeight;
    const bx = offset(button, "x") - left;
    const by = offset(button, "y") - top;
    const finish = Math.min(ScrollTrigger.maxScroll(window), top + by - innerHeight * .48);
    let x = desktop ? width - edge : edge;
    const origin = `M${px},${py} v6`;
    let d = origin + ` q0,18 ${desktop ? 18 : -18},18 H${x + (desktop ? -14 : 14)} Q${x},${py + 24} ${x},${py + 38}`;
    anchors = [{ y: 0, length: 0 }];
    function anchor(at: number) {
      if (at <= anchors[anchors.length - 1].y || at >= finish) return;
      path.setAttribute("d", d);
      anchors.push({ y: at, length: path.getTotalLength() });
    }
    for (const [index, stop] of stops.entries()) {
      const { section, title, node } = stop;
      const slot = section.closest<HTMLElement>(".pin-spacer") ?? section;
      const boundary = offset(slot, "y") - top;
      const y = boundary + offset(title, "y") - offset(section, "y") + title.offsetHeight / 2;
      if (desktop && index > 0) {
        const next = width - x;
        // Cross the page in the padding between sections, outside the copy.
        const r = Math.min(48, edge + 12);
        const turn = next < x ? -r : r;
        d += ` V${boundary - r}`;
        anchor(top + boundary - innerHeight * .72);
        d += ` Q${x},${boundary} ${x + turn},${boundary} H${next - turn} Q${next},${boundary} ${next},${boundary + r}`;
        anchor(top + boundary - innerHeight * .44);
        x = next;
      }
      const nodeY = desktop && index === stops.length - 1 ? by - 80 : y;
      d += " V" + nodeY;
      node.setAttribute("cx", String(x));
      node.setAttribute("cy", String(nodeY));
      path.setAttribute("d", d);
      stop.length = path.getTotalLength();
      const trigger = top + nodeY - innerHeight * .52;
      if (trigger > anchors[anchors.length - 1].y && trigger < finish) {
        anchors.push({ y: trigger, length: stop.length });
      }
    }
    const endX = bx + button.offsetWidth / 2;
    const endY = by + button.offsetHeight / 2;
    d += desktop
      ? ` Q${x},${by - 48} ${x - 32},${by - 48} H${endX + 25} Q${endX},${by - 48} ${endX},${by - 23} V${by - 5}`
      : ` V${endY - 14} Q${x},${endY} ${x + 14},${endY} H${bx - 5}`;
    path.setAttribute("d", d);
    source = { x: px, y: py, tail: d.slice(origin.length) };
    length = path.getTotalLength();
    path.style.strokeDasharray = String(length);
    anchors.push({ y: finish, length });
    draw();
  }

  let frame = 0;
  function schedule() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(measure);
  }
  const observer = new ResizeObserver(schedule);
  observer.observe(root);
  ScrollTrigger.addEventListener("refresh", schedule);
  document.fonts.addEventListener("loadingdone", schedule, { signal });
  window.addEventListener("resize", schedule, { signal });
  window.addEventListener("scroll", draw, { passive: true, signal });
  signal.addEventListener("abort", () => {
    observer.disconnect();
    ScrollTrigger.removeEventListener("refresh", schedule);
    cancelAnimationFrame(frame);
    lit?.removeAttribute("data-lit-note");
    svg.remove();
    button.removeAttribute("data-thread-arrived");
  }, { once: true });
  schedule();
}
