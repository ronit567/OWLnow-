// The side panel. Courses and deadlines come from the background worker's OWL reads, through
// extension storage (only assignments so far).
// Ticks are kept in chrome.storage.local so the background worker can see them; reminder settings
// and the welcome card are still in this page's localStorage. Ticks from before that move (in
// localStorage) aren't carried over.
import {
  DEFAULT_REMINDERS,
  KIND_LABEL,
  REMINDER_CHOICES,
  courseColor,
  dueBadge,
  formatDay,
  formatDue,
  formatToday,
  sections,
  toIcs,
  weekStrip,
  type Kind,
  type PanelDeadline,
  type ReminderSettings,
} from "@owlnow/deadlines";
import {
  COURSES_KEY,
  DEADLINES_KEY,
  READ_COURSES,
  byYear,
  courseLabel,
  fromStored,
  loadCourses,
  loadDeadlines,
  readStatus,
  type SavedCourses,
  type SavedDeadlines,
  type SavedOwl,
} from "./owl/store";
import { TICKS_KEY, idsIn, loadTicks, tickSaver } from "./owl/ticks";

declare const __PLANNER_URL__: string;

/** Updated on every render, so "due tomorrow" stays right in a panel left open overnight. */
let now = new Date();
/** The deadlines the background worker last read from OWL. */
let deadlines: SavedDeadlines | null = null;
let DEADLINES: PanelDeadline[] = [];
function setDeadlines(saved: SavedDeadlines | null) {
  deadlines = saved;
  DEADLINES = fromStored(saved?.deadlines ?? []);
}

function read<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked: the choice lasts until the panel closes.
  }
}

/** Ticked deadline ids, from chrome.storage.local. */
let done = new Set<string>();
/**
 * The deadline list waits for ticks to load, so ticked work doesn't flash in the list first. If they
 * can't load, ticking stays off: ticking from an empty start would hide what was really ticked.
 */
let ticksState: "loading" | "ready" | "failed" = "loading";
/** Saves ticks one after another, so two quick ticks can't lose the first. */
const saver = tickSaver(chrome.storage.local);
const reminders = read<ReminderSettings>("owlnow-reminders", DEFAULT_REMINDERS);

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** The courses the background worker last read from OWL. */
let owl: SavedCourses | null = null;
let reading = false;
/** Set when the background worker couldn't be asked to read at all. Cleared by the next read. */
let readError: string | null = null;

const isDone = (d: PanelDeadline) => done.has(d.id) || d.submitted === true;

function item(d: PanelDeadline): HTMLLIElement {
  const li = el("li", isDone(d) ? "is-done" : "");
  const box = el("input", "check");
  box.type = "checkbox";
  box.checked = isDone(d);
  box.disabled = d.submitted === true || ticksState !== "ready";
  box.title = d.submitted
    ? "Submitted on OWL"
    : ticksState === "ready"
      ? "Mark as done"
      : "Ticking is off: your ticks couldn't be loaded";
  box.addEventListener("change", () => {
    const ticked = box.checked;
    // Show it straight away, then save just this one change.
    if (ticked) done.add(d.id);
    else done.delete(d.id);
    render();
    saver
      .save(d.id, ticked)
      .then((saved) => {
        // Only the last of several quick ticks has the full picture; earlier ones would undo
        // ticks still being saved.
        if (saver.busy()) return;
        done = saved;
        render();
      })
      .catch((err: unknown) => {
        console.error("OWLnow: couldn't save the tick", err);
        // Put it back, so the panel doesn't show a tick that wasn't saved.
        if (ticked) done.delete(d.id);
        else done.add(d.id);
        render();
      });
  });

  const top = el("div", "item-top");
  const link = el("a", "", d.title);
  link.href = d.url;
  link.target = "_blank";
  link.rel = "noreferrer";
  const badge = isDone(d)
    ? { text: d.submitted ? "Submitted" : "Done", tone: "done" }
    : dueBadge(d, now);
  top.append(link, el("span", `badge ${badge.tone}`, badge.text));

  const meta = el("div", "meta");
  const swatch = el("i", "swatch");
  swatch.style.background = courseColor(d.course);
  meta.append(
    swatch,
    el("span", "code", d.course ?? d.site),
    document.createTextNode(`${formatDue(d, now)} · ${KIND_LABEL[d.kind]}`),
  );

  const body = el("div", "item-body");
  body.append(top, meta);
  if (d.movedFrom && !isDone(d))
    body.append(
      el("span", "moved", `Due date moved · was ${formatDay(d.movedFrom)}`),
    );
  li.append(box, body);
  return li;
}

const list = (target: HTMLElement, items: PanelDeadline[]) =>
  target.replaceChildren(...items.map(item));

function renderOwl() {
  // Both lists come from the same read. Show the assignments' failure when only they failed.
  const latest =
    owl?.last.ok && deadlines && !deadlines.last.ok ? deadlines : owl;
  const status = readStatus(latest, now);
  $("read-status").textContent = reading
    ? "Reading…"
    : readError
      ? "Couldn't read OWL"
      : status.text;
  $("read")
    .querySelector(".live")
    ?.classList.toggle("on", status.live && !reading && !readError);
  $("read").title =
    readError ??
    (latest && !latest.last.ok ? latest.last.detail : "Read OWL now");
  $("signed-out").hidden = !status.signedOut;

  const courses = byYear(owl?.courses ?? []);
  $("courses-title").textContent = `Courses from OWL (${courses.length})`;
  $("courses").replaceChildren(
    ...courses.map((c) => {
      const li = el("li");
      li.append(
        el("span", "code", c.code),
        el("span", "meta", `${c.year} · ${courseLabel(c, now)}`),
      );
      return li;
    }),
  );
}

function render() {
  now = new Date();
  renderOwl();
  // Deadlines wait for ticks, a moment after the panel opens.
  if (ticksState === "loading") return;

  const s = sections(DEADLINES, done, now);
  // Without ticks, the counts and week dots would include work that's really ticked off.
  const counted = ticksState === "ready";
  $("today").textContent = formatToday(now);
  const headline = $("headline");
  headline.replaceChildren(
    document.createTextNode(
      counted ? `${s.dueThisWeek} due this week` : "Ticks couldn't be loaded",
    ),
  );
  if (counted && s.overdue)
    headline.append(el("span", "overdue", `${s.overdue} overdue`));

  $("week").hidden = !counted;
  $("week").replaceChildren(
    ...weekStrip(DEADLINES, done, now).map((day) => {
      const tile = el("div", day.today ? "day today" : "day");
      const dots = el("div", "dots");
      for (const color of day.colors) {
        const dot = el("i");
        dot.style.background = color;
        dots.append(dot);
      }
      tile.append(
        el("span", "", day.label),
        el("strong", "", String(day.day)),
        dots,
      );
      return tile;
    }),
  );

  const main = $("work");
  main.replaceChildren();
  if (ticksState === "failed")
    main.append(
      el(
        "p",
        "empty",
        "Your ticks couldn't be loaded, so ticking is off. Close and reopen the panel to try again.",
      ),
    );
  for (const [name, items] of s.work) {
    const heading = el(
      "h2",
      name === "Overdue" ? "group late" : "group",
      name.toUpperCase(),
    );
    heading.append(el("small", "", String(items.length)));
    const ul = el("ul", "items");
    list(ul, items);
    main.append(heading, ul);
  }
  if (!s.work.length)
    main.append(
      el(
        "p",
        "empty",
        DEADLINES.length
          ? "Nothing due. Enjoy it."
          : "No deadlines yet. They show up here once OWLnow reads OWL.",
      ),
    );

  $("events-title").textContent =
    `Office hours and other events (${s.events.length})`;
  list($("events"), s.events);
  $("other-title").textContent = `Other OWL sites (${s.other.length})`;
  list($("other"), s.other);
  $("done-title").textContent = `Done (${s.finished.length})`;
  list($("done"), s.finished);
}

function renderReminders() {
  const box = $("reminders");
  box.replaceChildren();
  for (const kind of Object.keys(DEFAULT_REMINDERS) as Kind[]) {
    const label = el(
      "label",
      "",
      kind === "event" ? "Events" : `${KIND_LABEL[kind]}s`,
    );
    const select = el("select");
    for (const c of REMINDER_CHOICES) {
      const option = el("option", "", c.label);
      option.value = String(c.hours);
      option.selected = reminders[kind] === c.hours;
      select.append(option);
    }
    select.addEventListener("change", () => {
      reminders[kind] = Number(select.value);
      write("owlnow-reminders", reminders);
    });
    label.append(select);
    box.append(label);
  }
  box.append(
    el(
      "p",
      "",
      "One desktop notification per due date. Nothing is reminded once it's submitted or ticked off.",
    ),
  );
}

function exportIcs() {
  now = new Date();
  const url = URL.createObjectURL(
    new Blob([toIcs(DEADLINES, now)], { type: "text/calendar" }),
  );
  const a = el("a");
  a.href = url;
  a.download = "owlnow-deadlines.ics";
  a.click();
  // Freed a moment later: freeing it straight away can cancel the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$<HTMLAnchorElement>("planner").href = __PLANNER_URL__;
$("welcome").hidden = read("owlnow-welcomed", false);
$("get-started").addEventListener("click", () => {
  write("owlnow-welcomed", true);
  $("welcome").hidden = true;
});
$("settings-button").addEventListener("click", () => {
  const opening = $("settings").hidden;
  $("settings").hidden = !opening;
  $("main").hidden = opening;
  $("settings-button").textContent = opening ? "Done" : "Settings";
});
$("read").addEventListener("click", async () => {
  if (reading) return;
  reading = true;
  readError = null;
  renderOwl();
  try {
    const saved: SavedOwl | null = await chrome.runtime.sendMessage({
      type: READ_COURSES,
    });
    if (saved) {
      owl = saved.courses;
      setDeadlines(saved.deadlines);
    } else readError = "The read failed before it could be saved";
  } catch (err) {
    readError = `Couldn't ask the background to read: ${String(err)}`;
  } finally {
    reading = false;
    render();
  }
});
// The background worker also reads on its own (at startup and every 30 minutes), so follow
// whatever it saves.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  const owlRead = Boolean(changes[COURSES_KEY] || changes[DEADLINES_KEY]);
  if (changes[COURSES_KEY])
    owl = (changes[COURSES_KEY].newValue as SavedCourses | undefined) ?? null;
  if (changes[DEADLINES_KEY])
    setDeadlines(
      (changes[DEADLINES_KEY].newValue as SavedDeadlines | undefined) ?? null,
    );
  if (owlRead) readError = null;
  // Ticks can change from another open panel (another window), so follow those too. While this
  // panel is still saving, skip them: they're from its own earlier saves, and the last save
  // brings in everything anyway.
  const ticked = Boolean(changes[TICKS_KEY]) && !saver.busy();
  if (ticked) done = new Set(idsIn(changes[TICKS_KEY].newValue));
  if (owlRead || ticked) render();
});
Promise.all([
  loadCourses(chrome.storage.local),
  loadDeadlines(chrome.storage.local),
]).then(([courses, saved]) => {
  owl = courses;
  setDeadlines(saved);
  render();
});
loadTicks(chrome.storage.local)
  .then((ticks) => {
    done = ticks;
    ticksState = "ready";
  })
  .catch((err: unknown) => {
    console.error("OWLnow: couldn't load ticks", err);
    ticksState = "failed";
  })
  .finally(render);
// Keeps "Read 5 min ago" and the due dates current while the panel stays open.
setInterval(render, 60_000);
$("ics").addEventListener("click", exportIcs);

render();
renderReminders();
