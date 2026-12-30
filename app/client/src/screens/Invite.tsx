// "Invite your partner" (U44): the same app and the same sheet, so nothing to
// install. The app sends nothing by itself, and it can't change who may open
// either: that is for Muse and Google. A budget of one's own is "Tell a friend".
import { useQuery } from "@tanstack/react-query";
import { Copy, Share2 } from "lucide-react";
import { useState } from "react";
import { api } from "../api";
import { VIDEOS } from "../build";
import { useData } from "../data";
import { PageHeader } from "../design";
import { copyText } from "../download";
import { JOIN_TEXT, REFER_TEXT, SHARE_REQUEST } from "../invite";
import { useNav } from "../nav";
import { Button, Section, VideoLink } from "../ui";

export function Message({ text, label, share = false }: { text: string; label: string; share?: boolean }) {
  const [said, setSaid] = useState("");
  const canSend = share && typeof navigator.share === "function";
  const copy = async (done: string): Promise<void> => {
    setSaid((await copyText(text)) ? done : "It couldn't be copied. Tap the text and copy it from there.");
  };
  const send = async (): Promise<void> => {
    setSaid("");
    try {
      await navigator.share({ text });
    } catch (e) {
      // Closing the share menu is not a fault. A page around the app can refuse the menu, though the browser has one.
      if ((e as { name?: string }).name !== "AbortError") await copy("Copied instead. Paste it where you want to send it.");
    }
  };
  return (
    <div>
      <textarea
        readOnly
        value={text}
        aria-label={label}
        rows={text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 38)), 0)}
        onFocus={(e) => e.currentTarget.select()}
        className="t-body-sm block w-full resize-none rounded-control [field-sizing:content] border border-outline-variant bg-surface-subtle p-3 text-on-surface"
      />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Button look="main" onClick={() => void copy("Copied.")}>
          <Copy size={17} aria-hidden /> Copy the message
        </Button>
        {canSend && (
          <Button onClick={() => void send()}>
            <Share2 size={17} aria-hidden /> Send it
          </Button>
        )}
        <span role="status" className="t-body-sm text-on-surface-muted">
          {said}
        </span>
      </div>
    </div>
  );
}

export function Invite() {
  const nav = useNav();
  const q = useQuery({ queryKey: ["sheet-link"], queryFn: () => api.getSheetLink({}) });
  const link = q.data?.sheetLink ?? "";
  const { partner } = useData();
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader onBack={nav.back}>Invite your partner</PageHeader>
      <Section title="Join this budget">
        <p className="t-body text-on-surface-muted">
          Your partner opens this same app from their own Muse, with nothing to install. You see each other's changes at once. Whoever joins
          sees and can change the budget. Only you can disconnect it or choose another sheet.
        </p>
        {partner && <p className="t-body-strong text-on-surface">{partner} is in this budget already.</p>}
        <VideoLink href={`${VIDEOS}#share-with-your-partner`}>Watch how to share it</VideoLink>
        <h3 className="t-body-strong text-on-surface">1. Share the app</h3>
        <p className="t-body text-on-surface-muted">Paste this into your Muse chat:</p>
        <Message text={SHARE_REQUEST} label="Message for your Muse" />
        <p className="t-body text-on-surface-muted">
          Or do it yourself: at the top right of this Space tap the three dots, then “Invite collaborators”. “Can use” is enough.
        </p>
        <h3 className="t-body-strong mt-3 text-on-surface">2. Share the sheet</h3>
        <p className="t-body text-on-surface-muted">
          Open the sheet, tap Share at the top right, add your partner's Google address, and choose Editor.
        </p>
        {q.isError ? (
          <p role="alert" className="t-body text-error">
            {q.error instanceof Error ? q.error.message : "The link couldn't be read just now."}{" "}
            <button type="button" className="font-semibold underline" onClick={() => void q.refetch()}>
              Try again
            </button>
          </p>
        ) : link === "" ? (
          <p className="t-body text-on-surface-muted">Getting the link…</p>
        ) : (
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="t-label inline-flex min-h-11 items-center self-start text-primary underline underline-offset-4"
          >
            Open the sheet
          </a>
        )}
        <h3 className="t-body-strong text-on-surface">3. Tell them</h3>
        <Message text={JOIN_TEXT} label="Message for your partner" share />
      </Section>
      <Section title="Start a budget of their own">
        <p className="t-body text-on-surface-muted">
          For friends and other households. They install Nivi themselves and see nothing of yours.
        </p>
        <Button className="self-start" onClick={() => nav.go({ page: "settings", section: "refer" })}>
          Tell a friend
        </Button>
      </Section>
    </div>
  );
}

/** "Tell a friend" (U52): the app, and nothing of this household. */
export function Refer() {
  const nav = useNav();
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader onBack={nav.back}>Tell a friend</PageHeader>
      <Section title="Nivi for their own budget">
        <p className="t-body text-on-surface-muted">
          They install a copy of their own and start with an empty budget. They see nothing of yours: no sheet, no amounts, no name.
        </p>
        <Message text={REFER_TEXT} label="Message for a friend" share />
      </Section>
    </div>
  );
}
