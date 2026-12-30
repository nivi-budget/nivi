import { Copy } from "lucide-react";
import { useState } from "react";
import { copyText } from "./download";
import { CHAT_REQUESTS } from "./muse-help";
import { Button } from "./ui";

/** The same thing without this page: a message to paste in the Muse chat, with the files attached. */
export function MuseInstead({ what }: { what: keyof typeof CHAT_REQUESTS }) {
  const [state, setState] = useState("");
  const text = CHAT_REQUESTS[what];
  return (
    <details className="rounded-control border border-outline-variant bg-surface px-4 py-2">
      <summary className="t-label flex min-h-9 cursor-pointer items-center text-primary">Do it in the Muse chat instead</summary>
      <p className="t-body-sm mt-1 text-on-surface-muted">Copy this message, paste it in your Muse chat and attach the files to it.</p>
      <p className="t-body-sm mt-2 rounded-control bg-surface-subtle px-3 py-2 whitespace-pre-line text-on-surface">{text}</p>
      <div className="mt-2 mb-1 flex items-center gap-3">
        <Button
          onClick={() =>
            void copyText(text).then((ok) => setState(ok ? "Copied." : "Copying is blocked here. Select the text and copy it."))
          }
        >
          <Copy size={16} aria-hidden /> Copy the message
        </Button>
        <span role="status" className="t-body-sm text-on-surface-muted">
          {state}
        </span>
      </div>
    </details>
  );
}
