import { describe, expect, it } from "vitest";
import { limitFetch } from "./http";

/** A fetch that answers after a tick, and records the most requests it had in flight at once. */
function slowFetch() {
  let active = 0;
  const seen = { peak: 0, calls: 0 };
  const get = (async () => {
    seen.calls++;
    active++;
    seen.peak = Math.max(seen.peak, active);
    await new Promise((r) => setTimeout(r, 1));
    active--;
    return new Response("{}", { headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { get, seen };
}

describe("limitFetch", () => {
  it("never has more than the limit in flight, and answers every request", async () => {
    const { get, seen } = slowFetch();
    const limited = limitFetch(get, 4);
    const answers = await Promise.all(Array.from({ length: 30 }, () => limited("https://x/")));
    expect(seen.calls).toBe(30);
    expect(seen.peak).toBe(4);
    expect(answers.every((r) => r.ok)).toBe(true);
  });

  it("shares the limit across nested callers", async () => {
    const { get, seen } = slowFetch();
    const limited = limitFetch(get, 4);
    // 4 outer tasks, each starting 4 inner requests: 16 at once without a shared limit.
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        await limited("https://x/");
        await Promise.all(Array.from({ length: 4 }, () => limited("https://x/")));
      }),
    );
    expect(seen.calls).toBe(20);
    expect(seen.peak).toBe(4);
  });

  it("keeps the status, headers and body", async () => {
    const limited = limitFetch(
      async () =>
        new Response('{"a":1}', { status: 404, headers: { "content-type": "application/json" } }),
    );
    const res = await limited("https://x/");
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(await res.json()).toEqual({ a: 1 });
  });

  it("frees the slot when a request fails", async () => {
    let fail = true;
    const limited = limitFetch(async () => {
      if (fail) throw new Error("offline");
      return new Response(null, { status: 204 });
    }, 1);
    await expect(limited("https://x/")).rejects.toThrow("offline");
    fail = false;
    expect((await limited("https://x/")).status).toBe(204);
  });
});
