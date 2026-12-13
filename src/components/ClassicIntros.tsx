import Link from "next/link";

/**
 * The fixed text at the top of the classic design's pages. Kept apart from
 * the pages themselves so the skeletons shown while a page loads can say the
 * same thing without loading the page's code.
 */

export function PickerIntro({ className }: { className?: string }) {
  return (
    <p className={className}>
      Select which agents you want to include for the random selection, then hit{" "}
      <strong>Randomize Agent</strong> to get your pick.
      <br />
      You can select/unselect agents individually, by role, or in one click with
      a preset. Keyboard shortcuts are available — click <strong>?</strong> on
      the bottom of the page to see the full list.
    </p>
  );
}

export function SquadIntro({ className }: { className?: string }) {
  return (
    <p className={className}>
      Choose your squad size and hit <strong>Randomize Squad</strong> to get a
      random squad.
      <br />
      You can select the pool of random agents for each slot and give it a name.
      <br />
      <strong>Share squad</strong> sends a link that reveals this squad — the
      agents stay hidden until it is opened.
    </p>
  );
}

export function PresetsIntro() {
  return (
    <>
      <p className="preset-page-intro">
        Presets save a set of agent filters so you can put them back in one
        click. Apply one from the Presets card above the agents on the{" "}
        <Link href="/" prefetch={false}>
          picker
        </Link>
        , or press its number key.
      </p>
      <p className="preset-page-intro">
        To change which agents a preset holds, apply it on the picker, adjust
        the filters there and press <strong>Update</strong>. The order below is
        the order the presets appear in — and the first ten are the ones the
        number keys reach.
      </p>
    </>
  );
}
