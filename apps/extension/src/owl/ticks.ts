// Which deadlines the student has ticked off. Kept in chrome.storage.local, not the panel's
// localStorage, so the background worker can see them too (no reminders for ticked work).
import type { Storage } from "./store";

export const TICKS_KEY = "owlTicks";

/** The deadline ids in a saved value, ignoring anything that isn't a list of strings. */
export const idsIn = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((id): id is string => typeof id === "string")
    : [];

/** The ids of ticked deadlines. */
export async function loadTicks(storage: Storage): Promise<Set<string>> {
  const saved = await storage.get(TICKS_KEY);
  return new Set(idsIn(saved[TICKS_KEY]));
}

export async function saveTicks(
  storage: Storage,
  ticks: Set<string>,
): Promise<void> {
  await storage.set({ [TICKS_KEY]: [...ticks] });
}

/**
 * Ticks or unticks one deadline and returns every tick. It reads what's saved first and changes
 * only this one id, so it never wipes ticks that another window just saved. Calls from one page
 * must run one after another (see the panel), or two quick ticks could both read the same list.
 */
export async function setTick(
  storage: Storage,
  id: string,
  ticked: boolean,
): Promise<Set<string>> {
  const ticks = await loadTicks(storage);
  if (ticked) ticks.add(id);
  else ticks.delete(id);
  await saveTicks(storage, ticks);
  return ticks;
}

/**
 * Saves one page's ticks one after another, so two quick ticks can't both read the same list and
 * lose the first. `busy()` says whether a save is still running, so the page can ignore the
 * storage-change events its own saves cause until the last one finishes.
 */
export function tickSaver(storage: Storage) {
  let queue: Promise<unknown> = Promise.resolve();
  let pending = 0;
  return {
    save(id: string, ticked: boolean): Promise<Set<string>> {
      pending++;
      // Counted down before the caller hears back, so `busy()` is already right by then.
      const next = queue
        .then(() => setTick(storage, id, ticked))
        .finally(() => {
          pending--;
        });
      // A failed save mustn't stop the ones after it.
      queue = next.catch(() => {});
      return next;
    },
    busy: () => pending > 0,
  };
}
