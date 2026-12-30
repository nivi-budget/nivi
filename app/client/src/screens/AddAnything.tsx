// "Add": an account, a thing or a debt, from Accounts and from the net worth
// report (C133), and the notice while example accounts are still counted (U48).
import { Link2, PenLine, RefreshCw, Upload } from "lucide-react";
import { useState } from "react";
import { api } from "../api";
import { useAct, useData } from "../data";
import { OutlineButton, PrimaryButton } from "../design";
import { isExampleAccount } from "../exampleplan";
import { useNav } from "../nav";
import { Button, Sheet } from "../ui";
import { AddByHandSheet, type AddMode } from "./AccountForms";

const BY_HAND: [AddMode, string, string][] = [
  [
    "account",
    "Add an account by hand",
    "A bank account, cash, a card, an investment or retirement account with no feed — just its balance and the date it is from.",
  ],
  ["thing", "Add something you own", "A house, a car, gold — anything with a value today."],
  ["loan", "Add money you owe", "A loan or mortgage kept by hand."],
];

export function AddAnything({
  open,
  onClose,
  look,
  looking = false,
}: {
  open: boolean;
  onClose: () => void;
  /** Asks the banks for accounts; only where the answer can be shown. */
  look?: () => void;
  looking?: boolean;
}) {
  const nav = useNav();
  const [mode, setMode] = useState<AddMode | null>(null);
  return (
    <>
      <Sheet title="Add" open={open} onClose={onClose}>
        <div className="flex flex-col gap-3">
          {look && (
            <div className="rounded-card border border-outline-variant bg-surface p-4">
              <span className="flex items-center gap-2.5">
                <span aria-hidden className="bg-cat-saving-bg text-cat-saving-fg flex h-8 w-8 items-center justify-center rounded-sm">
                  <Link2 size={17} />
                </span>
                <span className="t-title text-on-surface">Connect a bank</span>
              </span>
              <p className="t-body mt-2 text-on-surface-muted">
                Tell Muse in the chat: "Connect my bank". When it is done, tap the button. You then say here which accounts belong in the
                budget. The app never sees your bank password.
              </p>
              <PrimaryButton className="mt-3" onClick={look} disabled={looking}>
                <RefreshCw size={18} aria-hidden />
                {looking ? "Looking…" : "Look for my bank accounts"}
              </PrimaryButton>
            </div>
          )}
          {BY_HAND.map(([m, label, hint]) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                onClose();
                setMode(m);
              }}
              className="rounded-card border border-outline-variant bg-surface p-4 text-left transition-colors hover:bg-surface-subtle"
            >
              <span className="flex items-center gap-2.5">
                <span aria-hidden className="bg-cat-household-bg text-cat-household-fg flex h-8 w-8 items-center justify-center rounded-sm">
                  <PenLine size={17} />
                </span>
                <span className="t-title text-on-surface">{label}</span>
              </span>
              <span className="t-body mt-2 block text-on-surface-muted">{hint}</span>
            </button>
          ))}
          <div>
            <OutlineButton
              onClick={() => {
                onClose();
                nav.go({ page: "import" });
              }}
            >
              <Upload size={18} aria-hidden className="text-on-surface-muted" />
              Bring in a statement
            </OutlineButton>
          </div>
        </div>
      </Sheet>
      {mode && <AddByHandSheet mode={mode} open onClose={() => setMode(null)} />}
    </>
  );
}

/** While values of the example plan are counted, the page says so. */
export function ExampleAccounts() {
  const data = useData();
  const act = useAct();
  const [busy, setBusy] = useState(false);
  const n = data.accounts.filter(isExampleAccount).length;
  if (n === 0) return null;
  return (
    <div className="my-3 flex flex-wrap items-center justify-between gap-3 rounded-control border border-outline-variant bg-surface-subtle px-4 py-3">
      <p className="t-body min-w-0 flex-1 basis-64 text-on-surface">
        {n === 1 ? "One value here is an example" : `${n} values here are examples`} and counted in net worth. Change{" "}
        {n === 1 ? "it" : "them"} to yours under Accounts.
      </p>
      <Button
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void act(() => api.removeExampleAccounts({}), { toast: "The examples are gone. What you changed stays." }).then(() =>
            setBusy(false),
          );
        }}
      >
        Remove the examples
      </Button>
    </div>
  );
}
