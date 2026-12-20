"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { afterLoadIdle } from "@/lib/motion/after-load-idle";
import { Visit, Business } from "./JourneyScreens";
import device from "./HeroSection.module.css";
import controls from "./ShowroomFoundation.module.css";
import s from "./Journey.module.css";

export function HeroJourney() {
  const preview = useRef<HTMLAnchorElement>(null);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const link = preview.current!;
    const observer = new IntersectionObserver(([entry]) => {
      link.toggleAttribute("data-in-view", entry.isIntersecting);
    });
    observer.observe(link);
    const check = () => link.toggleAttribute("data-hidden", document.hidden);
    check();
    document.addEventListener("visibilitychange", check);
    const cancel = afterLoadIdle(() => setReady(true));
    return () => {
      cancel();
      document.removeEventListener("visibilitychange", check);
      observer.disconnect();
    };
  }, []);

  return (
    <div className={s.demo}>
      <a className={device.heroPreview} href="#showroom" ref={preview}
        data-journey={ready ? "ready" : "initial"} data-paused={paused}
        aria-labelledby="hero-examples-link">
        <div className={device.heroSceneShop}>
          <div className={device.heroGlowOrbit} aria-hidden="true" />
          <div data-device="laptop" className={`${device.heroLaptop} ${s.position}`} aria-hidden="true" inert>
            <div className={`${device.heroLaptop} ${s.laptop}`}>
              <div className={device.heroLaptopCamera} />
              <div className={device.heroLaptopBezel}><Business ready={ready} /></div>
              <div className={device.heroLaptopNeck} />
              <div className={device.heroLaptopBase} />
            </div>
          </div>
          <div data-device="phone" className={`${device.heroHandset} ${s.position}`} aria-hidden="true" inert>
            <div className={`${device.heroHandset} ${s.phone}`}>
              <div className={device.heroPhoneButtons} />
              <div className={device.heroPhoneGlass}>
                <div className={device.heroPhoneStatus}><span>9:41</span><span>●●●</span></div>
                <div className={device.heroPhoneIsland} />
                <Visit ready={ready} />
                <div className={device.heroPhoneHome} />
              </div>
            </div>
          </div>
          {ready && (
            <svg className={s.transfer} aria-hidden="true" viewBox="0 0 500 400" preserveAspectRatio="none">
              <path d="M420 155 Q455 -30 222 64" stroke="currentColor" fill="none" strokeWidth="2" opacity=".6" />
              <g className={s.signal} fill="currentColor">
                <circle r="16" opacity=".25" />
                <circle r="7" stroke="white" strokeWidth="2" />
              </g>
            </svg>
          )}
          <p className={device.heroSceneHint}>Examples only.</p>
        </div>
      </a>
      <button type="button" className={`${controls.selector} ${controls.playback} ${s.control}`}
        aria-label={paused ? "Play demonstration" : "Pause demonstration"}
        onClick={() => setPaused(value => !value)}>
        {paused ? <Play size={18} aria-hidden /> : <Pause size={18} aria-hidden />}
      </button>
    </div>
  );
}
