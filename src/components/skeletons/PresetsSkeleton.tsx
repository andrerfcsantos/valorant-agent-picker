import { PresetsIntro } from "@/components/ClassicIntros";
import { PresetIntro } from "@/components/refresh/PresetManager";
import presets from "@/components/refresh/PresetsRefresh.module.css";
import ui from "@/components/refresh/ui.module.css";

/**
 * The manage presets page before the saved presets are read: both designs'
 * frames, CSS showing the visitor's, with the list left empty. See
 * `PickerSkeleton`.
 */
export default function PresetsSkeleton() {
  return (
    <>
      <main
        className={`only-refresh ${ui.page} ${presets.app}`}
        aria-busy="true"
        inert
      >
        <section className={presets.rail}>
          <h1 className={presets.heading}>Manage presets</h1>
          <PresetIntro className={presets.intro} />
          <span className={`${ui.btn} ${presets.back}`}>
            Back to the picker
          </span>
        </section>
        <div className={presets.main} />
      </main>

      <div className="only-classic preset-page" aria-busy="true" inert>
        <h1>Manage presets</h1>
        <PresetsIntro />
      </div>
    </>
  );
}
