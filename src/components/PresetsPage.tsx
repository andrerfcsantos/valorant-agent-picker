"use client";

import dynamic from "next/dynamic";
import { useDesign } from "@/context/DesignContext";
import { bootedClassic } from "@/lib/classicDesign";
import { preloadSpriteSheets } from "@/lib/preload";
import PresetsRefresh from "@/components/refresh/PresetsRefresh";
import PresetsSkeleton from "@/components/skeletons/PresetsSkeleton";

// The classic design is the exception now, so its code is fetched only for
// those on it, the skeleton standing in until it arrives.
const PresetsContent = dynamic(() => import("@/components/PresetsContent"), {
  loading: () => <PresetsSkeleton />,
});
if (bootedClassic()) void import("@/components/PresetsContent");

/** The manage presets page, in whichever design the visitor is on. */
export default function PresetsPage() {
  preloadSpriteSheets();
  const { design, ready } = useDesign();
  // The saved design is only known after mount. Rendering the default first
  // would show one design and then swap it for the other, so until then (and
  // in the static HTML) it is the page's frame in both, CSS showing the
  // visitor's.
  if (!ready) return <PresetsSkeleton />;
  return design === "refresh" ? <PresetsRefresh /> : <PresetsContent />;
}
