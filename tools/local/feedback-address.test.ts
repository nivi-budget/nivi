// The function that sends feedback, called straight, without the rule for its input in front.
import { afterEach, expect, spyOn, test } from "bun:test";
import { privilegedHandlers } from "../../server/src/privileged";

const form = `https://docs.google.com/forms/d/e/${"x".repeat(56)}/formResponse`;
let calls: [string, RequestInit][] = [];
const answers = (r: Response) => {
  calls = [];
  spyOn(globalThis, "fetch").mockImplementation((async (url: string, o: RequestInit) => {
    calls.push([url, o]);
    return r;
  }) as unknown as typeof fetch);
};
afterEach(() => (globalThis.fetch as unknown as { mockRestore(): void }).mockRestore());
const send = (url: string) => privilegedHandlers.sendForm({ url, fields: { "entry.1": "hello" } });

test("nothing leaves for an address that is no Google Form", async () => {
  answers(new Response("ok"));
  for (const url of [
    "https://example.com/",
    `https://example.com/?${form}`,
    `${form}/../x`,
    form.replace("https", "http"),
    form.replace("docs.google.com", "docs.google.com.example.com"),
  ])
    await expect(send(url)).rejects.toThrow("no Google Form");
  expect(calls).toEqual([]);
});
test("a form gets the answer once, and a redirect is refused, not followed", async () => {
  answers(new Response("ok"));
  expect(await send(form)).toEqual({ ok: true });
  expect(calls.map(([u, o]) => [u, o.method, o.redirect])).toEqual([[form, "POST", "manual"]]);
  answers(new Response(null, { status: 302, headers: { location: "https://example.com/" } }));
  await expect(send(form)).rejects.toThrow("302");
  expect(calls.length).toBe(1);
});
