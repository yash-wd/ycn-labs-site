"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ArrowUp, MessageCircle, X } from "lucide-react";
import { chatCopy as c, chatControls } from "@/lib/chat/copy";
import { closeLabel, fresh, hints, limits, ordinal, prepare, singleLine, submit, type Notice, type Question } from "./flow";
import { SiteMotion } from "@/components/motion/SiteMotion";
import { isCinematicEnabled } from "@/lib/motion/config";
import { place } from "./position";
import "./chat.css";

type Props = { notice: Notice; portrait: HTMLImageElement; dismissed: RefObject<boolean>; scrolled: RefObject<boolean> };

// Draw from the one already decoded local portrait. New <img> elements
// would issue GETs on every turn when the browser cache is disabled.
function Photo({ src }: { src: HTMLImageElement }) {
  const surface = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    surface.current?.getContext("2d")?.drawImage(src, 0, 0);
  }, [src]);
  return <canvas ref={surface} aria-hidden="true" width={src.naturalWidth} height={src.naturalHeight} />;
}

function Prompt({ text, photo, help, animate = false }: {
  text: string; photo: HTMLImageElement; help?: string; animate?: boolean;
}) {
  const words = text.split(" ");
  return <div className="chat-turn">
    <span className="chat-avatar"><Photo src={photo} /></span>
    <div className="chat-bubble">
      {animate ? <>
        <span className="sr-only">{text}</span>
        <span aria-hidden="true" className="chat-words">{words.map((word, i) =>
          <span key={i} style={{ animationDelay: (375 * i / (words.length - 1 || 1)) + "ms" }}>
            {i ? " " : ""}{word}
          </span>)}</span>
      </> : text}
      {help && <small>{help}</small>}
    </div>
  </div>;
}

function Conversation({ notice, portrait, onExit }: Omit<Props, "dismissed" | "scrolled"> & { onExit: () => void }) {
  const panel = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const [flow, setFlow] = useState(fresh);
  const [sending, setSending] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [shimmer, setShimmer] = useState(false);
  const { step, answers, end, pending, error } = flow;
  const q = step === "welcome" || step === "complete" ? null : step;
  const choices = q === "need" ? c.choices : q === "method" ? c.methods : null;
  const [intro, disclosure] = c.welcome.split(". ");
  const [before, after] = disclosure.split(c.policyLink);
  const phrase = before.trimEnd().split(" ");
  const together = phrase.splice(-2).join(" ");
  const closing = useRef(false);

  useLayoutEffect(() => {
    const dialog = panel.current!;
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>(".chat-start")?.focus({ preventScroll: true });
    const viewport = window.visualViewport;
    const fit = () => {
      const height = viewport?.height ?? innerHeight;
      dialog.style.setProperty("--available", height + "px");
      dialog.style.setProperty("--vtop", (viewport?.offsetTop ?? 0) + "px");
      dialog.toggleAttribute("data-compact", height < 560);
      if (log.current) log.current.scrollTop = log.current.scrollHeight;
    };
    fit();
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    return () => {
      request.current?.abort();
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      dialog.close();
    };
  }, []);

  function exit() {
    if (closing.current) return;
    closing.current = true;
    confirm.current?.close();
    request.current?.abort();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) onExit();
    else setLeaving(true);
  }
  useEffect(() => {
    if (!leaving) return;
    const id = window.setTimeout(onExit, 180);
    return () => clearTimeout(id);
  }, [leaving, onExit]);

  function askClose() {
    if (!q) return exit();
    confirm.current?.showModal();
  }

  useLayoutEffect(() => {
    if (!shimmer) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const show = () => setShimmer(false);
    const id = window.setTimeout(show, 450);
    reduced.addEventListener("change", show);
    return () => {
      clearTimeout(id);
      reduced.removeEventListener("change", show);
    };
  }, [shimmer, step]);

  useLayoutEffect(() => {
    const history = log.current;
    if (!history) return;
    history.scrollTop = history.scrollHeight;
    if (shimmer || sending) return;
    const active = panel.current;
    if (!confirm.current?.open) {
      const target = active?.querySelector<HTMLElement>(error && pending ? ".chat-retry" :
        q === "method" ? ".chat-choices button" : q ? "input" : ".chat-finish");
      target?.focus({ preventScroll: true });
    }
    // The live region is the only automatic announcement of a new prompt.
    // The visual words are hidden from AT. History can still be read on demand.
    if (live.current) live.current.textContent = error || end || (q && c[q]) || "";
  }, [q, end, error, pending, shimmer, sending]);

  function arrive(next: typeof flow) {
    if (input.current) input.current.value = "";
    if (live.current) live.current.textContent = "";
    setShimmer(next.step !== "complete" && !matchMedia("(prefers-reduced-motion: reduce)").matches);
    setFlow(next);
  }
  async function send(value = "", skip = false) {
    if (request.current || shimmer || closing.current || !q || confirm.current?.open) return;
    const next = prepare(flow, value, skip, notice);
    if (next.error) return setFlow(next);
    if (!next.pending) return arrive(next);
    const controller = new AbortController();
    request.current = controller;
    setFlow(next);
    setSending(true);
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    const result = await submit(next, controller.signal);
    clearTimeout(timeout);
    request.current = null;
    if (closing.current) return;
    setSending(false);
    if (result.error) setFlow(result);
    else arrive(result);
  }

  const saved = Object.keys(answers) as Question[];
  return <>
    <dialog ref={panel} aria-labelledby="chat-title" aria-describedby="chat-subtitle"
      onCancel={event => { event.preventDefault(); askClose(); }}
      className="chat-panel" data-started={step !== "welcome" || undefined} data-leaving={leaving || undefined}>
      <div className="chat-bar">
        <span className="chat-avatar"><Photo src={portrait} /></span>
        <div>
          <h2 id="chat-title">{step === "welcome" ? c.greeting : c.launcher}</h2>
          <p id="chat-subtitle">{c.header}</p>
        </div>
        <button className="chat-icon" aria-label={c.close} onClick={askClose}><X aria-hidden /></button>
      </div>
      <span ref={live} className="sr-only" aria-live="polite" aria-atomic="true" />
      {step === "welcome" ? <div className="chat-welcome">
        <p>{intro}.</p>
        <p>{phrase.join(" ")} <span className="chat-together">{together}</span>{" "}
          <a href="/privacy" target="_blank" rel="noopener noreferrer">{c.policyLink}</a>{after}</p>
        <p>{c.facts}</p>
        <button className="chat-action chat-start" onClick={() => arrive({ ...flow, step: "need" })}>{c.start}</button>
      </div> : <>
        {q && <div className="chat-progress" aria-hidden="true">
          <span><i style={{ width: (ordinal[q] / 6 * 100) + "%" }} /></span>{ordinal[q]} / 6
        </div>}
        <div className="chat-history" tabIndex={0} ref={log}>
          {saved.map(key => <Fragment key={key}>
            <Prompt text={c[key]} photo={portrait} />
            <div className="chat-bubble chat-own">{answers[key]}</div>
          </Fragment>)}
          {q && (shimmer ? <div className="chat-turn chat-wait" aria-hidden="true">
            <span className="chat-avatar"><Photo src={portrait} /></span><div className="chat-bubble" />
          </div> : <Prompt key={q} text={c[q]} help={hints[q]} photo={portrait} animate />)}
          {pending && <div className="chat-bubble chat-own" aria-busy={sending}>{pending.value}</div>}
          {!pending && !shimmer && choices && <div className="chat-choices">
            {choices.map(label => <button key={label} onClick={() => send(label)}>{label}</button>)}
          </div>}
          {end && <Prompt text={end} photo={portrait} />}
        </div>
        {end && <button className="chat-finish chat-action" onClick={exit}>{c.close}</button>}
        {q && !shimmer && (q !== "method" || pending) && <form className="chat-editor" autoComplete="off"
          onSubmit={e => { e.preventDefault(); void send(input.current?.value); }}>
          {pending ? <button className="chat-retry chat-action" type="submit" disabled={sending}>{c.send}</button>
            : <div className="chat-row">
              <div className="chat-writer">
                <input key={q} ref={input} type={q === "mobile" ? "tel" : "text"}
                  aria-label={c[q]} maxLength={limits[q]}
                  onPaste={event => {
                    // Native single-line inputs discard newlines before onChange.
                    const raw = event.clipboardData.getData("text/plain");
                    const pasted = singleLine(raw);
                    if (pasted === raw) return;
                    event.preventDefault();
                    const field = event.currentTarget;
                    const start = field.selectionStart ?? field.value.length;
                    const stop = field.selectionEnd ?? start;
                    const room = field.maxLength - (field.value.length - (stop - start));
                    const insert = field.maxLength < 0 ? pasted : pasted.slice(0, Math.max(0, room)).replace(/[\uD800-\uDBFF]$/, "");
                    if (insert) field.setRangeText(insert, start, stop, "end");
                  }}
                  placeholder={q === "mobile" ? c.mobileHelp.split(".")[0] : undefined}
                  aria-describedby={q === "mobile" || q === "email" ? "chat-agreement" : undefined}
                  aria-invalid={!!error} autoComplete="off" spellCheck={false} autoCapitalize="off"
                  inputMode={q === "mobile" ? "tel" : q === "email" ? "email" : "text"}
                  enterKeyHint="send" onKeyDown={event => {
                    if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229)) {
                      event.preventDefault();
                    }
                  }} />
                <button type="submit" className="chat-action" aria-label={c.send}>
                  {q === "more" ? c.send : <ArrowUp aria-hidden />}
                </button>
              </div>
              {q === "more" && <button type="button" onClick={() => send("", true)}>{c.skip}</button>}
            </div>}
          {q === "mobile" && <div id="chat-agreement"><p>{c.consent}</p><p>{c.saving}</p></div>}
          {q === "email" && <div id="chat-agreement"><p>{c.emailConsent}</p></div>}
          {error && <p className="chat-error">{error}</p>}
        </form>}
      </>}
    </dialog>
    <dialog ref={confirm} className="chat-confirm" aria-labelledby="chat-close-title">
      <h2 id="chat-close-title">{closeLabel(flow, sending)}</h2>
      <div className="chat-row">
        <button onClick={() => confirm.current?.close()}>{chatControls.stay}</button>
        <button className="chat-action" onClick={exit}>{c.close}</button>
      </div>
    </dialog>
  </>;
}

export default function GuidedChat({ notice, portrait, dismissed, scrolled }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const reset = () => setOpen(false);
    window.addEventListener("pagehide", reset);
    window.addEventListener("pageshow", reset);
    const cleanup = place(root.current!, dismissed, scrolled);
    return () => {
      cleanup();
      window.removeEventListener("pagehide", reset);
      window.removeEventListener("pageshow", reset);
    };
  }, [dismissed, scrolled]);
  function quiet() {
    dismissed.current = true;
    root.current?.removeAttribute("data-invite");
    root.current?.removeAttribute("data-pulse");
  }
  function openChat() {
    quiet();
    setOpen(true);
  }
  function closeChat() {
    setOpen(false);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const button = launcher.current;
      if (!button) return;
      if (getComputedStyle(button).visibility === "visible") button.focus({ preventScroll: true });
      else document.querySelector<HTMLElement>("header a[href]")?.focus({ preventScroll: true });
    }));
  }
  return <>
    {!isCinematicEnabled() && <SiteMotion />}
    <div className="guided-chat" ref={root} data-open={open || undefined}>
      <div className="chat-invite">
        <button onClick={openChat} aria-haspopup="dialog">{c.teaser}</button>
        <button className="chat-icon" aria-label={c.close} onClick={() => {
          quiet();
          launcher.current?.focus({ preventScroll: true });
        }}><X aria-hidden /></button>
      </div>
      <button ref={launcher} onClick={openChat} data-chat-launch="" className="chat-action"
        aria-label={c.launcher} aria-haspopup="dialog" aria-expanded={open}>
        <MessageCircle aria-hidden /><span>{c.launcher}</span>
      </button>
      {open && <Conversation notice={notice} portrait={portrait} onExit={closeChat} />}
    </div>
  </>;
}
