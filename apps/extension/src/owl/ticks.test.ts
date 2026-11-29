import { sections } from "@owlnow/deadlines";
import { describe, expect, it } from "vitest";
import { sampleDeadlines } from "./sample-deadlines";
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

// A Wednesday afternoon, so the samples land in Overdue, Today, This week and Next week.
const NOW = new Date(2026, 10, 25, 15, 0);
const ids = (list: { id: string }[]) => list.map((d) => d.id);

describe("ticks", () => {
  it("are saved in chrome.storage.local and read back, as after a restart", async () => {
    const storage = memoryStorage();
    await saveTicks(storage, new Set(["sample-today", "sample-week"]));
    expect(storage.data[TICKS_KEY]).toEqual(["sample-today", "sample-week"]);
    expect(await loadTicks(storage)).toEqual(
      new Set(["sample-today", "sample-week"]),
    );
  });

  it("start empty, and ignore anything that isn't a list of ids", async () => {
    expect(await loadTicks(memoryStorage())).toEqual(new Set());
    const storage = memoryStorage();
    storage.data[TICKS_KEY] = { not: "a list" };
    expect(await loadTicks(storage)).toEqual(new Set());
  });
});

describe("sample deadlines in the panel", () => {
  it("fill every group, with the submitted one already in Done", () => {
    const s = sections(sampleDeadlines(NOW), new Set(), NOW);
    expect(s.work.map(([name]) => name)).toEqual([
      "Overdue",
      "Today",
      "This week",
      "Next week",
    ]);
    expect(ids(s.finished)).toEqual(["sample-submitted"]);
    expect(ids(s.events)).toEqual(["sample-event"]);
    expect(ids(s.other)).toEqual(["sample-other"]);
  });

  it("move ticked work and tests to Done", () => {
    const ticks = new Set(["sample-overdue", "sample-test"]);
    const s = sections(sampleDeadlines(NOW), ticks, NOW);
    const listed = s.work.flatMap(([, list]) => ids(list));
    expect(listed).not.toContain("sample-overdue");
    expect(listed).not.toContain("sample-test");
    expect(ids(s.finished)).toEqual(
      expect.arrayContaining([
        "sample-overdue",
        "sample-test",
        "sample-submitted",
      ]),
    );
    expect(s.overdue).toBe(0);
  });

  it("keep the same ids every day, so ticks last across restarts", () => {
    expect(ids(sampleDeadlines(NOW))).toEqual(
      ids(sampleDeadlines(new Date(2027, 0, 4))),
    );
  });
});

describe("setTick", () => {
  it("changes only the one deadline, keeping ticks this page hadn't loaded or another window saved", async () => {
    const storage = memoryStorage();
    await saveTicks(storage, new Set(["sample-today", "sample-week"]));
    expect(await setTick(storage, "sample-overdue", true)).toEqual(
      new Set(["sample-today", "sample-week", "sample-overdue"]),
    );
    expect(await setTick(storage, "sample-today", false)).toEqual(
      new Set(["sample-week", "sample-overdue"]),
    );
    expect(await loadTicks(storage)).toEqual(
      new Set(["sample-week", "sample-overdue"]),
    );
  });
});

describe("idsIn", () => {
  it("keeps only string ids, and ignores anything that isn't a list", () => {
    expect(idsIn(["a", 42, null, "b"])).toEqual(["a", "b"]);
    for (const bad of ["sample-today", 42, { id: "x" }, null, undefined]) {
      expect(idsIn(bad)).toEqual([]);
    }
  });
});

describe("tickSaver", () => {
  it("keeps both of two quick ticks", async () => {
    const storage = memoryStorage();
    const saver = tickSaver(storage);
    const first = saver.save("sample-today", true);
    const second = saver.save("sample-week", true);
    expect(saver.busy()).toBe(true);
    expect(await first).toEqual(new Set(["sample-today"]));
    expect(await second).toEqual(new Set(["sample-today", "sample-week"]));
    expect(saver.busy()).toBe(false);
    expect(await loadTicks(storage)).toEqual(
      new Set(["sample-today", "sample-week"]),
    );
  });

  it("is no longer busy by the time the caller hears back from the last save", async () => {
    const saver = tickSaver(memoryStorage());
    const busyWhenDone = await saver
      .save("sample-today", true)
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
    await expect(saver.save("sample-today", true)).rejects.toThrow("quota");
    expect(await saver.save("sample-week", true)).toEqual(
      new Set(["sample-week"]),
    );
    expect(saver.busy()).toBe(false);
  });
});

describe("sample deadlines on every day of the week", () => {
  // Monday 2026-11-23 to Sunday 2026-11-29, mid-afternoon.
  const week = Array.from(
    { length: 7 },
    (_, i) => new Date(2026, 10, 23 + i, 15, 0),
  );

  it("always have something overdue, today and next week, and this week except on Sunday", () => {
    for (const day of week) {
      const groups = sections(sampleDeadlines(day), new Set(), day).work.map(
        ([name]) => name,
      );
      const sunday = day.getDay() === 0;
      expect(groups, day.toDateString()).toEqual(
        sunday
          ? ["Overdue", "Today", "Next week"]
          : ["Overdue", "Today", "This week", "Next week"],
      );
    }
  });
});
