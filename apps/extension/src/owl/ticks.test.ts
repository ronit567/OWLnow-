import { describe, expect, it } from "vitest";
import type { Storage } from "./store";
import {
  TICKS_KEY,
  idsIn,
  loadTicks,
  saveTicks,
  setTick,
  tickSaver,
} from "./ticks";

/** An in-memory stand-in for chrome.storage.local. Survives as long as the object does, like a restart. */
function memoryStorage(): Storage & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  return {
    data,
    get: async (key) => (key in data ? { [key]: data[key] } : {}),
    set: async (items) => void Object.assign(data, items),
  };
}

describe("ticks", () => {
  it("are saved in chrome.storage.local and read back, as after a restart", async () => {
    const storage = memoryStorage();
    await saveTicks(storage, new Set(["owl:130180:assignment:1", "owl:130180:assignment:2"]));
    expect(storage.data[TICKS_KEY]).toEqual(["owl:130180:assignment:1", "owl:130180:assignment:2"]);
    expect(await loadTicks(storage)).toEqual(
      new Set(["owl:130180:assignment:1", "owl:130180:assignment:2"]),
    );
  });

  it("start empty, and ignore anything that isn't a list of ids", async () => {
    expect(await loadTicks(memoryStorage())).toEqual(new Set());
    const storage = memoryStorage();
    storage.data[TICKS_KEY] = { not: "a list" };
    expect(await loadTicks(storage)).toEqual(new Set());
  });
});

describe("setTick", () => {
  it("changes only the one deadline, keeping ticks this page hadn't loaded or another window saved", async () => {
    const storage = memoryStorage();
    await saveTicks(storage, new Set(["owl:130180:assignment:1", "owl:130180:assignment:2"]));
    expect(await setTick(storage, "owl:201439:assignment:7", true)).toEqual(
      new Set(["owl:130180:assignment:1", "owl:130180:assignment:2", "owl:201439:assignment:7"]),
    );
    expect(await setTick(storage, "owl:130180:assignment:1", false)).toEqual(
      new Set(["owl:130180:assignment:2", "owl:201439:assignment:7"]),
    );
    expect(await loadTicks(storage)).toEqual(
      new Set(["owl:130180:assignment:2", "owl:201439:assignment:7"]),
    );
  });
});

describe("idsIn", () => {
  it("keeps only string ids, and ignores anything that isn't a list", () => {
    expect(idsIn(["a", 42, null, "b"])).toEqual(["a", "b"]);
    for (const bad of ["owl:130180:assignment:1", 42, { id: "x" }, null, undefined]) {
      expect(idsIn(bad)).toEqual([]);
    }
  });
});

describe("tickSaver", () => {
  it("keeps both of two quick ticks", async () => {
    const storage = memoryStorage();
    const saver = tickSaver(storage);
    const first = saver.save("owl:130180:assignment:1", true);
    const second = saver.save("owl:130180:assignment:2", true);
    expect(saver.busy()).toBe(true);
    expect(await first).toEqual(new Set(["owl:130180:assignment:1"]));
    expect(await second).toEqual(new Set(["owl:130180:assignment:1", "owl:130180:assignment:2"]));
    expect(saver.busy()).toBe(false);
    expect(await loadTicks(storage)).toEqual(
      new Set(["owl:130180:assignment:1", "owl:130180:assignment:2"]),
    );
  });

  it("is no longer busy by the time the caller hears back from the last save", async () => {
    const saver = tickSaver(memoryStorage());
    const busyWhenDone = await saver
      .save("owl:130180:assignment:1", true)
      .then(() => saver.busy());
    expect(busyWhenDone).toBe(false);
  });

  it("carries on after a save fails", async () => {
    const storage = memoryStorage();
    let fail = true;
    const flaky: Storage = {
      get: storage.get,
      set: async (items) => {
        if (fail) {
          fail = false;
          throw new Error("quota");
        }
        await storage.set(items);
      },
    };
    const saver = tickSaver(flaky);
    await expect(saver.save("owl:130180:assignment:1", true)).rejects.toThrow("quota");
    expect(await saver.save("owl:130180:assignment:2", true)).toEqual(
      new Set(["owl:130180:assignment:2"]),
    );
    expect(saver.busy()).toBe(false);
  });
});
