import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vite-plus/test";

// A stand-in SDK, so what reaches PostHog, and when, can be checked.
type Config = { before_send?: (event: unknown) => unknown };
const sdk = vi.hoisted(() => {
  const state = {
    config: null as Config | null,
    /** Hold the SDK's own first view back, as PostHog does in a hidden tab. */
    holdView: false,
    /** What reached PostHog, in order, the SDK's own views included. */
    log: [] as string[],
    /** The SDK's own first view, as it was sent. */
    ownView: null as { timestamp: Date } | null,
  };
  const sendOwnView = (config: Config | null = state.config) => {
    // A view due from an SDK started by an earlier test is not this one's.
    if (!config || config !== state.config) return;
    state.log.push("SDK $pageview");
    const view = { event: "$pageview", properties: {}, timestamp: new Date() };
    config.before_send?.(view);
    state.ownView = view;
  };
  return {
    state,
    sendOwnView,
    init: vi.fn((_token: string, config: Config) => {
      state.config = config;
      if (!state.holdView) setTimeout(() => sendOwnView(config), 1);
    }),
    register: vi.fn((properties: Record<string, unknown>) => {
      state.log.push(`register ${String(properties.design)}`);
    }),
    // Through before_send, as PostHog sends it.
    capture: vi.fn(
      (
        event: string,
        properties: Record<string, unknown>,
        _options?: { timestamp?: Date; transport?: string },
      ) => {
        state.log.push(`${event} ${String(properties.$pathname)}`);
        state.config?.before_send?.({ event, properties });
      },
    ),
  };
});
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
  sdk.state.config = null;
  sdk.state.holdView = false;
  sdk.state.log = [];
  sdk.state.ownView = null;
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
    expect(event[2]?.timestamp?.getTime()).toBeLessThanOrEqual(happenedAt);
    expect(session.size).toBe(0);
  });

  test("keeps share payloads out of storage", async () => {
    const first = await openPage("/?d=secret-names");
    startHeld(first);
    fire("pagehide");
    expect([...session.values()].join()).not.toContain("secret-names");
  });

  test("keeps share payloads with an encoded param name out of storage", async () => {
    const first = await openPage("/share/squad?%64=secret-names");
    startHeld(first);
    fire("pagehide");
    expect([...session.values()].join()).not.toContain("secret-names");
  });

  test("keeps a design switch when restored from the back/forward cache", async () => {
    const page = await openPage("/squad");
    const { go, started } = startHeld(page);
    page.registerDesign("classic", "chosen");
    fire("pagehide");
    fire("pageshow", { persisted: true });
    go();
    await started;
    expect(sdk.register.mock.lastCall?.[0]).toMatchObject({
      design: "classic",
      design_origin: "chosen",
    });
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

describe("route changes before the SDK starts", () => {
  test("each route is counted once, the last one by the SDK", async () => {
    const page = await openPage("/");
    const { go, started } = startHeld(page);
    page.notePageview(); // The first render: still the landing page.
    goTo("/squad");
    page.notePageview();
    page.track("squad_size_changed", { squad_size: 2 });
    goTo("/about");
    page.notePageview();
    go();
    await started;
    expect(sdk.state.log).toEqual([
      "register refresh",
      "$pageview /",
      "$pageview /squad",
      "squad_size_changed /squad",
      "SDK $pageview",
    ]);
  });

  test("coming back to the landing page counts it again", async () => {
    const page = await openPage("/");
    const { go, started } = startHeld(page);
    goTo("/squad");
    page.notePageview();
    goTo("/");
    page.notePageview();
    page.track("squad_size_changed", { squad_size: 2 });
    go();
    await started;
    expect(sdk.state.log).toEqual([
      "register refresh",
      "$pageview /",
      "$pageview /squad",
      "SDK $pageview",
      "squad_size_changed /",
    ]);
  });
});

describe("the SDK's own first view", () => {
  test("comes before what happened on the page", async () => {
    const page = await openPage("/");
    const { go, started } = startHeld(page);
    page.track("squad_size_changed", { squad_size: 2 });
    go();
    await started;
    expect(sdk.state.log).toEqual([
      "register refresh",
      "SDK $pageview",
      "squad_size_changed /",
    ]);
  });

  test("held back in a hidden tab, the page's events go to the SDK as it closes", async () => {
    sdk.state.holdView = true;
    const page = await openPage("/");
    const { go } = startHeld(page);
    page.track("squad_size_changed", { squad_size: 2 });
    go();
    await vi.waitFor(() => expect(sdk.init).toHaveBeenCalled());
    await Promise.resolve();
    expect(sdk.state.log).toEqual(["register refresh"]);
    fire("pagehide");
    expect(captured()).toEqual([{ event: "squad_size_changed", path: "/" }]);
    // By beacon: a closing page may not finish an ordinary request.
    expect(sdk.capture.mock.calls[0][2]).toMatchObject({
      transport: "sendBeacon",
    });
    expect(session.size).toBe(0);
  });

  test("is dated to when the visitor arrived, before what they did", async () => {
    const page = await openPage("/");
    const arrived = Date.now();
    const { go, started } = startHeld(page);
    await new Promise((resolve) => setTimeout(resolve, 20));
    page.track("squad_size_changed", { squad_size: 2 });
    await new Promise((resolve) => setTimeout(resolve, 20));
    go();
    await started;
    const viewAt = sdk.state.ownView?.timestamp.getTime() ?? NaN;
    const eventAt = sdk.capture.mock.calls[0][2]?.timestamp?.getTime() ?? NaN;
    expect(viewAt).toBeGreaterThanOrEqual(arrived);
    expect(viewAt).toBeLessThan(eventAt);
    // Sent by the SDK's own transport, not by beacon.
    expect(sdk.capture.mock.calls[0][2]).not.toHaveProperty("transport");
  });

  test("is counted under the design the visitor landed in", async () => {
    const page = await openPage("/");
    const { go, started } = startHeld(page);
    page.registerDesign("classic", "chosen");
    go();
    await started;
    expect(sdk.state.log).toEqual([
      "register refresh",
      "SDK $pageview",
      "register classic",
    ]);
  });
});

test("a held view keeps the title it was seen under", async () => {
  const page = await openPage("/");
  vi.stubGlobal("document", {
    title: "Agent Picker",
    visibilityState: "visible",
  });
  const { go, started } = startHeld(page);
  vi.stubGlobal("document", { title: "About", visibilityState: "visible" });
  goTo("/about");
  go();
  await started;
  const [view] = sdk.capture.mock.calls;
  expect(view[0]).toBe("$pageview");
  expect(view[1]).toMatchObject({ $pathname: "/", title: "Agent Picker" });
  expect(view[1]).not.toHaveProperty("__queued_title");
});
