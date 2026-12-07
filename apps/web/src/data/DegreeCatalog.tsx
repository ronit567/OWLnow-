import { useEffect, useState, type ReactNode } from "react";
import coursesUrl from "../../../../scraper/data/courses.json?url";
import { catalog } from "../checks";
import type { Course } from "./library";

let loading: Promise<void> | undefined;

async function loadCatalog() {
  const response = await fetch(coursesUrl);
  if (!response.ok) throw new Error("Could not load the course calendar");
  const { courses }: { courses: Course[] } = await response.json();
  for (const course of courses) catalog.set(course.key, course);
}

export function DegreeCatalog({ keys, children }: { keys: string[]; children: ReactNode }) {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    if (status !== "loading") return;
    let active = true;
    loading ??= loadCatalog().catch((error) => {
      loading = undefined;
      throw error;
    });
    loading.then(
      () => { if (active) setStatus("ready"); },
      () => { if (active) setStatus("error"); },
    );
    return () => { active = false; };
  }, [status]);

  if (status === "error") {
    return <p>Course details could not be loaded. <button onClick={() => setStatus("loading")}>Retry</button></p>;
  }
  if (status === "loading") return <p>Loading course details…</p>;
  const unknown = [...new Set(keys.filter((key) => !catalog.has(key)))];
  return <>{unknown.length > 0 && <p>Excluded from degree totals because calendar details are unavailable: {unknown.join(", ")}.</p>}{children}</>;
}
