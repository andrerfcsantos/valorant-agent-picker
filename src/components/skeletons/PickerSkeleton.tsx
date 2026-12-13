import { PickerIntro } from "@/components/ClassicIntros";
import { LinkIcon } from "@/components/ShareButton";
import { PoolEditorSkeleton } from "@/components/refresh/PoolEditor";
import classic from "@/components/PickerContent.module.css";
import pool from "@/components/refresh/AgentPool.module.css";
import picker from "@/components/refresh/PickerRefresh.module.css";
import toolbar from "@/components/refresh/PresetToolbar.module.css";
import ui from "@/components/refresh/ui.module.css";
import skeleton from "./Skeleton.module.css";

/**
 * The random agent page before its first roll: the page's frame in both
 * designs, CSS showing the visitor's, with blanks where the agent, the
 * selection and the settings go. It is what the static HTML paints, so the
 * page has its shape before React has loaded, and it does not move when the
 * real page replaces it. Nothing in it can be used yet, so it is inert.
 */
export default function PickerSkeleton() {
  return (
    <>
      <main
        className={`only-refresh ${ui.page} ${picker.app}`}
        aria-busy="true"
        inert
      >
        <section className={picker.rail}>
          <h1 className={picker.lead}>You should play</h1>
          <div className={picker.portraitFrame}>
            <div className={picker.portrait} />
          </div>
          <p className={`${picker.name} ${skeleton.hidden}`}>Agent</p>
          <div className={`${picker.role} ${skeleton.hidden}`}>Role</div>
          <div className={picker.actions}>
            <span className={ui.btn}>
              <LinkIcon />
              Share this roll
            </span>
          </div>
          <div className={ui.rollBar} data-roll-bar>
            <div className={ui.roll}>
              Roll an agent
              <kbd className={ui.kbd}>R</kbd>
            </div>
          </div>
          <details className={picker.settings}>
            <summary>Roll settings</summary>
          </details>
        </section>

        <div className={picker.side}>
          <section className={pool.pool}>
            <div className={pool.head}>
              <h2 className={pool.heading}>Agent selection</h2>
              <div className={`${pool.summary} ${skeleton.hidden}`}>
                {/* The role is what the pool's own layout keys on. */}
                {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- stands in for the live count, hidden and inert */}
                <span role="status">All agents are selected.</span>
                <span className={ui.link}>Clear selection</span>
              </div>
              <div className={pool.tools}>
                <span className={ui.btn}>
                  <LinkIcon />
                  Share selection
                </span>
              </div>
            </div>
            <div className={toolbar.dock}>
              <div className={toolbar.bar} />
            </div>
            <PoolEditorSkeleton rail />
          </section>
        </div>
      </main>

      <div
        className={`only-classic ${classic.mainContainer}`}
        aria-busy="true"
        inert
      >
        <div className={classic.row}>
          <div className={classic.leftContent}>
            <h1 className={classic.leftTitle}>You should play</h1>
            <details className={classic.optionsDetails}>
              <summary className={classic.optionsSummary}>
                &#9881; Options <span className={classic.optionsArrow}></span>
              </summary>
            </details>
            <div className={classic.resultCard}>
              <div className={classic.portraitContainer} />
              <h2 className={`${classic.chosenAgentName} ${skeleton.hidden}`}>
                Agent
              </h2>
              <div className={`${classic.resultActions} ${skeleton.hidden}`}>
                <span className={classic.allButton}>Share this agent</span>
              </div>
            </div>
            <div className={classic.randomAgentButton}>Randomize Agent</div>
          </div>
          <div className={classic.rightContent}>
            <h1 className={classic.rightTitle}>Filter Agents</h1>
            <PickerIntro className={classic.pageDescription} />
          </div>
        </div>
      </div>
    </>
  );
}
