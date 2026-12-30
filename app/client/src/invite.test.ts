import { expect, test } from "bun:test";
import { REPOSITORY } from "./build";
import { budgetName, JOIN_TEXT, REFER_TEXT, SHARE_REQUEST } from "./invite";

test("a partner is never told to install anything", () => {
  expect(JOIN_TEXT).toContain("nothing to install");
  expect(JOIN_TEXT).not.toContain("http");
});

test("asking Muse to share names nobody and shares with nobody else", () => {
  expect(SHARE_REQUEST).toContain("Ask me who it is first");
  expect(SHARE_REQUEST).not.toContain("http");
});

test("telling a friend carries the install line and no sheet", () => {
  expect(REFER_TEXT).toContain("Install https://github.com/");
  expect(REFER_TEXT).not.toContain("docs.google.com");
  expect(REFER_TEXT).toContain(`See it first: ${REPOSITORY}`);
});

test("a household has the name it gave itself", () => {
  expect([undefined, "", "Garden Street family", " Our  budget "].map(budgetName)).toEqual([
    "Household budget",
    "Household budget",
    "Garden Street family budget",
    "Our budget",
  ]);
});
