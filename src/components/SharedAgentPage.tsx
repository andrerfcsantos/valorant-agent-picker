"use client";

import dynamic from "next/dynamic";
import { useDesign } from "@/context/DesignContext";
import { bootedClassic } from "@/lib/classicDesign";
import { preloadSpriteSheets } from "@/lib/preload";
import { SharedLoading } from "@/components/skeletons/SharedLoading";
import { useSharedAgent } from "@/hooks/useSharedAgent";
import SharedAgentRefresh from "@/components/refresh/SharedAgentRefresh";

// The classic design is the exception now, so its code is fetched only for
// those on it, the skeleton standing in until it arrives.
const SharedAgentContent = dynamic(
  () => import("@/components/SharedAgentContent"),
  {
    loading: () => <SharedLoading />,
  },
);
if (bootedClassic()) void import("@/components/SharedAgentContent");

/**
 * The page a "Share this roll" link opens, in whichever design the visitor is
 * on. Its behaviour is `useSharedAgent`, called here so that switching design
 * keeps the roll.
 */
export default function SharedAgentPage() {
  preloadSpriteSheets();
  const { design, ready } = useDesign();
  const shared = useSharedAgent();
  // The saved design is only known after mount; see PickerPage.
  if (!ready) return <SharedLoading />;
  if (design === "refresh") return <SharedAgentRefresh shared={shared} />;
  return <SharedAgentContent shared={shared} />;
}
