// The one way to download something: pick a kind of file, get it.
import { useEffect, useState } from "react";
import { type Table, toCsv, toPaste, toPdf, toXlsx } from "./files";
import { Button, Sheet, useToast } from "./ui";

export interface Download {
  fileName: string;
  title: string /** Printed at the top of a PDF. */;
  heading?: string;
  subtitle?: string;
  tables: () => Table[] /** Shown instead of `tables` in a PDF. */;
  pdfTables?: () => Table[];
}
type Kind = "xlsx" | "pdf" | "csv";
const KINDS: { kind: Kind; name: string; note: string }[] = [
  { kind: "xlsx", name: "Excel", note: "Also opens in Google Sheets. Numbers you can add up." },
  { kind: "pdf", name: "PDF", note: "To print or to send." },
  { kind: "csv", name: "CSV", note: "Plain table, for any other app." },
];

export interface Made {
  name: string;
  file: File /** The same as text, where pasting it somewhere is of use. */;
  paste?: string;
}

export function makeFile(name: string, data: BlobPart, type: string, paste?: string): Made {
  return { name, file: new File([data], name, { type }), paste };
}

/** Asks the browser to download it. There is no way to know whether it did: a
 *  page or phone app around this one can refuse without a word. */
export function startDownload({ name, file }: Made): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function canShare(file: File): boolean {
  try {
    return typeof navigator.share === "function" && navigator.canShare?.({ files: [file] }) === true;
  } catch {
    return false;
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Inside another page the clipboard can be closed; the old way still works.
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.position = "fixed";
    box.style.opacity = "0";
    const from = document.activeElement as HTMLElement | null;
    (from?.closest('[role="dialog"]') ?? document.body).appendChild(box);
    box.select();
    let done = false;
    try {
      done = document.execCommand("copy");
    } catch {
      done = false;
    }
    box.remove();
    from?.focus();
    return done;
  }
}

/** What to show once a file was made: what should have happened, and the
 *  other ways to get it when nothing did. */
export function FileMade({ made }: { made: Made }) {
  const [said, setSaid] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: another file starts fresh.
  useEffect(() => setSaid(""), [made]);
  const share = async (): Promise<void> => {
    try {
      await navigator.share({ files: [made.file], title: made.name });
      setSaid("");
    } catch (e) {
      // Closing the share menu is not a fault.
      if ((e as { name?: string }).name !== "AbortError") setSaid("This device would not share the file.");
    }
  };
  const copy = async (): Promise<void> => {
    setSaid((await copyText(made.paste ?? "")) ? "Copied. Paste it into Google Sheets or Excel." : "This device would not copy it.");
  };
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="t-body text-on-surface">
        <span className="break-all font-semibold">{made.name}</span> is ready. Look in your downloads.
      </p>
      <p className="t-body text-on-surface-muted">
        Nothing there? Some phone apps block downloads. {canShare(made.file) || made.paste ? "Try this instead, or open" : "Open"} the app
        in a web browser and download it there.
      </p>
      {(canShare(made.file) || made.paste) && (
        <div className="flex flex-wrap gap-3">
          {canShare(made.file) && <Button onClick={() => void share()}>Share or save the file</Button>}
          {made.paste && <Button onClick={() => void copy()}>Copy the table</Button>}
        </div>
      )}
      {said && (
        <p role="status" className="t-body text-on-surface">
          {said}
        </p>
      )}
    </div>
  );
}

export function DownloadSheet({ choices, open, onClose }: { choices: Download[]; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (open) {
      setAt(0);
      setMade(null);
    }
  }, [open]);
  const choice = choices[at] ?? choices[0]!;
  const [busy, setBusy] = useState<Kind | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const run = async (kind: Kind) => {
    setBusy(kind);
    try {
      const tables = choice.tables();
      const file =
        kind === "xlsx"
          ? makeFile(
              `${choice.fileName}.xlsx`,
              toXlsx(tables) as BlobPart,
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              toPaste(tables),
            )
          : kind === "pdf"
            ? makeFile(
                `${choice.fileName}.pdf`,
                toPdf(choice.heading ?? choice.title, choice.subtitle ?? "", (choice.pdfTables ?? choice.tables)()) as BlobPart,
                "application/pdf",
              )
            : makeFile(`${choice.fileName}.csv`, toCsv(tables[0]!), "text/csv", toPaste(tables));
      setMade(file);
      startDownload(file);
    } catch {
      toast("The file could not be made. Try again.");
    } finally {
      setBusy(null);
    }
  };
  // A CSV holds one table only.
  const kinds = open && choice.tables().length > 1 ? KINDS.filter((k) => k.kind !== "csv") : KINDS;
  return (
    <Sheet title="Download" open={open} onClose={onClose}>
      {made ? (
        <>
          <FileMade made={made} />
          <div className="mt-4 flex flex-wrap gap-3">
            <Button look="main" onClick={onClose}>
              Done
            </Button>
            <Button onClick={() => setMade(null)}>Choose another kind</Button>
          </div>
        </>
      ) : (
        <>
          {choices.length > 1 ? (
            <div
              className="mb-3 flex rounded-control border border-outline-variant bg-surface-muted p-0.5"
              role="group"
              aria-label="What to download"
            >
              {choices.map((c, i) => (
                <button
                  key={c.title}
                  type="button"
                  aria-pressed={i === at}
                  onClick={() => setAt(i)}
                  className={`min-h-11 flex-1 rounded-sm px-2 ${i === at ? "t-label bg-surface text-on-surface" : "t-body-sm text-on-surface-muted"}`}
                >
                  {c.title}
                </button>
              ))}
            </div>
          ) : (
            <p className="t-body mb-2 text-on-surface-muted">{choice.title}</p>
          )}
          <ul className="divide-y divide-outline">
            {kinds.map((k) => (
              <li key={k.kind}>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void run(k.kind)}
                  className="flex min-h-14 w-full flex-col items-start justify-center py-2 text-left"
                >
                  <span className="t-title text-on-surface">{busy === k.kind ? "Making the file…" : k.name}</span>
                  <span className="t-body text-on-surface-muted">{k.note}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
