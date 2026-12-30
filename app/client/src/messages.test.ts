import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FORM_URL, feedbackPageOf, messageHistory, readMessages, rolloutPlace, messagesFor as show } from "./messages";

const say = (more: Record<string, unknown> = {}) => ({ id: "a", kind: "info", title: "Hello", text: "", ...more });
const messagesFor = (all: Parameters<typeof show>[0], { gone, ...copy }: ReturnType<typeof at>) => show(all, copy, gone);
const only = (eligibility: Record<string, unknown>) => ({ eligibility });
const read = (...messages: unknown[]) => readMessages({ messages }).messages;
const at = (more = {}) => ({ today: "2027-01-10", version: "1.2.0", gone: [] as string[], country: "india", copyId: "COPY_1", ...more });
const form = `https://docs.google.com/forms/d/e/${"x".repeat(56)}/formResponse`;

describe("U54. Messages from the makers", () => {
  test("only what reads is taken, and a broken one never spoils the rest", () => {
    expect(
      read(say(), say({ title: "twice" }), say({ id: "b", kind: "loud" }), say({ id: "c", title: "" }), null, 5).map((m) => m.id),
    ).toEqual(["a"]);
    expect(() => readMessages("nothing")).toThrow(/messages/);
    expect(() => readMessages({})).toThrow(/messages/);
  });
  test("a button opens a known place or an https address, nothing else", () => {
    const open = (o: unknown) => read(say({ button: { label: "Go", open: o } }))[0]!.button?.open ?? null;
    expect(["update", "feedback", "https://example.com/a?b=1"].map(open)).toEqual(["update", "feedback", "https://example.com/a?b=1"]);
    for (const bad of ["http://example.com", "javascript:alert(1)", "https://me:pw@example.com", "delete", "", 5])
      expect(open(bad)).toBeNull();
    expect(read(say({ button: { open: "update" } }))[0]!.button).toBeNull();
  });
  test("long text is cut", () => {
    const [m] = read(say({ title: "t".repeat(500), text: "x".repeat(5_000) }));
    expect([m!.title.length, m!.text.length]).toEqual([80, 300]);
  });
  test("shown on its days, for its versions, and not after it was put away", () => {
    const ids = (m: Record<string, unknown>, more = {}) => messagesFor(read(say(m)), at(more)).length;
    expect(ids({ from: "2027-01-10", until: "2027-01-10" })).toBe(1);
    expect(ids({ from: "2027-01-11" })).toBe(0);
    expect(ids({ until: "2027-01-09" })).toBe(0);
    expect(ids({}, { gone: ["a"] })).toBe(0);
    expect(ids(only({ maxVersion: "1.1.0" }))).toBe(0);
    expect(ids(only({ minVersion: "1.2.0", maxVersion: "1.2.0" }))).toBe(1);
    expect(ids(only({ minVersion: "1.3.0" }))).toBe(0);
    expect(ids(only({ minVersion: "1.0.0" }), { version: "main" })).toBe(0);
  });
  test("for some countries only, and not for a household that hasn't said where it is", () => {
    const seen = (countries: string[], country: string) => messagesFor(read(say(only({ countries }))), at({ country })).length;
    expect([seen([], ""), seen([], "india"), seen(["india", "germany"], "india")]).toEqual([1, 1, 1]);
    expect([seen(["germany"], "india"), seen(["india"], "")]).toEqual([0, 0]);
  });
  test("a country can be written as anybody would, and a slip never means everybody", () => {
    const ids = (...countries: unknown[]) => read(say(only({ countries })))[0]?.eligibility.countries;
    for (const india of ["india", "India", "INDIA", " in ", "IN"]) expect(ids(india)).toEqual(["india"]);
    for (const us of ["united-states", "United States", "united_states", "US"]) expect(ids(us)).toEqual(["united-states"]);
    expect(ids("Atlantis", "Germany")).toEqual(["germany"]);
    expect(ids("Atlantis")).toBeUndefined();
    expect(ids(5)).toBeUndefined();
  });
  test("each message draws anew; a group brings the same copies again", () => {
    const copies = Array.from({ length: 2_000 }, (_, i) => `COPY_${i}`);
    const reached = (id: string, more = {}) =>
      copies.filter((copyId) => messagesFor(read(say({ id, ...only({ rollout: 10, ...more }) })), at({ copyId })).length === 1);
    const [first, second] = [reached("m1"), reached("m2")];
    expect(first.filter((c) => second.includes(c)).length).toBeLessThan(first.length / 3);
    expect(reached("m1", { group: "testers" })).toEqual(reached("m2", { group: "testers" }));
    expect(reached("m1", { group: "others" })).not.toEqual(reached("m1", { group: "testers" }));
  });
  test("a rollout reaches about its share, and going up only adds copies", () => {
    const copies = Array.from({ length: 5_000 }, (_, i) => `COPY_${i}`);
    const reached = (rollout: number) => copies.filter((copyId) => messagesFor(read(say(only({ rollout }))), at({ copyId })).length === 1);
    expect([reached(0).length, reached(100).length]).toEqual([0, 5_000]);
    const [ten, fifty] = [new Set(reached(10)), new Set(reached(50))];
    expect(Math.abs(ten.size - 500)).toBeLessThan(75);
    expect(Math.abs(fifty.size - 2_500)).toBeLessThan(150);
    expect([...ten].every((c) => fifty.has(c))).toBe(true);
    // Another message starts with other households.
    const both = copies.filter((c) => rolloutPlace("a", c) < 10 && rolloutPlace("b", c) < 10).length;
    expect(both).toBeLessThan(100);
  });
  test("a condition that can't be read hides the message instead of showing it to everybody", () => {
    for (const bad of [
      { rollout: 101 },
      { rollout: "10" },
      { rollout: 0.5 },
      { countries: "india" },
      { minVersion: "1.0" },
      { planet: "earth" },
    ])
      expect(read(say(only(bad)))).toEqual([]);
    expect(read(say({ eligibility: null }))).toEqual([]);
    expect(read(say({ until: "31.1.2027" }))).toEqual([]);
  });
  test("the list behind the bell keeps what was put away and what is over, newest first, and nothing meant for others", () => {
    const all = read(
      say({ id: "old", from: "2026-12-01", until: "2026-12-31" }),
      say({ id: "now", from: "2027-01-05" }),
      say({ id: "gone", from: "2027-01-02" }),
      say({ id: "later", from: "2027-02-01" }),
      say({ id: "germany", ...only({ countries: ["germany"] }) }),
    );
    const { gone: _, ...copy } = at();
    expect(messageHistory(all, copy, ["gone"]).map((m) => [m.id, m.isNew, m.ended])).toEqual([
      ["now", true, false],
      ["gone", false, false],
      ["old", false, true],
    ]);
  });
  test("warnings come first, and never more than three", () => {
    const all = read(say({ id: "o", kind: "offer" }), say({ id: "i" }), say({ id: "n", kind: "news" }), say({ id: "w", kind: "warning" }));
    expect(messagesFor(all, at()).map((m) => m.id)).toEqual(["w", "n", "i"]);
  });
  test("feedback goes to a Google Form and to nothing else", () => {
    const f = (feedback: unknown) => readMessages({ messages: [], feedback }).feedback;
    expect(f({ url: form, text: "entry.12", kind: "entry.3" })).toMatchObject({
      url: form,
      text: "entry.12",
      kind: "entry.3",
      contact: "",
    });
    expect(f({ url: "https://example.com/formResponse", text: "entry.12" })).toBeNull();
    expect(f({ url: form, text: "name" })).toBeNull();
    expect(f(null)).toBeNull();
  });
  test("feedback starts with the page somebody is on", () => {
    expect(["budget", "planner", "merchant", "sheet", "something new"].map(feedbackPageOf)).toEqual([
      "Budget",
      "Budget",
      "Transactions",
      "Settings",
      "The whole app",
    ]);
  });

  test("the server's contract takes the same addresses, though it can't import them", () => {
    expect(readFileSync(join(import.meta.dir, "../../server/src/privileged.ts"), "utf8")).toContain(`.regex(${FORM_URL})`);
    expect(readFileSync(join(import.meta.dir, "../../server/src/privileged.ts"), "utf8")).toContain(`${FORM_URL}.test(url)`);
  });
});
