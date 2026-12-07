import { describe, expect, it } from "vitest";
import { evaluate, type Standing } from "./checks";

// Sample student: one past course, one this year, one planned. Courses not in the catalog weigh 0.5.
const have = new Map<string, Standing>([
  ["COMPSCI 1026", "done"],
  ["COMPSCI 1027", "current"],
  ["MATH 1600", "planned"],
]);

describe("one course", () => {
  it("is done once it's taken", () => {
    expect(evaluate({ course: "COMPSCI 1026" }, have)).toEqual({ outcome: "done", reason: "COMPSCI 1026 done" });
  });
  it("is on track while it's being taken this year", () => {
    expect(evaluate({ course: "COMPSCI 1027" }, have)).toEqual({ outcome: "on-track", reason: "Finishing COMPSCI 1027 this year" });
  });
  it("is on track when planned, but says to take it first", () => {
    expect(evaluate({ course: "MATH 1600" }, have)).toEqual({ outcome: "on-track", reason: "Take MATH 1600 first", order: true });
  });
  it("is missing when it isn't taken or planned", () => {
    expect(evaluate({ course: "CALCULUS 1000" }, have)).toEqual({ outcome: "missing", reason: "Missing CALCULUS 1000" });
  });
  it("always says Check when it needs a mark, since OWLnow can't see marks", () => {
    expect(evaluate({ course: "COMPSCI 1026", minMark: 65 }, have)).toEqual({ outcome: "check", reason: "Needs 65% in COMPSCI 1026" });
    expect(evaluate({ course: "COMPSCI 1027", minMark: 65 }, have).outcome).toBe("check");
    expect(evaluate({ course: "MATH 1600", minMark: 60 }, have)).toEqual({ outcome: "check", reason: "Needs 60% in MATH 1600", order: true });
  });
  it("is still missing when it needs a mark but isn't taken at all", () => {
    expect(evaluate({ course: "CALCULUS 1000", minMark: 60 }, have).outcome).toBe("missing");
  });
});

describe("credits from a list", () => {
  it("is done when finished courses cover the credits", () => {
    expect(evaluate({ credits: 0.5, from: ["COMPSCI 1026", "CALCULUS 1000"] }, have).outcome).toBe("done");
  });
  it("is on track when this year's courses finish the credits", () => {
    expect(evaluate({ credits: 1, from: ["COMPSCI 1026", "COMPSCI 1027"] }, have)).toEqual({ outcome: "on-track", reason: "Finishing it this year" });
  });
  it("is on track with planned courses, but says which to take first", () => {
    expect(evaluate({ credits: 1, from: ["COMPSCI 1026", "MATH 1600"] }, have)).toEqual({ outcome: "on-track", reason: "Take MATH 1600 first", order: true });
  });
  it("is missing when the list can't cover the credits", () => {
    expect(evaluate({ credits: 1, from: ["COMPSCI 1026", "CALCULUS 1000"] }, have)).toEqual({ outcome: "missing", reason: "Needs 1.0 from COMPSCI 1026, CALCULUS 1000" });
  });
  it("says Check when the credits need a mark", () => {
    expect(evaluate({ credits: 0.5, from: ["COMPSCI 1026"], minMark: 70 }, have)).toEqual({ outcome: "check", reason: "Needs 70% in each" });
    expect(evaluate({ credits: 0.5, from: ["MATH 1600"], minMark: 70 }, have).order).toBe(true);
  });
});

describe("a rule only a person can check", () => {
  it("says Check with the calendar's wording", () => {
    expect(evaluate({ check: "Registration in the Computer Science program" }, have)).toEqual({
      outcome: "check",
      reason: "Registration in the Computer Science program",
    });
  });
});

describe("combined rules", () => {
  it("all: takes the worst result", () => {
    expect(evaluate({ all: [{ course: "COMPSCI 1026" }, { course: "COMPSCI 1027" }] }, have).outcome).toBe("on-track");
    expect(evaluate({ all: [{ course: "COMPSCI 1026" }, { check: "Permission of the department" }] }, have).outcome).toBe("check");
  });
  it("all: names every missing course, not just the first", () => {
    expect(evaluate({ all: [{ course: "COMPSCI 1026" }, { course: "CALCULUS 1000" }, { course: "PHYSICS 1202" }] }, have)).toEqual({
      outcome: "missing",
      reason: "Missing CALCULUS 1000; Missing PHYSICS 1202",
    });
  });
  it("all: says to take planned courses first when that's what's left", () => {
    expect(evaluate({ all: [{ course: "COMPSCI 1027" }, { course: "MATH 1600" }] }, have)).toMatchObject({ outcome: "on-track", order: true });
  });
  it("all: missing beats check, check beats on track, on track beats done", () => {
    const r = evaluate({ all: [{ course: "COMPSCI 1026" }, { course: "MATH 1600" }, { check: "Permission" }, { course: "CALCULUS 1000" }] }, have);
    expect(r).toEqual({ outcome: "missing", reason: "Missing CALCULUS 1000" });
  });
  it("any: takes the best result", () => {
    expect(evaluate({ any: [{ course: "CALCULUS 1000" }, { course: "COMPSCI 1026" }] }, have)).toEqual({ outcome: "done", reason: "COMPSCI 1026 done" });
    expect(evaluate({ any: [{ course: "CALCULUS 1000" }, { course: "PHYSICS 1202" }] }, have).outcome).toBe("missing");
  });
  it("any: prefers an option that doesn't need taking first", () => {
    expect(evaluate({ any: [{ course: "MATH 1600" }, { course: "COMPSCI 1027" }] }, have)).toEqual({ outcome: "on-track", reason: "Finishing COMPSCI 1027 this year" });
  });
  it("works through nested rules", () => {
    // "Computer Science 1027A/B or 1037A/B, with at least 65%, and Mathematics 1600A/B"
    const rule = { all: [{ any: [{ course: "COMPSCI 1027", minMark: 65 }, { course: "COMPSCI 1037", minMark: 65 }] }, { course: "MATH 1600" }] };
    expect(evaluate(rule, have)).toEqual({ outcome: "check", reason: "Needs 65% in COMPSCI 1027" });
  });
  it("handles empty lists without crashing", () => {
    expect(evaluate({ all: [] }, have).outcome).toBe("done");
    expect(evaluate({ any: [] }, have).outcome).toBe("check");
  });
});
