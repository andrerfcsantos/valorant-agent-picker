"use client";

import dynamic from "next/dynamic";
import { useDesign } from "@/context/DesignContext";
import { usePicker } from "@/hooks/usePicker";
import { bootedClassic } from "@/lib/classicDesign";
import { preloadSpriteSheets } from "@/lib/preload";
import PickerRefresh from "@/components/refresh/PickerRefresh";
import PickerSkeleton from "@/components/skeletons/PickerSkeleton";

// The classic design is the exception now, so its code is fetched only for
// those on it, the skeleton standing in until it arrives.
const PickerContent = dynamic(() => import("@/components/PickerContent"), {
  loading: () => <PickerSkeleton />,
});
// Its own boundary, so a slow fetch holds back only the notice.
const ClassicDesignNotice = dynamic(
  () => import("@/components/ClassicDesignNotice"),
  { loading: () => null },
);
if (bootedClassic()) void import("@/components/PickerContent");

/**
 * The random agent page, in whichever design the visitor is on.
 *
 * The page's behaviour lives here, above the choice of design, so switching
 * only swaps the view: the agent on screen, the options and a shared link's
 * undo all carry over.
 */
export default function PickerPage() {
  preloadSpriteSheets();
  const { design, ready } = useDesign();
  const picker = usePicker();
  // The saved design and options are only known after mount. Rendering the
  // defaults first would show one design and then swap it for the other, so
  // until then (and in the static HTML) it is the page's frame in both, CSS
  // showing the visitor's.
  if (!ready || !picker.mounted) return <PickerSkeleton />;
  if (design === "refresh") return <PickerRefresh picker={picker} />;
  return (
    <>
      <ClassicDesignNotice />
      <PickerContent picker={picker} />
    </>
  );
}
