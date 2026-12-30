// The list of releases, and what it means for this copy. The list is
// `releases.json` on the `main` branch; docs/RELEASES.md says how one is made.
// Nothing here installs anything.

import { REPOSITORY } from "./build";

export type Channel = "stable" | "early";
export interface Release {
  version: string;
  date: string;
  /** The format this release writes, and the ones it can read. */
  sheetFormat: number;
  reads: number[];
  /** Mends a fault that can lose or show data. */
  important: boolean;
  new: string[];
  fixed: string[];
}

interface Parsed {
  parts: [number, number, number];
  /** 0 for a finished release, else the number after "alpha". */
  alpha: number;
}
export function parseVersion(v: string): Parsed | null {
  const m = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})(?:-alpha\.(\d{1,4}))?$/.exec(v);
  if (!m || m[4] === "0") return null;
  return { parts: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: m[4] ? Number(m[4]) : 0 };
}

/** Below zero when `a` is older. A try-out version comes before its release. */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) {
    const d = x.parts[i]! - y.parts[i]!;
    if (d !== 0) return d;
  }
  if (x.alpha === y.alpha) return 0;
  if (x.alpha === 0) return 1;
  if (y.alpha === 0) return -1;
  return x.alpha - y.alpha;
}

const lines = (x: unknown): string[] =>
  Array.isArray(x)
    ? x
        .filter((s): s is string => typeof s === "string" && s.trim() !== "")
        .slice(0, 30)
        .map((s) => s.trim().slice(0, 200))
    : [];

/** What can be used of a list from outside, newest first. A line that doesn't
 *  read is left out; a list without a single good line is refused. */
export function readReleases(raw: unknown): Release[] {
  const list = (raw as { releases?: unknown } | null)?.releases;
  if (!Array.isArray(list)) throw new Error("That isn't a list of releases.");
  const seen = new Set<string>();
  const out: Release[] = [];
  for (const item of list.slice(0, 200)) {
    const r = (item ?? {}) as Record<string, unknown>;
    const version = typeof r.version === "string" ? r.version : "";
    const reads = Array.isArray(r.reads) ? r.reads.filter((n): n is number => Number.isInteger(n)) : [];
    if (!parseVersion(version) || seen.has(version) || !Number.isInteger(r.sheetFormat) || reads.length === 0) continue;
    seen.add(version);
    out.push({
      version,
      date: typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : "",
      sheetFormat: r.sheetFormat as number,
      reads,
      important: r.important === true,
      new: lines(r.new),
      fixed: lines(r.fixed),
    });
  }
  if (out.length === 0) throw new Error("That list has no release in it.");
  return out.sort((a, b) => compareVersions(b.version, a.version));
}

export const onChannel = (r: Release, channel: Channel): boolean => channel === "early" || (parseVersion(r.version)?.alpha ?? 1) === 0;

export interface Update {
  to: Release;
  /** Everything between this copy and that one, newest first. */
  includes: Release[];
}

/** The newest release this copy can go to in one step, or null when it is up to
 *  date. One that can't read the present sheet is never offered, and a copy of
 *  `main` is offered nothing: whether it is older than a release can't be told. */
export function updateFor(releases: Release[], now: string, channel: Channel, sheetFormat: number): Update | null {
  const newer = releases.filter((r) => onChannel(r, channel) && compareVersions(r.version, now) > 0);
  const to = newer.find((r) => r.reads.includes(sheetFormat));
  return to ? { to, includes: newer.filter((r) => compareVersions(r.version, to.version) <= 0) } : null;
}

/** The version as people read it. */
export const versionName = (v: string): string => (parseVersion(v) ? `Version ${v}` : "Test build");

/** What the person pastes into the Muse chat. */
export const updateRequest = (version: string): string =>
  `Update Nivi Budget, my budget app, to version ${version}. Follow docs/RELEASES.md at ${REPOSITORY}: back up first, install that release, check it, and put the old one back if something is wrong.`;
