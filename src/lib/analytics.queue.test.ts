import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

// A stand-in SDK, so what reaches PostHog, and when, can be checked.
const sdk = vi.hoisted(() => ({
  // Like PostHog, it counts the page a moment after starting.
  init: vi.fn(
    (_token: string, config: { before_send?: (event: unknown) => unknown }) => {
      setTimeout(
        () => config.before_send?.({ event: "$pageview", properties: {} }),
        1,
      );
    },
  ),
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

/** A fresh copy of the module, so each test starts with analytics off. */
async function load(): Promise<Analytics> {
  vi.resetModules();
  return import("./analytics");
}

/** Starts analytics, holding the SDK back until the returned `go` is called. */
function startHeld(analytics: Analytics): {
  go: () => void;
  started: Promise<void>;
} {
  let go = () => {};
  const started = analytics.initAnalytics("token", "https://example.test", {
    defer: (start) => {
      go = start;
    },
  });
  return { go: () => go(), started };
}

beforeEach(() => {
  sdk.init.mockClear();
  sdk.register.mockClear();
  sdk.capture.mockClear();
});

describe("before the SDK has started", () => {
  test("nothing is sent while analytics is off", async () => {
    const analytics = await load();
    analytics.track("squad_size_changed", { squad_size: 3 });
    analytics.registerDesign("classic", "chosen");
    expect(sdk.capture).not.toHaveBeenCalled();
    expect(sdk.register).not.toHaveBeenCalled();
  });

  test("events are held, then sent in order with the time they happened", async () => {
    const analytics = await load();
    const { go, started } = startHeld(analytics);

    analytics.track("squad_size_changed", { squad_size: 3 });
    analytics.registerDesign("classic", "chosen");
    analytics.track("squad_size_changed", { squad_size: 4 });
    const heldAt = Date.now();
    expect(sdk.init).not.toHaveBeenCalled();
    expect(sdk.capture).not.toHaveBeenCalled();

    go();
    await started;

    expect(sdk.init).toHaveBeenCalledTimes(1);
    // The design read at start-up, then what happened while it loaded.
    const order = [
      ...sdk.register.mock.calls.map((call, i) => ({
        what: `register ${JSON.stringify(call[0])}`,
        at: sdk.register.mock.invocationCallOrder[i],
      })),
      ...sdk.capture.mock.calls.map((call, i) => ({
        what: `capture ${JSON.stringify(call[1])}`,
        at: sdk.capture.mock.invocationCallOrder[i],
      })),
    ]
      .sort((a, b) => a.at - b.at)
      .map((entry) => entry.what);
    expect(order).toEqual([
      'register {"design":"refresh","design_origin":"default"}',
      'capture {"squad_size":3}',
      'register {"design":"classic","design_origin":"chosen"}',
      'capture {"squad_size":4}',
    ]);
    for (const call of sdk.capture.mock.calls) {
      const timestamp: Date = call[2].timestamp;
      expect(timestamp.getTime()).toBeLessThanOrEqual(heldAt);
    }
  });

  test("events after start-up go straight out", async () => {
    const analytics = await load();
    const { go, started } = startHeld(analytics);
    go();
    await started;
    analytics.track("squad_size_changed", { squad_size: 2 });
    expect(sdk.capture).toHaveBeenLastCalledWith("squad_size_changed", {
      squad_size: 2,
    });
  });

  test("starting twice fetches and starts the SDK once", async () => {
    const analytics = await load();
    const first = startHeld(analytics);
    const second = startHeld(analytics);
    first.go();
    second.go();
    await Promise.all([first.started, second.started]);
    expect(sdk.init).toHaveBeenCalledTimes(1);
  });

  test("sampling is decided when the event happens, not when it is sent", async () => {
    const analytics = await load();
    const { go, started } = startHeld(analytics);
    const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
    for (let roll = 0; roll < 5; roll++) {
      analytics.track("keyboard_shortcut_used", { key: "r" });
    }
    random.mockRestore();
    go();
    await started;
    // The first is always kept; at 0.99 the rest are all sampled out.
    expect(sdk.capture).toHaveBeenCalledTimes(1);
    expect(sdk.capture.mock.calls[0][1]).toEqual({
      key: "r",
      sample_weight: 1,
      page_occurrence: 1,
    });
  });
});
