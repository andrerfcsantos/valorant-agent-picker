/**
 * The only module that talks to PostHog.
 *
 * Components call {@link track} with an event from {@link EventMap}, so the
 * whole schema lives here and a typo or a stray property is a compile error.
 * When analytics is off (the env vars are absent) every call is a silent
 * no-op.
 *
 * The SDK is not part of the page's own JavaScript: {@link initAnalytics}
 * fetches it once the page has loaded and the browser is idle, so its parse
 * and start-up do not compete with the first paint and hydration. Events and
 * design registrations made before then wait in a queue, keep their order and
 * their time, and go out as soon as it has started.
 *
 * The slim build halves the SDK's share of the JS, but it ships an empty
 * extension registry — anything not listed in `__extensionClasses` below is
 * simply never constructed, silently. Each bundle here is a loader stub; the
 * heavy payload (rrweb and friends) still arrives lazily from `api_host`.
 */
import type {
  CaptureResult,
  PostHog,
  Properties,
} from "posthog-js/dist/module.slim";
import type { Role } from "@/data/agents";
import { type Design, type DesignChoice, readDesignChoice } from "@/lib/design";
import { whenIdle } from "@/lib/idle";
import { DEFAULT_PRESET_ID_PREFIX } from "@/lib/presets/defaults";
import { SHARE_PARAM } from "@/lib/share/urls";

/** One value per share surface, so the funnel can tell them apart. */
export type ShareType =
  | "agent_result"
  | "picker_preset"
  | "squad_result"
  | "squad_preset"
  | "preset";

export type ShareSource =
  | "picker"
  | "squad"
  | "shared_agent"
  | "shared_squad"
  | "preset_bar"
  | "manage_page";

export type PresetKind = "builtin" | "custom";

/** Where a preset was applied from. */
export type PresetApplySource = "chip" | "keyboard" | "manage_page";

/**
 * How the design on an event came about: the build's default, or the
 * visitor's own switch.
 */
export type DesignOrigin = "default" | "chosen";

/** Which control a visitor used to change design. */
export type DesignSwitchSource = "classic_notice" | "nav";

interface AgentPoolProps {
  pool_size: number;
  /** Every key in the pool, so exclusions are queryable per agent. */
  pool_agent_keys: string[];
  pool_controller: number;
  pool_duelist: number;
  pool_initiator: number;
  pool_sentinel: number;
}

/** The full pool composition, attached to each roll instead of per-toggle events. */
export function agentPoolProps(
  pool: readonly { key: string; role: Role }[],
): AgentPoolProps {
  const count = (role: Role) =>
    pool.filter((agent) => agent.role === role).length;
  return {
    pool_size: pool.length,
    pool_agent_keys: pool.map((agent) => agent.key),
    pool_controller: count("CONTROLLER"),
    pool_duelist: count("DUELIST"),
    pool_initiator: count("INITIATOR"),
    pool_sentinel: count("SENTINEL"),
  };
}

export function presetKind(id: string): PresetKind {
  return id.startsWith(DEFAULT_PRESET_ID_PREFIX) ? "builtin" : "custom";
}

/** Built-in ids are safe to log; custom names are the visitor's own words. */
export function builtinId(id: string): string | undefined {
  return id.startsWith(DEFAULT_PRESET_ID_PREFIX)
    ? id.slice(DEFAULT_PRESET_ID_PREFIX.length)
    : undefined;
}

type EventMap = {
  agent_randomized: {
    source: "picker" | "shared_result";
    agent_key: string;
    agent_role: Role;
    non_repeating: boolean;
  } & AgentPoolProps;
  squad_randomized: {
    source: "generator" | "shared_result";
    squad_size: number;
    filtered_slot_count: number;
  };
  squad_slot_rerolled: {
    source: "generator" | "shared_result";
    squad_size: number;
    slot_index: number;
  };
  squad_size_changed: { squad_size: number };
  squad_copied_as_text: { squad_size: number };
  squad_slot_filters_changed: {
    action: "edit" | "reset" | "reset_all";
    /** Null when every slot was reset at once. */
    slot_index: number | null;
    disabled_count: number;
  };
  agent_filters_changed: {
    action:
      | "select_all"
      | "unselect_all"
      | "select_role"
      | "unselect_role"
      | "select_only_role";
    role?: Role;
  };
  picker_option_changed: {
    option: "show_portrait" | "non_repeating";
    enabled: boolean;
  };
  share_link_copied: {
    share_type: ShareType;
    source: ShareSource;
    /** "fallback" means the clipboard failed and the link was shown instead. */
    method: "clipboard" | "fallback";
  };
  shared_link_opened: {
    share_type: ShareType | "unknown";
    valid: boolean;
    invalid_reason?: string;
  };
  shared_preset_undone: { share_type: "picker_preset" | "squad_preset" };
  shared_preset_dismissed: { share_type: "picker_preset" | "squad_preset" };
  preset_applied: {
    preset_kind: PresetKind;
    /** Stable id for built-ins; custom names stay private. */
    builtin_id?: string;
    agent_count: number;
    source: PresetApplySource;
  };
  preset_created: {
    agent_count: number;
    /** Saved from the agents selected, or started empty in the manager. */
    source: "selection" | "blank";
  };
  preset_updated: { preset_kind: PresetKind; agent_count: number };
  preset_deleted: { preset_kind: PresetKind };
  preset_managed: {
    action:
      | "renamed"
      | "duplicated"
      | "moved"
      | "reverted"
      | "unselected"
      | "restored_defaults"
      | "agents_edited"
      | "delete_undone";
  };
  keyboard_shortcut_used: { key: string };
  /**
   * A visitor moved between the classic and the new design. Every event also
   * carries the `design` it happened under (see {@link registerDesign}), so
   * this one is for the moment of switching: who tries the new design, from
   * which control, and who goes back.
   */
  design_switched: {
    from: Design;
    to: Design;
    source: DesignSwitchSource;
  };
  /** The notice that the classic design is going away was closed. */
  design_classic_notice_dismissed: Record<string, never>;
  /**
   * A design banner's feedback link led to Discord. The registered `design`
   * and `design_origin` tell which banner it was: the classic design's
   * notice, or the new design's for those who chose it or got it by default.
   */
  design_feedback_clicked: Record<string, never>;
  /** The banner asking for feedback on the new design was closed. */
  design_feedback_dismissed: Record<string, never>;
  /** Someone opened a shared roll and asked to see what it was. */
  shared_result_revealed: { share_type: "agent_result" | "squad_result" };
};

/**
 * Events fired so often that sending each one would dominate the event quota,
 * mapped to "send one in this many". Rolling is the site's core loop: users
 * re-roll dozens to thousands of times per visit. Role buttons get clicked in
 * bursts, and every roll already carries the whole pool. Most shortcuts are
 * `r`, which is a roll. Keep these in step with the Overwatch Hero Picker: the
 * two sites share one event quota.
 */
const SAMPLE_EVERY: Partial<Record<keyof EventMap, number>> = {
  agent_randomized: 20,
  agent_filters_changed: 10,
  keyboard_shortcut_used: 10,
};

/** Added to every event listed in {@link SAMPLE_EVERY}. */
export interface SampleProps {
  /**
   * How many occurrences this event stands for: 1 for a page's first, which
   * is always sent, and the sampling interval for the rest. Sum it, rather
   * than counting events, to estimate the true total; the estimate is
   * unbiased overall and within any breakdown, such as per agent.
   */
  sample_weight: number;
  /** Which occurrence this is since the page loaded, counting unsent ones. */
  page_occurrence: number;
}

/**
 * Keeps the first occurrence, so "did this visit roll at all" stays exact,
 * then each later one independently with probability 1/`every`.
 *
 * Random rather than every n-th on purpose. A fixed stride would hand each
 * kept event the weight of the rolls before it, crediting them to whatever
 * agent and pool the kept roll happened to have, and would drop the rolls
 * after a page's last kept one: a visit of 8 rolls would count as 1. Here
 * every kept event stands only for rolls like itself.
 */
export function createSampler(
  every: number,
  random: () => number = Math.random,
): () => SampleProps | null {
  let occurrences = 0;
  return () => {
    occurrences += 1;
    if (occurrences === 1) return { sample_weight: 1, page_occurrence: 1 };
    if (random() * every >= 1) return null;
    return { sample_weight: every, page_occurrence: occurrences };
  };
}

const samplers = new Map<keyof EventMap, () => SampleProps | null>();

function sampleFor(event: keyof EventMap): SampleProps | null | undefined {
  const every = SAMPLE_EVERY[event];
  if (every === undefined) return undefined;
  let sampler = samplers.get(event);
  if (!sampler) {
    sampler = createSampler(every);
    samplers.set(event, sampler);
  }
  return sampler();
}

/**
 * Share payloads travel in the `d` query param as unique blobs, and squad
 * links carry player names. Left alone they would make every share link its
 * own URL in PostHog, fragmenting the pages you most want to compare, and
 * leak those names — so the blob never leaves the browser.
 */
const SECRET_PARAMS = new Set([SHARE_PARAM]);
const QUERY_PARAM = /([?&])([^=&#]*)=([^&#]*)/g;

/** A query param's name as the page reads it, or null when it cannot be decoded. */
function paramName(raw: string): string | null {
  try {
    return decodeURIComponent(raw.replace(/\+/g, " "));
  } catch {
    return null;
  }
}

/**
 * A URL with share payloads replaced by a placeholder. Names are compared
 * decoded, as URLSearchParams reads them, so `%64=` is caught like `d=`; a
 * name that cannot be decoded is redacted to be safe.
 */
export function redactUrl(value: string): string {
  return value.replace(
    QUERY_PARAM,
    (match, separator: string, name: string) => {
      const decoded = paramName(name);
      if (decoded !== null && !SECRET_PARAMS.has(decoded)) return match;
      return `${separator}${name}=REDACTED`;
    },
  );
}

/** One entry of a `$exception` event's `$exception_list`. */
type CapturedException = {
  mechanism?: { synthetic?: boolean };
  stacktrace?: { frames?: unknown[] };
};

/**
 * An extension or injected script that throws reaches `window.onerror` as a
 * bare message string. PostHog wraps it as a synthetic `$exception` with no
 * stack frames, so there is no source file to symbolicate and nothing that
 * ties it to our code. Drop these; real errors keep their frames and pass
 * through.
 */
export function isStacklessThirdPartyException(event: CaptureResult): boolean {
  if (event.event !== "$exception") return false;
  const list = event.properties?.$exception_list as
    | CapturedException[]
    | undefined;
  if (!Array.isArray(list) || list.length === 0) return false;
  return list.every(
    (exception) =>
      exception?.mechanism?.synthetic === true &&
      !exception?.stacktrace?.frames?.length,
  );
}

/** Event payloads are shallow; anything deeper than this is left as is. */
const MAX_SCRUB_DEPTH = 8;

/**
 * Redacts share payloads from every string in an event's properties, at any
 * depth and inside arrays: exception lists nest the page URL in their frames,
 * and any property could end up holding a link.
 */
export function scrubSecrets(
  container: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet(),
): void {
  if (typeof container !== "object" || container === null) return;
  if (depth > MAX_SCRUB_DEPTH || seen.has(container)) return;
  seen.add(container);
  const record = container as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const value = record[key];
    if (typeof value === "string") record[key] = redactUrl(value);
    else scrubSecrets(value, depth + 1, seen);
    // Keys too: heatmaps key `$heatmap_data` by page URL.
    const safeKey = redactUrl(key);
    if (safeKey === key) continue;
    const scrubbed = record[key];
    delete record[key];
    // Two URLs that differ only in their payload now share a key.
    const existing = record[safeKey];
    record[safeKey] =
      Array.isArray(existing) && Array.isArray(scrubbed)
        ? [...existing, ...scrubbed]
        : scrubbed;
  }
}

/** An event said to PostHog before it had started, kept to be said later. */
type PendingCapture = {
  kind: "capture";
  event: string;
  properties: Properties;
  timestamp: Date;
  /** Set on a page load's own views: the id of the load that made it. */
  ownView?: string;
};

/** Something said to PostHog before it had started, kept to be said later. */
type PendingCall =
  | { kind: "register"; properties: Properties }
  | PendingCapture;
/** The started SDK, or null while it is loading or when analytics is off. */
let client: PostHog | null = null;
/** True from {@link initAnalytics} until the SDK has started or failed to. */
let starting = false;
let pending: PendingCall[] = [];
/**
 * A visit that somehow piles up this much before the SDK starts is not
 * worth holding more of in memory.
 */
const MAX_PENDING = 200;

/**
 * The page an event happened on. PostHog reads the URL when an event is
 * sent, so an event held back while the visitor moved on to another route
 * would be counted on that route instead; the SDK lets the event's own
 * properties win. Share payloads in it are redacted on the way out.
 */
function pageContext(): Properties {
  if (typeof window === "undefined") return {};
  const { href, host, pathname } = window.location;
  return { $current_url: href, $host: host, $pathname: pathname };
}

/** Where events still held when a page goes away wait for the next one. */
const HANDOFF_KEY = "analyticsHandoff";

/** The design every event is stamped with, as of {@link initAnalytics}. */
let designAtStart: Properties = {};
/** This page load, to tell its own views from ones handed to it. */
let pageId = "";
/** The path of the last view held for the SDK, so each is held once. */
let lastViewPath: unknown;
/** True once the SDK has started: from then on it counts route changes. */
let sdkStarted = false;
/**
 * While this page's events wait for the SDK's first view: sends them now,
 * by beacon when the page is going away.
 */
let finishWaiting: ((leaving?: boolean) => void) | null = null;
/**
 * When the view the SDK will count happened. PostHog stamps its first view
 * with the time it starts, which can be after events on the page.
 */
let viewLeftToSdkAt: Date | null = null;
/**
 * The title a held view was seen under. PostHog stamps a pageview with the
 * document's title as it sends it, which by then may be another page's.
 */
const QUEUED_TITLE = "__queued_title";

/** A view of the page the visitor is on now, held for the SDK. */
function heldView(): PendingCapture {
  return {
    kind: "capture",
    event: "$pageview",
    properties: {
      ...pageContext(),
      ...(typeof document === "undefined"
        ? {}
        : { [QUEUED_TITLE]: document.title }),
    },
    timestamp: new Date(),
    ownView: pageId,
  };
}

/**
 * Holds a view of a route the visitor moved to before the SDK started, which
 * would otherwise not be counted: the SDK only watches route changes once it
 * is running. Called on each route change; a repeat is ignored. Returns a
 * way to give the view the new page's title, which the router may set a
 * little after the change, or null when nothing was held.
 */
export function notePageview(): ((title: string) => void) | null {
  if (!starting || sdkStarted || pending.length >= MAX_PENDING) return null;
  const view = heldView();
  if (view.properties.$pathname === lastViewPath) return null;
  lastViewPath = view.properties.$pathname;
  pending.push(view);
  return (title) => {
    view.properties[QUEUED_TITLE] = title;
  };
}

/**
 * The held events as they would have been sent: each stamped with the
 * design registered when it happened, since the page that registered it is
 * going away. Registrations themselves are left behind.
 */
function captureHandoff(): PendingCapture[] {
  let design = designAtStart;
  const out: PendingCapture[] = [];
  for (const call of pending) {
    if (call.kind === "register") design = { ...design, ...call.properties };
    else out.push({ ...call, properties: { ...design, ...call.properties } });
  }
  return out;
}

/** Leaves the held events for the next page of the visit, in this tab. */
function handOff(): void {
  // Started and only waiting on its first view: the SDK can take the events
  // now, and sends what it holds as the page goes.
  if (finishWaiting) {
    finishWaiting(true);
    return;
  }
  if (client || !starting) return;
  const calls = captureHandoff();
  // Registrations stay: a page restored from the back/forward cache carries
  // on from here, and its SDK must still learn the design switched to.
  pending = pending.filter((call) => call.kind === "register");
  if (calls.length === 0) return;
  calls.forEach((call) => scrubSecrets(call.properties));
  try {
    const earlier = readHandoff();
    sessionStorage.setItem(
      HANDOFF_KEY,
      JSON.stringify([...earlier, ...calls].slice(-MAX_PENDING)),
    );
  } catch {
    // Storage full or blocked: these events go uncounted.
  }
}

/** Takes what an earlier page left, emptying the slot so it is sent once. */
function takeHandoff(): PendingCapture[] {
  const calls = readHandoff();
  try {
    sessionStorage.removeItem(HANDOFF_KEY);
  } catch {
    // Nothing to take.
  }
  return calls;
}

function readHandoff(): PendingCapture[] {
  try {
    const raw = sessionStorage.getItem(HANDOFF_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((call: unknown): PendingCapture[] => {
      if (typeof call !== "object" || call === null) return [];
      const { event, properties, timestamp, ownView } = call as Record<
        string,
        unknown
      >;
      const at = new Date(typeof timestamp === "string" ? timestamp : NaN);
      if (typeof event !== "string" || Number.isNaN(at.getTime())) return [];
      if (typeof properties !== "object" || properties === null) return [];
      return [
        {
          kind: "capture",
          event,
          properties: properties as Properties,
          timestamp: at,
          ...(typeof ownView === "string" ? { ownView } : {}),
        },
      ];
    });
  } catch {
    return [];
  }
}

/**
 * Hands this page's held events on if it goes away before the SDK starts.
 * A page restored from the back/forward cache takes back whatever the page
 * it went to has not sent: held again if its own SDK is still loading, sent
 * at once if it has started.
 */
function watchForHandoff(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("pagehide", handOff);
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    if (client) {
      const sdk = client;
      takeHandoff().forEach((call) => send(sdk, call));
    } else if (starting) {
      pending = [...takeHandoff(), ...pending].slice(-MAX_PENDING);
    }
  });
}

/**
 * Says a held call to the SDK. Sent by beacon when the page is going away:
 * PostHog sends a capture with its own timestamp on its own, not in its
 * batch, and a closing page may not finish an ordinary request.
 */
function send(sdk: PostHog, call: PendingCall, leaving = false): void {
  if (call.kind === "register") sdk.register(call.properties);
  else
    sdk.capture(call.event, call.properties, {
      timestamp: call.timestamp,
      ...(leaving ? { transport: "sendBeacon" as const } : {}),
    });
}

/**
 * Sends straight away once the SDK has started, holds the call while it is
 * loading, and drops it when analytics is off.
 */
function enqueue(call: PendingCall): void {
  if (client) {
    if (call.kind === "register") client.register(call.properties);
    else client.capture(call.event, call.properties);
    return;
  }
  if (!starting || pending.length >= MAX_PENDING) return;
  pending.push(
    call.kind === "capture"
      ? { ...call, properties: { ...pageContext(), ...call.properties } }
      : call,
  );
}

/**
 * Waits for the page to finish loading, then for a moment the browser has
 * to spare (four seconds at most).
 */
function afterLoadWhenIdle(start: () => void): void {
  const idle = () => whenIdle(start, { timeout: 4000, fallbackDelay: 1000 });
  if (document.readyState === "complete") idle();
  else window.addEventListener("load", idle, { once: true });
}

/**
 * Starts analytics. Events tracked from now on are kept, but the SDK itself
 * is only fetched and started when `defer` says so: by default after the
 * page has loaded, in idle time. Resolves once it has started (or failed to,
 * in which case analytics stays off for the visit).
 */
export function initAnalytics(
  projectToken: string,
  host: string,
  { defer = afterLoadWhenIdle }: { defer?: (start: () => void) => void } = {},
): Promise<void> {
  if (starting || client) return Promise.resolve();
  starting = true;
  designAtStart = designProperties(readDesignChoice());
  pageId = Math.random().toString(36).slice(2);
  // What earlier pages of the visit could not send goes first, then this
  // page's view, then what happens on it.
  const landing = { ...heldView() };
  landing.properties = { ...designAtStart, ...landing.properties };
  lastViewPath = landing.properties.$pathname;
  pending = [...takeHandoff(), landing];
  watchForHandoff();
  return new Promise<void>((resolve) => defer(resolve))
    .then(() => import("@/lib/posthogSdk"))
    .then((sdk) => {
      const { posthog } = sdk;
      startPostHog(sdk, projectToken, host);
      sdkStarted = true;
      // Registered before the SDK sends its first pageview, as the design the
      // visitor landed in. Registrations made while it loaded follow, in
      // order, with the events between them.
      posthog.register(designAtStart);
      // The SDK counts the page it starts on, once the page is visible. If the
      // visitor is still on the last route a view was held for, that view is
      // left to it, and what happened since waits for it to go out, to follow
      // it as on the page. Otherwise everything goes out now, in order.
      const own = pending.findLastIndex(
        (call) => call.kind === "capture" && call.ownView === pageId,
      );
      const stayed =
        own !== -1 &&
        (pending[own] as PendingCapture).properties.$pathname ===
          pageContext().$pathname;
      if (stayed) viewLeftToSdkAt = (pending[own] as PendingCapture).timestamp;
      const before = stayed ? pending.slice(0, own) : pending;
      pending = stayed ? pending.slice(own + 1) : [];
      before.forEach((call) => send(posthog, call));
      if (!stayed) {
        client = posthog;
        return;
      }
      return new Promise<void>((resolve) => {
        finishWaiting = (leaving = false) => {
          finishWaiting = null;
          onSdkPageview = null;
          client = posthog;
          const held = pending;
          pending = [];
          held.forEach((call) => send(posthog, call, leaving));
          resolve();
        };
        // After the capture that reported it has finished, so these follow it.
        onSdkPageview = () => queueMicrotask(() => finishWaiting?.());
        // Should it never come (a visitor PostHog takes for a bot gets none),
        // a second after the page is visible is long enough to wait.
        whenVisible(() => setTimeout(() => finishWaiting?.(), 1000));
      });
    })
    .catch(() => {
      // Blocked or offline: the visit goes uncounted, as without the SDK.
      pending = [];
    })
    .finally(() => {
      starting = false;
    });
}

/** Runs `task` once the page is visible, which is when PostHog counts it. */
function whenVisible(task: () => void): void {
  if (
    typeof document === "undefined" ||
    document.visibilityState === "visible"
  ) {
    task();
    return;
  }
  const check = () => {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", check);
    task();
  };
  document.addEventListener("visibilitychange", check);
}

/** Told when PostHog sends a pageview of its own (not a held one). */
let onSdkPageview: (() => void) | null = null;

/**
 * Puts back the title a held view was seen under. Dates the SDK's own first
 * view to when the visitor arrived, and lets the events held after it go.
 */
function settleView(event: CaptureResult): void {
  const { properties } = event;
  if (properties && QUEUED_TITLE in properties) {
    properties.title = properties[QUEUED_TITLE];
    delete properties[QUEUED_TITLE];
  } else if (event.event === "$pageview") {
    if (viewLeftToSdkAt) event.timestamp = viewLeftToSdkAt;
    viewLeftToSdkAt = null;
    onSdkPageview?.();
  }
}

function startPostHog(
  {
    posthog,
    AnalyticsExtensions,
    ErrorTrackingExtensions,
    SessionReplayExtensions,
  }: typeof import("@/lib/posthogSdk"),
  projectToken: string,
  host: string,
): void {
  posthog.init(projectToken, {
    // Every interaction worth counting already has a typed event, so
    // autocapture would only double them: each "Randomize Agent" click would
    // send both an `$autocapture` and an `agent_randomized`. It also takes
    // `$rageclick` with it, which would fire on the Randomize button, where
    // clicking fast is the point. Session replay records clicks on its own
    // and is unaffected.
    autocapture: false,
    // Web Vitals send nearly two `$web_vitals` events per pageview. Only
    // `web_vitals` is overridden: replay's network timing still follows the
    // project setting.
    capture_performance: { web_vitals: false },
    __extensionClasses: {
      // Session replay, plus the analytics family (heatmaps and the rest).
      // Without these the slim build captures pageviews and manual `capture`
      // calls only.
      ...SessionReplayExtensions,
      ...AnalyticsExtensions,
      // The pair `capture_exceptions` below needs to have any effect.
      ...ErrorTrackingExtensions,
    },
    // `host` may be a first-party proxy, which ad blockers do not recognize;
    // `ui_host` still has to name the real PostHog app so the toolbar and its
    // links resolve.
    api_host: host,
    ui_host: "https://us.posthog.com",
    defaults: "2026-08-30",
    capture_exceptions: true,
    debug: process.env.NODE_ENV === "development",
    // Dev events are flagged as internal traffic, but recordings would still
    // count against the replay quota — so don't record localhost sessions.
    disable_session_recording: process.env.NODE_ENV === "development",
    before_send: (event) => {
      if (!event) return null;
      if (isStacklessThirdPartyException(event)) return null;
      settleView(event);
      scrubSecrets(event.properties);
      scrubSecrets(event.properties?.$set);
      scrubSecrets(event.properties?.$set_once);
      scrubSecrets(event.$set);
      scrubSecrets(event.$set_once);
      return event;
    },
  });
}

/** The super properties that say which design an event happened under. */
function designProperties(choice: DesignChoice): Properties {
  const { design, origin } = designForChoice(choice);
  return { design, design_origin: origin };
}

/** The design a page is shown in, and where that came from, for analytics. */
export function designForChoice(choice: DesignChoice): {
  design: Design;
  origin: DesignOrigin;
} {
  return {
    design: choice.design,
    origin: choice.chosen ? "chosen" : "default",
  };
}

/**
 * Stamps `design` and `design_origin` on every event from here on. Adoption
 * of the new design is read off these: the share of visitors, pageviews or
 * rolls with `design = refresh`, and how many of them chose it.
 */
export function registerDesign(design: Design, origin: DesignOrigin): void {
  // Events held back for later belong to the design they happened under, so
  // they go out before it changes.
  designChangeListeners.forEach((flush) => flush());
  enqueue({
    kind: "register",
    properties: { design, design_origin: origin },
  });
}

const designChangeListeners = new Set<() => void>();

/**
 * Runs `flush` just before the registered design changes. For code that holds
 * an event back (a debounced edit, say): sent after a switch, it would count
 * under the design the visitor moved to. Returns the unsubscribe.
 */
export function beforeDesignChange(flush: () => void): () => void {
  designChangeListeners.add(flush);
  return () => {
    designChangeListeners.delete(flush);
  };
}

export function track<E extends keyof EventMap>(
  event: E,
  properties: EventMap[E],
): void {
  if (!client && !starting) return;
  const sample = sampleFor(event);
  if (sample === null) return;
  enqueue({
    kind: "capture",
    event,
    properties: sample ? { ...properties, ...sample } : properties,
    timestamp: new Date(),
  });
}
