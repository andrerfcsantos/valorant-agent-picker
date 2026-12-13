import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vite-plus/test";

import { whenIdle } from "./idle";

/** Images created, by URL, standing in for the browser's `Image`. */
let images: { src: string; decoding: string }[] = [];
/** Idle callbacks waiting to run. */
let idle: (() => void)[] = [];

beforeEach(() => {
  images = [];
  idle = [];
  vi.resetModules();
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      decoding = "";
      constructor() {
        images.push(this);
      }
      decode() {
        return Promise.resolve();
      }
    },
  );
  vi.stubGlobal("window", {
    requestIdleCallback: (callback: () => void) => idle.push(callback),
    cancelIdleCallback: (handle: number) => {
      idle[handle - 1] = () => {};
    },
    setTimeout,
    clearTimeout,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function portraits() {
  return import("./portraits");
}

describe("portraitSrc", () => {
  test("points at the agent's own file", async () => {
    const { portraitSrc } = await portraits();
    expect(portraitSrc("kayo")).toBe("/imgs/agents/portraits/kayo.webp");
  });
});

describe("warmPortrait", () => {
  test("waits for idle time, then fetches the portrait once", async () => {
    const { warmPortrait } = await portraits();
    warmPortrait("jett");
    warmPortrait("jett");
    expect(images).toHaveLength(0);
    idle.forEach((run) => run());
    expect(images.map((image) => image.src)).toEqual([
      "/imgs/agents/portraits/jett.webp",
    ]);
    warmPortrait("jett");
    expect(idle).toHaveLength(2);
  });

  test("can be cancelled before it starts", async () => {
    const { warmPortrait } = await portraits();
    const cancel = warmPortrait("sage");
    cancel();
    idle.forEach((run) => run());
    expect(images).toHaveLength(0);
  });

  test("starts at once when asked to", async () => {
    const { warmPortrait } = await portraits();
    warmPortrait("omen", { now: true });
    expect(images.map((image) => image.src)).toEqual([
      "/imgs/agents/portraits/omen.webp",
    ]);
  });
});

describe("whenIdle", () => {
  test("falls back to a timer where there is no idle callback", () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
    });
    const task = vi.fn();
    whenIdle(task, { fallbackDelay: 50 });
    vi.advanceTimersByTime(49);
    expect(task).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(task).toHaveBeenCalledTimes(1);

    const cancelled = vi.fn();
    whenIdle(cancelled, { fallbackDelay: 50 })();
    vi.advanceTimersByTime(100);
    expect(cancelled).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
