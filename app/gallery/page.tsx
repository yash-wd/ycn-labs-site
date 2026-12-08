import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/growth/growth.module.css";

export const metadata: Metadata = {
  title: "Learning gallery — YCN Labs",
  description:
    "Short videos that explain websites and business software in plain language.",
  robots: { index: false, follow: true },
};

export default function GalleryPage() {
  return (
    <div className={styles.page}>
      <div className={`${styles.container} ${styles.narrow}`}>
        <div className={styles.empty}>
          <h1 className={styles.h1}>Learning gallery</h1>
          <p className={styles.lede}>
            Short videos that explain websites and business software in plain language. We&apos;re preparing the first lessons and walkthroughs. They will appear here when they&apos;re ready. Until then, start with our guide:
          </p>
          <Link
            className={styles.button}
            href="/blog/before-you-rebuild-your-business-website"
          >
            Before you rebuild your website →
          </Link>
        </div>
      </div>
    </div>
  );
}
