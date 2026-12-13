import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { debouncedWrite } from "./debouncedWrite";

describe("debouncedWrite", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("writes the last value once the burst has settled", () => {
    const write = vi.fn();
    const writer = debouncedWrite(write, 300);
    writer.schedule(1);
    vi.advanceTimersByTime(200);
    writer.schedule(2);
    vi.advanceTimersByTime(200);
    writer.schedule(3);
    expect(write).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(3);
  });

  it("flush writes the pending value now, and only once", () => {
    const write = vi.fn();
    const writer = debouncedWrite(write, 300);
    writer.schedule("a");
    writer.flush();
    expect(write).toHaveBeenCalledWith("a");
    vi.advanceTimersByTime(1000);
    writer.flush();
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("flush with nothing pending writes nothing", () => {
    const write = vi.fn();
    debouncedWrite(write, 300).flush();
    expect(write).not.toHaveBeenCalled();
  });

  it("cancel drops the pending value", () => {
    const write = vi.fn();
    const writer = debouncedWrite(write, 300);
    writer.schedule(1);
    writer.cancel();
    vi.advanceTimersByTime(1000);
    writer.flush();
    expect(write).not.toHaveBeenCalled();
  });
});
