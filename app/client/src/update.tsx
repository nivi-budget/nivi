// What a person sees of versions: the Update button on every page, the sheet it
// opens, and Settings, "About". docs/RELEASES.md has the whole picture.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Download, ExternalLink, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type ApiResponse, api } from "./api";
import { BUILD, REPOSITORY } from "./build";
import { useAct } from "./data";
import { OutlineButton, PageHeader, Pill, PrimaryButton } from "./design";
import { dateLocale } from "./household-style";
import { useNav } from "./nav";
import { compareVersions, onChannel, parseVersion, type Release, updateFor, updateRequest } from "./release";
import { shortDate } from "./say";
import { Section, Sheet, Switch } from "./ui";

type Info = ApiResponse<typeof api, "getRelease">;

/** What this copy knows about versions. One look a day for newer ones. */
export function useRelease(): Info | undefined {
  const qc = useQueryClient();
  const asked = useRef(false);
  const q = useQuery({ queryKey: ["release"], queryFn: () => api.getRelease({}) });
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void api
      .checkReleases({})
      .then(() => qc.invalidateQueries({ queryKey: ["release"] }))
      .catch(() => undefined);
  }, [qc]);
  return q.data;
}

function News({ r, heading }: { r: Release; heading?: boolean }) {
  return (
    <div>
      {heading && <p className="t-label mt-3 text-on-surface">Version {r.version}</p>}
      <ul className="mt-1 flex flex-col gap-1.5">
        {[...r.new, ...r.fixed].map((line) => (
          <li key={line} className="t-body flex gap-2 text-on-surface">
            <Check size={18} aria-hidden className="mt-0.5 shrink-0 text-primary" />
            <span className="min-w-0">{line}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Top right on every page but Home, only while a newer version waits. */
export function UpdateButton({ onHome }: { onHome: boolean }) {
  const info = useRelease();
  const [open, setOpen] = useState(false);
  // Home says it with what is new, in a panel of its own (U54).
  if (!info?.update || onHome) return null;
  return (
    <>
      {!info.later && (
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="t-label inline-flex min-h-9 items-center gap-1.5 rounded-control bg-primary-container px-3 text-on-primary-container"
          >
            <Download size={17} aria-hidden /> Update
          </button>
        </div>
      )}
      <UpdateNow info={info} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function UpdateNow({ info, open, onClose }: { info: Info; open: boolean; onClose: () => void }) {
  const act = useAct();
  const qc = useQueryClient();
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  const update = updateFor(info.releases, info.version, info.channel, info.sheetFormat);
  if (!update) return null;
  const text = updateRequest(update.to.version);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  };
  const older = update.includes.length - 1;
  return (
    <Sheet title={`Version ${update.to.version} is ready`} open={open} onClose={onClose}>
      <p className="t-body text-on-surface-muted">
        You have {info.version}.{older > 0 ? ` This includes the ${older === 1 ? "version" : `${older} versions`} in between.` : ""}
      </p>
      {update.includes.map((r) => (
        <News key={r.version} r={r} heading={older > 0} />
      ))}
      <p className="t-body mt-4 flex gap-2 text-on-surface">
        <ShieldCheck size={18} aria-hidden className="mt-0.5 shrink-0 text-primary" />
        Your sheet and the app are backed up first. If something is wrong, the version you have comes back.
      </p>
      {copied === "" ? (
        <>
          <p className="t-body mt-4 text-on-surface-muted">
            Muse installs it. The button copies the message; paste it into your Muse chat.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <PrimaryButton onClick={() => void copy()}>
              <Copy size={17} aria-hidden /> Copy the message
            </PrimaryButton>
            <OutlineButton
              onClick={() =>
                void act(() => api.chooseRelease({ later: true }), {
                  toast: "The button comes back in a week. Settings, About has it until then.",
                }).then(() => {
                  onClose();
                  return qc.invalidateQueries({ queryKey: ["release"] });
                })
              }
            >
              Later
            </OutlineButton>
          </div>
        </>
      ) : (
        <div className="mt-4 rounded-control bg-surface-subtle p-3">
          <p className="t-label text-on-surface">
            {copied === "yes" ? "Copied. Now paste it into your Muse chat and send it." : "Copy this into your Muse chat and send it."}
          </p>
          <p className="t-body mt-1 select-all text-on-surface-muted">{text}</p>
        </div>
      )}
    </Sheet>
  );
}

const fullDate = (iso: string): string =>
  new Date(`${iso}T12:00:00`).toLocaleDateString(dateLocale(), { month: "long", day: "numeric", year: "numeric" });

export function About() {
  const nav = useNav();
  const act = useAct();
  const qc = useQueryClient();
  const info = useRelease();
  const [open, setOpen] = useState(false);
  const [looking, setLooking] = useState("");
  if (!info) return <PageHeader onBack={nav.back}>About</PageHeader>;
  const released = parseVersion(info.version) !== null;
  const again = () => qc.invalidateQueries({ queryKey: ["release"] });
  const list = info.releases.filter((r) => onChannel(r, info.channel) || r.version === info.version);
  const row = "flex min-h-12 items-center justify-between gap-4 border-b border-outline-variant py-2";
  const look = async (): Promise<void> => {
    setLooking("Looking…");
    const r = await api.checkReleases({ now: true }).catch(() => null);
    await again();
    setLooking(r?.checked ? "Looked just now." : "The list can't be read from here yet. Muse brings it until the project is public.");
  };
  return (
    <>
      <PageHeader onBack={nav.back} backLabel="Settings">
        About
      </PageHeader>
      <Section title="This app">
        <div className="t-body text-on-surface">
          <div className={row}>
            <span className="text-on-surface-muted">Version</span>
            <span className="t-body-strong">{released ? info.version : "None: a test build"}</span>
          </div>
          <div className={row}>
            <span className="text-on-surface-muted">Build</span>
            {BUILD ? (
              <a
                href={`${REPOSITORY}/commit/${BUILD}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-9 items-center gap-1.5 text-primary hover:underline"
              >
                {BUILD.slice(0, 7)} <ExternalLink size={15} aria-hidden />
              </a>
            ) : (
              <span>Not marked</span>
            )}
          </div>
          <div className={row}>
            <span className="text-on-surface-muted">Sheet format</span>
            <span>{info.sheetFormat}</span>
          </div>
          {info.since && (
            <div className={row}>
              <span className="text-on-surface-muted">Here since</span>
              <span>{fullDate(info.since)}</span>
            </div>
          )}
        </div>
        {!released && (
          <p className="t-body mt-4 text-on-surface-muted">
            This copy has the newest work, before it became a version. It isn't offered updates.
          </p>
        )}
        {released && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {info.update ? (
              <PrimaryButton onClick={() => setOpen(true)}>
                <Download size={17} aria-hidden /> Update to {info.update}
              </PrimaryButton>
            ) : (
              <span className="t-body text-on-surface">
                {info.checked ? `You have the newest version. Last looked ${shortDate(info.checked)}.` : "No list of versions yet."}
              </span>
            )}
            <OutlineButton onClick={() => void look()}>Check now</OutlineButton>
          </div>
        )}
        {looking && (
          <p role="status" className="t-body-sm mt-2 text-on-surface-muted">
            {looking}
          </p>
        )}
      </Section>
      <Section title="Try-out versions">
        <div className="flex items-center justify-between gap-4">
          <p className="t-body text-on-surface-muted">Get new things early. They are less tested, so better not for your only budget.</p>
          <Switch
            label="Try-out versions"
            checked={info.channel === "early"}
            onChange={(v) =>
              void act(() => api.chooseRelease({ channel: v ? "early" : "stable" }), {
                toast: v ? "Try-out versions are offered too." : "Only finished versions are offered.",
              }).then(again)
            }
          />
        </div>
      </Section>
      {list.length > 0 && (
        <Section title="All versions">
          <ul className="divide-y divide-outline-variant">
            {list.map((r) => {
              const d = released ? compareVersions(r.version, info.version) : -1;
              return (
                <li key={r.version}>
                  <details open={d === 0} className="py-2">
                    <summary className="flex min-h-10 cursor-pointer items-center justify-between gap-3">
                      <span>
                        <span className="t-body-strong text-on-surface">{r.version}</span>
                        {r.date && <span className="t-body-sm ml-2 text-on-surface-muted">{fullDate(r.date)}</span>}
                      </span>
                      {d === 0 ? <Pill tone="muted">You have this</Pill> : d > 0 ? <Pill tone="primary">New</Pill> : null}
                    </summary>
                    <News r={r} />
                  </details>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      <UpdateNow info={info} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
