"use client";

import dynamic from "next/dynamic";
import { useDesign } from "@/context/DesignContext";
import { bootedClassic } from "@/lib/classicDesign";
import { preloadSpriteSheets } from "@/lib/preload";
import { SharedLoading } from "@/components/skeletons/SharedLoading";
import { useSharedSquad } from "@/hooks/useSharedSquad";
import SharedSquadRefresh from "@/components/refresh/SharedSquadRefresh";

// The classic design is the exception now, so its code is fetched only for
// those on it, the skeleton standing in until it arrives.
const SharedSquadContent = dynamic(
  () => import("@/components/SharedSquadContent"),
  {
    loading: () => <SharedLoading />,
  },
);
if (bootedClassic()) void import("@/components/SharedSquadContent");

/**
 * The page a "Share this squad" link opens, in whichever design the visitor
 * is on. Its behaviour is `useSharedSquad`, called here so that switching
 * design keeps the squad.
 */
export default function SharedSquadPage() {
  preloadSpriteSheets();
  const { design, ready } = useDesign();
  const shared = useSharedSquad();
  // The saved design is only known after mount; see PickerPage.
  if (!ready) return <SharedLoading />;
  if (design === "refresh") return <SharedSquadRefresh shared={shared} />;
  return <SharedSquadContent shared={shared} />;
}
