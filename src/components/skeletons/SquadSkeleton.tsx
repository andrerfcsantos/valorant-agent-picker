import { SquadIntro } from "@/components/ClassicIntros";
import { LinkIcon } from "@/components/ShareButton";
import { MAX_SLOTS } from "@/lib/squadService";
import classic from "@/components/SquadContent.module.css";
import squad from "@/components/refresh/SquadRefresh.module.css";
import slot from "@/components/refresh/SquadSlotRefresh.module.css";
import ui from "@/components/refresh/ui.module.css";
import skeleton from "./Skeleton.module.css";

const SIZES = Array.from({ length: MAX_SLOTS }, (_, i) => i + 1);

/**
 * The squad generator before the saved squad is read: both designs' frames,
 * CSS showing the visitor's, with a blank row for each player of a full
 * squad, the size most visitors keep. See `PickerSkeleton`.
 */
export default function SquadSkeleton() {
  return (
    <>
      <main
        className={`only-refresh ${ui.page} ${squad.app}`}
        aria-busy="true"
        inert
      >
        <section className={squad.rail}>
          <h1 className={squad.heading}>Squad generator</h1>
          <p className={squad.intro}>
            Every player gets a different agent, from the agents selected for
            them while any are left.
          </p>
          <div className={squad.sizes}>
            <div className={squad.legend}>Players</div>
            <div className={squad.sizeRow}>
              {SIZES.map((size) => (
                <span key={size} className={squad.size}>
                  <span>{size}</span>
                </span>
              ))}
            </div>
          </div>
          <div className={ui.rollBar} data-roll-bar>
            <div className={ui.roll}>
              Roll the squad
              <kbd className={ui.kbd}>R</kbd>
            </div>
          </div>
        </section>

        <section className={squad.main}>
          <div className={squad.head}>
            <h2 className={squad.title}>Your squad</h2>
            <span className={ui.btn}>
              <LinkIcon />
              Share this squad
            </span>
            <span className={ui.btn}>
              <LinkIcon />
              Share this setup
            </span>
            <span className={ui.btn}>Copy as text</span>
          </div>
          <ol className={squad.slots}>
            {SIZES.map((size) => (
              <li key={size} className={slot.slot}>
                <div className={slot.row}>
                  <span className={`${slot.face} ${slot.faceEmpty}`} />
                  <div className={`${slot.who} ${skeleton.hidden}`}>
                    <span className={slot.nameInput}>Player {size}</span>
                    <div className={slot.result}>
                      <span className={slot.agentName}>Agent</span>
                    </div>
                  </div>
                  <div className={`${slot.actions} ${skeleton.hidden}`}>
                    <span className={ui.btn}>Reroll</span>
                    <span className={`${ui.btn} ${ui.caret}`}>
                      Selected: all
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <div
        className={`only-classic ${classic.container}`}
        aria-busy="true"
        inert
      >
        <h1 className={classic.title}>Build Your Squad</h1>
        <SquadIntro className={classic.pageDescription} />
        <div className={classic.sizeSelector}>
          {SIZES.map((size) => (
            <span
              key={size}
              className={`${classic.sizeButton} ${skeleton.classicBone}`}
            />
          ))}
        </div>
      </div>
    </>
  );
}
