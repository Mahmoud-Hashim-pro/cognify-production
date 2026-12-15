import { useState } from 'react';
import { AlertTriangle, ChevronDown } from 'lucide-react';

/**
 * Nocturne advisory strip — the one shape every warning and disclaimer uses.
 * A hairline row inside the section frame, a small faint icon, one short line,
 * and the full legal text behind a Details toggle. Never bold, never a loud
 * colour, never a block standing alone in the middle of a page.
 */
export function NocturneAdvisory({
  summary,
  details,
  isAr,
  defaultOpen = false,
}: {
  summary: string;
  details?: string;
  isAr: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const body = details || summary;
  const hasMore = Boolean(details) && details !== summary;

  return (
    <aside
      role="note"
      className="border-y border-[#232327] py-3 my-3 text-start"
      aria-label={isAr ? 'ملاحظة' : 'Note'}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#6E6E75]" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-normal leading-relaxed text-[#A7A7AD] break-words [overflow-wrap:anywhere] [hyphens:auto]">
            {summary}
          </p>
          {open && hasMore && (
            <p className="mt-2 text-[13px] font-normal leading-relaxed text-[#6E6E75] break-words [overflow-wrap:anywhere] [hyphens:auto]">
              {details}
            </p>
          )}
          {hasMore && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-normal text-[#C9A227] hover:text-[#E4C766] transition-colors cursor-pointer"
            >
              <span>{open ? (isAr ? 'أقل' : 'Less') : isAr ? 'التفاصيل' : 'Details'}</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

export default NocturneAdvisory;
