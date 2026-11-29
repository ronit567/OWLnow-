// Stand-in deadlines until the OWL deadline reader is built. Dates are set from today, so the
// panel always has something overdue, due today, this week (except on Sundays, when the week
// ends today) and next week. Ids stay the same every day, so ticks on them last across restarts.
import type { PanelDeadline } from "@owlnow/deadlines";

const OWL = "https://westernu.brightspace.com/d2l/home";

/** A time `days` from today, at the given hour and minute. */
function at(now: Date, days: number, hour: number, minute = 0): Date {
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + days,
    hour,
    minute,
  );
}

export function sampleDeadlines(now: Date): PanelDeadline[] {
  // Days left until Sunday, so "this week" items stay in this week on a Friday or Saturday too,
  // and the test always lands on the Wednesday of next week.
  const left = (7 - now.getDay()) % 7;
  const soon = Math.min(2, left);
  const later = Math.min(3, left);
  return [
    {
      id: "sample-overdue",
      title: "Lab 4: Linked lists",
      course: "COMPSCI 2210A",
      site: "COMPSCI 2210A",
      kind: "assignment",
      due: at(now, -1, 23, 59),
      url: `${OWL}/201439`,
    },
    {
      id: "sample-today",
      title: "Quiz 6",
      course: "COMPSCI 2214A",
      site: "COMPSCI 2214A",
      kind: "quiz",
      due: at(now, 0, 23, 59),
      url: `${OWL}/202085`,
    },
    {
      id: "sample-week",
      title: "Assignment 3: Shell scripting",
      course: "COMPSCI 2211A",
      site: "COMPSCI 2211A",
      kind: "assignment",
      due: at(now, soon, 23, 59),
      url: `${OWL}/201430`,
      movedFrom: at(now, soon - 1, 23, 59),
    },
    {
      id: "sample-discussion",
      title: "Week 11 discussion post",
      course: "HISTORY 2158A",
      site: "HISTORY 2158A",
      kind: "discussion",
      due: at(now, later, 17),
      url: `${OWL}/202079`,
    },
    // Already handed in on OWL, so it shows as ticked and can't be unticked.
    {
      id: "sample-submitted",
      title: "Assignment 2: Pointers",
      course: "COMPSCI 2208A",
      site: "COMPSCI 2208A",
      kind: "assignment",
      due: at(now, 1, 23, 59),
      submitted: true,
      url: `${OWL}/203814`,
    },
    {
      id: "sample-test",
      title: "Midterm 2",
      course: "COMPSCI 2210A",
      site: "COMPSCI 2210A",
      kind: "test",
      start: at(now, left + 3, 19),
      due: at(now, left + 3, 21),
      url: `${OWL}/201439`,
    },
    {
      id: "sample-event",
      title: "Office hours",
      course: "COMPSCI 2208A",
      site: "COMPSCI 2208A",
      kind: "event",
      start: at(now, 1, 14),
      due: at(now, 1, 16),
      url: `${OWL}/203814`,
    },
    {
      id: "sample-other",
      title: "Academic integrity quiz",
      course: null,
      site: "Academic Integrity Module",
      kind: "quiz",
      due: at(now, 12, 23, 59),
      url: `${OWL}/124464`,
    },
  ];
}
