import { describe, expect, it } from "vitest";
import { limitFetch } from "./http";

// The cap itself is tested through refreshOwl in store.test.ts.
describe("limitFetch", () => {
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
