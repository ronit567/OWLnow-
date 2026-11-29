import { describe, expect, it } from "vitest";
import { sections, type Kind, type PanelDeadline } from "./panel";

const NOW = new Date(2026, 10, 25, 15, 0);
const deadline = (id: string, kind: Kind, extra: Partial<PanelDeadline> = {}): PanelDeadline => ({
  id,
  title: id,
  course: "COMPSCI 2210A",
  site: "COMPSCI 2210A",
  kind,
  due: new Date(2026, 10, 27, 23, 59),
  url: "https://westernu.brightspace.com/",
  ...extra,
});
const ids = (list: PanelDeadline[]) => list.map((d) => d.id);

describe("sections: Done", () => {
  const items = [
    deadline("lab", "assignment"),
    deadline("midterm", "test"),
    deadline("office-hours", "event", { start: new Date(2026, 10, 26, 14) }),
    deadline("handed-in", "assignment", { submitted: true }),
  ];

  it("holds ticked work and ticked tests, and work submitted on OWL", () => {
    const s = sections(items, new Set(["lab", "midterm"]), NOW);
    expect(ids(s.finished)).toEqual(["lab", "midterm", "handed-in"]);
    expect(s.work.flatMap(([, list]) => ids(list))).toEqual([]);
  });

  it("leaves a ticked event with the other events instead of moving it", () => {
    const s = sections(items, new Set(["office-hours"]), NOW);
    expect(ids(s.finished)).toEqual(["handed-in"]);
    expect(ids(s.events)).toEqual(["office-hours"]);
  });
});
