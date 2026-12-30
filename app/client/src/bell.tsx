// The bell in every header (SPEC U57). It stands alone, because the shared page
// header in design.tsx carries it: that file must not pull in a whole screen.
import { useQuery } from "@tanstack/react-query";
import { Bell as BellIcon } from "lucide-react";
import { api } from "./api";

/** What the list of messages (screens/Messages.tsx) listens for. */
export const MESSAGES_OPEN = "nivi:messages";
/** Opens the list of messages over the page somebody is on. */
export const openMessages = (): void => {
  window.dispatchEvent(new Event(MESSAGES_OPEN));
};
export const useHistory = () => useQuery({ queryKey: ["messages"], queryFn: () => api.getMessages({}) }).data?.history ?? [];

/** At the end of every page's header on a computer, and of Home's on a phone,
 *  where the others have no room: there the list stands under More (U57). */
export function Bell({ onPhone = false }: { onPhone?: boolean }) {
  const unread = useHistory().filter((m) => m.isNew).length;
  return (
    <button
      type="button"
      onClick={openMessages}
      aria-label={unread > 0 ? `Messages, ${unread} new` : "Messages"}
      className={`relative size-11 shrink-0 place-items-center rounded-control text-on-surface-muted hover:bg-surface-subtle hover:text-on-surface ${onPhone ? "grid" : "hidden min-[900px]:grid"}`}
    >
      <BellIcon size={20} aria-hidden />
      {unread > 0 && (
        <span
          aria-hidden
          className="absolute top-1 right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-error px-1 text-[11px] font-bold text-white"
        >
          {unread}
        </span>
      )}
    </button>
  );
}
