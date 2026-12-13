import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vite-plus/test";

// A stand-in SDK, so what reaches PostHog, and when, can be checked.
const sdk = vi.hoisted(() => ({
  init: vi.fn(),
  register: vi.fn(),
  capture: vi.fn(),
}));
vi.mock("posthog-js/dist/module.slim", () => ({ default: sdk }));
vi.mock("posthog-js/dist/extension-bundles", () => ({
  AnalyticsExtensions: {},
  ErrorTrackingExtensions: {},
  SessionReplayExtensions: {},
}));

type Analytics = typeof import("./analytics");
type Listener = (event: { persisted?: boolean }) => void;

/** One browser tab: its storage outlives the pages loaded in it. */
const session = new Map<string, string>();
let listeners: Record<string, Listener[]> = {};
const location = { href: "", host: "picker.test", pathname: "" };

/** Loads a page in the tab: a fresh window and a fresh copy of the module. */
async function openPage(path: string): Promise<Analytics> {
  listeners = {};
  goTo(path);
  vi.stubGlobal("window", {
    location,
    localStorage: { getItem: () => null, setItem: () => {} },
    addEventListener: (type: string, listener: Listener) => {
      (listeners[type] ??= []).push(listener);
    },
  });
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => session.get(key) ?? null,
    setItem: (key: string, value: string) => session.set(key, value),
    removeItem: (key: string) => session.delete(key),
  });
  vi.resetModules();
  return import("./analytics");
}

/** A client-side route change: the URL moves, the page stays. */
function goTo(path: string): void {
  const url = new URL(path, "https://picker.test");
  location.href = url.href;
  location.pathname = url.pathname;
}

function fire(type: string, event: { persisted?: boolean } = {}): void {
  listeners[type]?.forEach((listener) => listener(event));
}

function startHeld(analytics: Analytics) {
  let go = () => {};
  const started = analytics.initAnalytics("token", "https://example.test", {
    defer: (start) => {
      go = start;
    },
  });
  return { go: () => go(), started };
}

const captured = () =>
  sdk.capture.mock.calls.map(([event, properties]) => ({
    event,
    path: properties?.$pathname,
  }));

beforeEach(() => {
  session.clear();
  sdk.init.mockClear();
  sdk.register.mockClear();
  sdk.capture.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe("events held while the SDK loads", () => {
  test("keep the page they happened on across a route change", async () => {
    const analytics = await openPage("/");
    const { go, started } = startHeld(analytics);
    analytics.track("squad_size_changed", { squad_size: 3 });
    goTo("/squad");
    go();
    await started;
    // The landing page's view, which the SDK starting on /squad would miss,
    // then the event on the page it happened on.
    expect(captured()).toEqual([
      { event: "$pageview", path: "/" },
      { event: "squad_size_changed", path: "/" },
    ]);
  });

  test("leave the landing view to the SDK when the visitor stayed", async () => {
    const analytics = await openPage("/squad");
    const { go, started } = startHeld(analytics);
    analytics.track("squad_size_changed", { squad_size: 3 });
    go();
    await started;
    expect(captured()).toEqual([
      { event: "squad_size_changed", path: "/squad" },
    ]);
  });
});

describe("a page left before the SDK started", () => {
  test("hands its events to the next page, sent once", async () => {
    const first = await openPage("/share/agent");
    startHeld(first);
    first.registerDesign("classic", "chosen");
    first.track("squad_size_changed", { squad_size: 3 });
    const happenedAt = Date.now();
    fire("pagehide");

    const second = await openPage("/");
    const { go, started } = startHeld(second);
    go();
    await started;

    expect(captured()).toEqual([
      { event: "$pageview", path: "/share/agent" },
      { event: "squad_size_changed", path: "/share/agent" },
    ]);
    const [view, event] = sdk.capture.mock.calls;
    // Under the design each happened in, at the time it happened.
    expect(view[1]).toMatchObject({ design: "refresh" });
    expect(event[1]).toMatchObject({ design: "classic", squad_size: 3 });
    expect(event[2].timestamp.getTime()).toBeLessThanOrEqual(happenedAt);
    expect(session.size).toBe(0);
  });

  test("keeps share payloads out of storage", async () => {
    const first = await openPage("/?d=secret-names");
    startHeld(first);
    fire("pagehide");
    expect([...session.values()].join()).not.toContain("secret-names");
  });

  test("takes its events back when restored from the back/forward cache", async () => {
    const page = await openPage("/squad");
    const { go, started } = startHeld(page);
    page.track("squad_size_changed", { squad_size: 3 });
    fire("pagehide");
    fire("pageshow", { persisted: true });
    go();
    await started;
    // Its own view is the SDK's to count again, not sent twice.
    expect(captured()).toEqual([
      { event: "squad_size_changed", path: "/squad" },
    ]);
    expect(session.size).toBe(0);
  });

  test("hands nothing on once the SDK has started", async () => {
    const page = await openPage("/");
    const { go, started } = startHeld(page);
    go();
    await started;
    page.track("squad_size_changed", { squad_size: 3 });
    fire("pagehide");
    expect(session.size).toBe(0);
  });
});

describe("over several pages", () => {
  test("events keep the order they happened in", async () => {
    const home = await openPage("/");
    startHeld(home);
    home.track("squad_size_changed", { squad_size: 1 });
    fire("pagehide");

    const squad = await openPage("/squad");
    startHeld(squad);
    squad.track("squad_size_changed", { squad_size: 2 });
    fire("pagehide");

    const about = await openPage("/about");
    const { go, started } = startHeld(about);
    about.track("squad_size_changed", { squad_size: 3 });
    go();
    await started;

    // The view of /about is the SDK's own.
    expect(captured()).toEqual([
      { event: "$pageview", path: "/" },
      { event: "squad_size_changed", path: "/" },
      { event: "$pageview", path: "/squad" },
      { event: "squad_size_changed", path: "/squad" },
      { event: "squad_size_changed", path: "/about" },
    ]);
  });

  test("a page that moves on before starting keeps what it was handed first", async () => {
    const home = await openPage("/");
    startHeld(home);
    home.track("squad_size_changed", { squad_size: 1 });
    fire("pagehide");

    const squad = await openPage("/squad");
    const { go, started } = startHeld(squad);
    goTo("/about");
    squad.track("squad_size_changed", { squad_size: 2 });
    go();
    await started;

    expect(captured()).toEqual([
      { event: "$pageview", path: "/" },
      { event: "squad_size_changed", path: "/" },
      { event: "$pageview", path: "/squad" },
      { event: "squad_size_changed", path: "/about" },
    ]);
  });

  test("the landing view keeps the design it was seen in", async () => {
    const page = await openPage("/");
    const { go, started } = startHeld(page);
    page.registerDesign("classic", "chosen");
    goTo("/squad");
    go();
    await started;
    const [view] = sdk.capture.mock.calls;
    expect(view[0]).toBe("$pageview");
    expect(view[1]).toMatchObject({ $pathname: "/", design: "refresh" });
  });

  test("a restored page whose SDK has started sends what was left at once", async () => {
    const page = await openPage("/");
    const { go, started } = startHeld(page);
    go();
    await started;
    // The page it went to left before its own SDK started.
    session.set(
      "analyticsHandoff",
      JSON.stringify([
        {
          event: "squad_size_changed",
          properties: { $pathname: "/squad", squad_size: 2 },
          timestamp: new Date().toISOString(),
        },
      ]),
    );
    fire("pageshow", { persisted: true });
    expect(captured()).toEqual([
      { event: "squad_size_changed", path: "/squad" },
    ]);
    expect(session.size).toBe(0);
  });
});
