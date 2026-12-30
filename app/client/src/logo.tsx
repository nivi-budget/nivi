/** The mark of Nivi: an N of what came in, what went out and, in gold, what is
 *  left. It has its own tile, so it looks the same on every ground. The same
 *  drawing is in index.html (the page's icon) and docs/logo.svg. */
export function Logo({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" aria-hidden="true" className="shrink-0">
      <rect width="96" height="96" rx="22" fill="#0F6B4F" />
      <path d="M26 72V25L54.5 58.5" fill="none" stroke="#FFFFFF" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M70 72V52" stroke="#F2B33D" strokeWidth="12" strokeLinecap="round" />
    </svg>
  );
}
