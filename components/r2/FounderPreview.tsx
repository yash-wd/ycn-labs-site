"use client";

import { useSyncExternalStore } from "react";
import { localViewer22, localViewer23, localViewer24, preview22, preview23, preview24 } from "@/lib/motion/preview21";

// URL-only previews opt in after hydration. The local review build renders
// the approved copy in the HTML, even before the client bundle is ready.
function subscribe(update: () => void) {
  window.addEventListener("popstate", update);
  return () => window.removeEventListener("popstate", update);
}

export function useFounderPreview() {
  return useSyncExternalStore(subscribe, preview22, () => localViewer22);
}

export function useReview23() {
  return useSyncExternalStore(subscribe, preview23, () => localViewer23);
}

export function useReview24() {
  return useSyncExternalStore(subscribe, preview24, () => localViewer24);
}

export function ReviewText({ original, revised }: { original: string; revised: string }) {
  return useReview24() ? revised : original;
}

export const introduction = "The founder leads every project. When a project needs more hands, we will bring in others to help, and you will be told who is doing what before work starts.";

export function StudioStructure() {
  const review = useFounderPreview();
  return (
    <>
      <p style={{ marginBottom: "14px" }}>
        {review
          ? `YCN Labs is a founder-led studio. ${introduction} Whoever helps, the founder stays accountable for the work.`
          : "YCN Labs is a founder-led studio. The founder leads every project. When a project needs more hands, we will bring in specialists, and you will be told who is doing what before work starts."}
      </p>
      <p>
        {review
          ? "You communicate directly with the person responsible for the delivery. There are no account managers in the middle."
          : "You communicate directly with the person responsible for the delivery. There are no account managers in the middle and no unexpected subcontractors."}
      </p>
    </>
  );
}
