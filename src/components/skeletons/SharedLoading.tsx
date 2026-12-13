import classic from "@/components/SharedContent.module.css";
import shared from "@/components/refresh/Shared.module.css";
import ui from "@/components/refresh/ui.module.css";

/**
 * What a share page shows while it reads its link: each design's empty page,
 * CSS showing the visitor's, so the footer starts where it will stay.
 */
export function SharedLoading() {
  return (
    <>
      <main className={`only-refresh ${ui.page} ${shared.blank}`} />
      <div className={`only-classic ${classic.container}`} />
    </>
  );
}
