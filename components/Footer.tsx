import { localViewer25 } from "@/lib/motion/preview21";
import { CopyPicker, FooterCopy } from "./r2/CopyPreview";
import { ReviewText } from "./r2/FounderPreview";
import { CopyrightName } from "./CopyrightName";
import Link from "next/link";
import Image from "next/image";

export function Footer() {
  return (
    <footer className="border-t border-slate-200 dark:border-slate-800 bg-[var(--footer-bg)] text-slate-600 dark:text-slate-400 text-sm transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-16">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-12">
          {/* Brand Col */}
          <div className="md:col-span-2 space-y-4">
            <Link href="/" className="inline-block">
              <div className="relative w-36 h-8">
                {/* Dark-letter logo on light canvas (same pairing as Header) */}
                <Image
                  src="/brand/ycn-logo-light-transparent-224.png"
                  alt="YCN Labs"
                  fill
                  sizes="144px"
                  className="object-contain block dark:hidden"
                  style={{ objectPosition: "left center" }}
                />
                {/* White-letter logo on dark canvas */}
                <Image
                  src="/brand/ycn-logo-dark-transparent-224.png"
                  alt="YCN Labs"
                  fill
                  sizes="144px"
                  className="object-contain hidden dark:block"
                  style={{ objectPosition: "left center" }}
                />
              </div>
            </Link>
            <p className="type-copy-body text-slate-600 dark:text-slate-400 max-w-sm">
              <ReviewText
                original="YCN Labs — technology and software built around how businesses work."
                revised="YCN Labs — a founder-led software and web studio in Hyderabad, India."
              />
            </p>
            <p className="type-caption text-slate-500 dark:text-slate-400">
              Software, engineered to hold up.
            </p>
          </div>

          {/* Navigation Col */}
          <div className="space-y-3">
            <h3 className="type-kicker text-slate-900 dark:text-slate-200">
              Navigation
            </h3>
            <ul className="space-y-2 type-copy-body text-sm">
              <li>
                <Link href="/what-we-solve" className="hover:text-[var(--link-text)] transition-colors">
                  What We Solve
                </Link>
              </li>
              <li>
                <Link href="/work" className="hover:text-[var(--link-text)] transition-colors">
                  Work
                </Link>
              </li>
              <li>
                <Link href="/how-we-work" className="hover:text-[var(--link-text)] transition-colors">
                  How We Work
                </Link>
              </li>
              <li>
                <Link href="/engineering" className="hover:text-[var(--link-text)] transition-colors">
                  Engineering
                </Link>
              </li>
              <li>
                <Link href="/about" className="hover:text-[var(--link-text)] transition-colors">
                  About
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-[var(--link-text)] transition-colors">
                  Start a Project
                </Link>
              </li>
            </ul>
          </div>

          {/* Standards & Legal Col */}
          <div className="space-y-3">
            <h3 className="type-kicker text-slate-900 dark:text-slate-200">
              Integrity & Legal
            </h3>
            <ul className="space-y-2 type-copy-body text-sm">
              <li>
                <Link href="/credits" className="hover:text-[var(--link-text)] transition-colors">
                  Asset Credits & Provenance
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-[var(--link-text)] transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-[var(--link-text)] transition-colors">
                  Terms of Service
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-8 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 type-caption text-slate-500 dark:text-slate-400">
          <p>© {new Date().getFullYear()} <CopyrightName />. All rights reserved.</p>
          <p>
            <FooterCopy>
              <ReviewText
                original="Built with Next.js &amp; TypeScript"
                revised="Your domain and accounts stay in your name."
              />
            </FooterCopy>
          </p>
        </div>
      </div>
      {localViewer25 && !process.env.CI && !process.env.NETLIFY && <CopyPicker />}
    </footer>
  );
}
