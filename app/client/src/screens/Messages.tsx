// At the top of Home (U54): a newer version with what it brings, and messages
// from the makers of the app. "Send feedback" (U29) is here too.

import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "@space/server/actions";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, Check, Download, ExternalLink, Info, Megaphone, TriangleAlert, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { MESSAGES_OPEN, useHistory } from "../bell";
import { COMMUNITY, REPOSITORY } from "../build";
import { useAct } from "../data";
import { FEEDBACK_PAGES, type FeedbackPage, feedbackPageOf, type Message, type MessageKind } from "../messages";
import { useNav } from "../nav";
import { shortDate } from "../say";
import { Button, Chips, Sheet, SheetFoot } from "../ui";
import { UpdateNow, useRelease } from "../update";

const FIELDS = actionFields<typeof Actions>();

const LOOK: Record<MessageKind, { box: string; icon: typeof Info; word: string }> = {
  info: { box: "bg-primary-container text-on-primary-container", icon: Info, word: "" },
  news: { box: "bg-primary-container text-on-primary-container", icon: Megaphone, word: "" },
  warning: { box: "bg-warning-container text-on-warning-container", icon: TriangleAlert, word: "Important: " },
  offer: { box: "border border-outline-variant bg-surface text-on-surface", icon: BadgePercent, word: "Offer: " },
};

function Panel({
  kind,
  title,
  children,
  button,
  onClose,
}: {
  kind: MessageKind;
  title: string;
  children?: ReactNode;
  button?: ReactNode;
  onClose: () => void;
}) {
  const { box, icon: Icon, word } = LOOK[kind];
  return (
    <section aria-label={title} className={`flex items-start gap-3 rounded-card px-4 py-3 ${box}`}>
      <Icon size={20} aria-hidden className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="t-body-strong break-words">
          {word}
          {title}
        </p>
        {children}
        {button && <div className="mt-2">{button}</div>}
      </div>
      <button
        type="button"
        aria-label={`Put away: ${title}`}
        onClick={onClose}
        className="-mt-2 -mr-2 grid size-11 shrink-0 place-items-center"
      >
        <X size={18} aria-hidden />
      </button>
    </section>
  );
}

/** The button of a message: an address with its site, or a place in the app. */
function MessageButton({ button, onGo }: { button: Message["button"]; onGo?: () => void }) {
  const nav = useNav();
  const info = useRelease();
  const [updating, setUpdating] = useState(false);
  if (!button) return null;
  const { label, open } = button;
  if (open.startsWith("https://"))
    return (
      <a
        href={open}
        target="_blank"
        rel="noreferrer"
        className="t-label inline-flex min-h-10 flex-wrap items-center gap-1.5 underline underline-offset-4"
      >
        {label} <ExternalLink size={15} aria-hidden />
        <span className="t-body-sm no-underline">({new URL(open).hostname})</span>
      </a>
    );
  if (open === "update")
    return info?.update ? (
      <>
        <Button onClick={() => setUpdating(true)}>{label}</Button>
        <UpdateNow info={info} open={updating} onClose={() => setUpdating(false)} />
      </>
    ) : null;
  const go = () => {
    onGo?.();
    if (open === "feedback") openFeedback();
    else nav.go({ page: "settings", section: open as "invite" | "refer" });
  };
  return <Button onClick={go}>{label}</Button>;
}

export function Messages() {
  const act = useAct();
  const qc = useQueryClient();
  const info = useRelease();
  const [updating, setUpdating] = useState(false);
  const all = useQuery({ queryKey: ["messages"], queryFn: () => api.getMessages({}) }).data?.messages ?? [];
  const again = (key: string) => qc.invalidateQueries({ queryKey: [key] });
  const newest = info?.update && !info.later ? info.releases.find((r) => r.version === info.update) : undefined;
  if (!newest && all.length === 0) return null;
  return (
    <div className="mt-3 flex flex-col gap-3">
      {all.map((m) => (
        <Panel
          key={m.id}
          kind={m.kind}
          title={m.title}
          button={m.button && <MessageButton button={m.button} />}
          onClose={() =>
            void act(() => api.markMessages({ ids: [m.id], as: "gone" }), { toast: "Put away. The bell still has it." }).then(() =>
              again("messages"),
            )
          }
        >
          {m.text && <p className="t-body mt-0.5 break-words">{m.text}</p>}
        </Panel>
      ))}
      {newest && (
        <Panel
          kind={newest.important ? "warning" : "news"}
          title={`Version ${newest.version} is ready`}
          onClose={() =>
            void act(() => api.chooseRelease({ later: true }), {
              toast: "It comes back in a week. Settings, About has it until then.",
            }).then(() => again("release"))
          }
          button={
            <Button look="main" onClick={() => setUpdating(true)}>
              <Download size={17} aria-hidden /> Update the app
            </Button>
          }
        >
          <ul className="mt-1 flex flex-col gap-1">
            {[...newest.new, ...newest.fixed].slice(0, 3).map((line) => (
              <li key={line} className="t-body flex gap-2">
                <Check size={17} aria-hidden className="mt-0.5 shrink-0" />
                <span className="min-w-0">{line}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {info && <UpdateNow info={info} open={updating} onClose={() => setUpdating(false)} />}
    </div>
  );
}

/** Every message that was for this copy, once for the whole app. */
export function MessageList() {
  const nav = useNav();
  const qc = useQueryClient();
  const history = useHistory();
  const info = useRelease();
  const [open, setOpen] = useState(false);
  // What was new when the list was opened stays marked while it is read.
  const [fresh, setFresh] = useState<string[]>([]);
  const unread = history.filter((m) => m.isNew).map((m) => m.id);
  const show = () => {
    setFresh(unread);
    setOpen(true);
    if (unread.length > 0)
      void api
        .markMessages({ ids: unread, as: "seen" })
        .then(() => qc.invalidateQueries({ queryKey: ["messages"] }))
        .catch(() => undefined);
  };
  const latest = useRef(show);
  latest.current = show;
  useEffect(() => {
    const onOpen = () => latest.current();
    window.addEventListener(MESSAGES_OPEN, onOpen);
    return () => window.removeEventListener(MESSAGES_OPEN, onOpen);
  }, []);
  return (
    <Sheet title="Messages" open={open} onClose={() => setOpen(false)}>
      {info?.update && (
        <div className="border-b border-outline-variant py-3">
          <p className="t-body-strong text-on-surface">Version {info.update} is ready</p>
          <div className="mt-2">
            <MessageButton button={{ label: "Update the app", open: "update" }} />
          </div>
        </div>
      )}
      {history.length === 0 && !info?.update && (
        <p className="t-body text-on-surface-muted">Nothing yet. News about Nivi and new versions show here.</p>
      )}
      <ul className="divide-y divide-outline-variant">
        {history.map((m) => {
          const { icon: Icon, word } = LOOK[m.kind];
          return (
            <li key={m.id} className="flex items-start gap-3 py-3">
              <Icon
                size={19}
                aria-hidden
                className={`mt-0.5 shrink-0 ${m.kind === "warning" && !m.ended ? "text-on-warning-container" : "text-on-surface-muted"}`}
              />
              <div className="min-w-0 flex-1">
                <p className="t-body-strong break-words text-on-surface">
                  {word}
                  {m.title}
                </p>
                {m.text && <p className="t-body mt-0.5 break-words text-on-surface-muted">{m.text}</p>}
                <p className="t-body-sm mt-0.5 text-on-surface-muted">
                  {[fresh.includes(m.id) ? "New" : "", m.from && shortDate(m.from), m.ended ? "ended" : ""].filter(Boolean).join(", ")}
                </p>
                {!m.ended && m.button && (
                  <div className="mt-2">
                    <MessageButton button={m.button} onGo={() => setOpen(false)} />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          nav.go({ page: "settings", section: "about" });
        }}
        className="t-label mt-3 min-h-11 text-primary hover:underline"
      >
        All versions and what was new
      </button>
    </Sheet>
  );
}

const KINDS: { id: "fault" | "idea" | "other"; label: string }[] = [
  { id: "fault", label: "Something is wrong" },
  { id: "idea", label: "An idea" },
  { id: "other", label: "Something else" },
];

const OPEN = "nivi:feedback";
/** Opens "Send feedback" over the page somebody is on. */
export const openFeedback = (): void => {
  window.dispatchEvent(new Event(OPEN));
};

/** One for the whole app (U29): it opens over any page, knows which one it is,
 *  and keeps what was typed when it is closed to look at something again. */
export function FeedbackBox() {
  const nav = useNav();
  const act = useAct();
  const [open, setOpen] = useState(false);
  const form = useQuery({ queryKey: ["messages"], queryFn: () => api.getMessages({}), enabled: open }).data;
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("fault");
  const [page, setPage] = useState<FeedbackPage>("The whole app");
  const [text, setText] = useState("");
  const [contact, setContact] = useState("");
  const [state, setState] = useState<"" | "sending" | "sent">("");
  const here = feedbackPageOf(nav.route.page);
  const typed = useRef(false);
  typed.current = text.trim() !== "";
  useEffect(() => {
    const show = () => {
      if (!typed.current) setPage(here);
      setState("");
      setOpen(true);
    };
    window.addEventListener(OPEN, show);
    return () => window.removeEventListener(OPEN, show);
  }, [here]);
  const send = async () => {
    setState("sending");
    const ok = await act(() => api.sendFeedback({ kind, page, text: text.trim(), contact: contact.trim() }), {});
    setState(ok ? "sent" : "");
    if (ok) setText("");
  };
  const box = "t-body min-h-11 w-full rounded-control border border-outline bg-surface px-3 text-on-surface";
  return (
    <Sheet title="Send feedback" open={open} onClose={() => setOpen(false)}>
      {state === "sent" ? (
        <div className="flex flex-col gap-4">
          <p role="status" className="t-body text-on-surface">
            Thank you. It was sent.
          </p>
          <Button look="main" className="self-start" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
      ) : !form ? (
        <p className="t-body text-on-surface-muted">One moment…</p>
      ) : !form.feedback ? (
        <div className="flex flex-col gap-3">
          <p className="t-body text-on-surface-muted">
            Ideas and faults are collected on the project's page on GitHub, where everybody can read them. Leave out names and amounts.
          </p>
          <a
            href={`${REPOSITORY}/issues/new/choose`}
            target="_blank"
            rel="noreferrer"
            className="t-label inline-flex min-h-11 items-center gap-1.5 self-start text-primary underline underline-offset-4"
          >
            Write it on GitHub <ExternalLink size={15} aria-hidden />
          </a>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <Chips legend="What is it?" options={KINDS} value={kind} onChange={setKind} />
          <label className="flex flex-col gap-1">
            <span className="t-label text-on-surface">Where in the app?</span>
            <select value={page} onChange={(e) => setPage(e.target.value as FeedbackPage)} className={box}>
              {FEEDBACK_PAGES.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="t-label text-on-surface">Your message</span>
            <textarea
              {...FIELDS.sendFeedback.text}
              required
              value={text}
              rows={5}
              onChange={(e) => setText(e.target.value)}
              className={`${box} py-2`}
            />
            <span className="t-body-sm text-on-surface-muted">
              Rather speak? Use the microphone on your keyboard, or tell Muse in the chat.
            </span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="t-label text-on-surface">Your email, if you want an answer</span>
            <input
              {...FIELDS.sendFeedback.contact}
              type="email"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              className={box}
            />
          </label>
          <p className="t-body-sm text-on-surface-muted">
            Only what you see here and the version of the app go to the makers of Nivi. Nothing of your budget goes along.
          </p>
          <SheetFoot>
            <Button type="submit" look="main" disabled={state === "sending" || text.trim().length < 5}>
              {state === "sending" ? "Sending…" : "Send"}
            </Button>
          </SheetFoot>
        </form>
      )}
      {form && state !== "sent" && (
        <p className="t-body-sm mt-8 text-on-surface-muted">
          Rather talk about it with others? Everybody can read it there:{" "}
          <a
            href={COMMUNITY.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-6 items-center gap-1 font-semibold text-on-surface underline underline-offset-4"
          >
            {COMMUNITY.name} on Reddit <ExternalLink size={14} aria-hidden />
          </a>
        </p>
      )}
    </Sheet>
  );
}
