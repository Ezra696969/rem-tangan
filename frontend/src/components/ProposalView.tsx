"use client";
import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { AgentProposal, Citation } from "@/lib/types";
import { Note } from "./ui";

/** Isi halaman dengan kutipan AI disorot, supaya bisa dicek langsung dalam konteksnya. */
function HighlightedPage({ text, quote }: { text: string; quote: string }) {
  const pattern = quote.trim().split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  const match = new RegExp(pattern, "i").exec(text);
  if (!match) return <>{text}</>;
  const end = match.index + match[0].length;
  return (
    <>
      {text.slice(0, match.index)}
      <mark className="rounded-[3px] bg-mark px-1 font-medium text-ink">{match[0]}</mark>
      {text.slice(end)}
    </>
  );
}

function CitationItem({ citation }: { citation: Citation }) {
  const [open, setOpen] = useState(false);
  const title = citation.title ?? "Halaman contoh";
  return (
    <li className="py-3 first:pt-1 last:pb-0">
      <blockquote className="break-words text-[14px] font-medium leading-6 text-ink">“{citation.quote}”</blockquote>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[13px] text-ink-2">
        <span className="min-w-0 break-words">
          {title}
          {citation.age_days != null && `, ${citation.age_days === 0 ? "hari ini" : `${citation.age_days} hari lalu`}`}
        </span>
        {citation.page_text && (
          <button
            type="button"
            onClick={() => setOpen(v => !v)}
            aria-expanded={open}
            aria-label={`${open ? "Tutup" : "Lihat"} halaman ${title}`}
            className="font-semibold text-ink underline decoration-[1.5px] decoration-ink-3 underline-offset-4 hover:decoration-ink hover:text-ink-hover"
          >
            {open ? "Tutup" : "Lihat halaman"}
          </button>
        )}
      </p>
      {open && citation.page_text && (
        <div className="mt-2.5 whitespace-pre-wrap break-words rounded-lg border border-line bg-surface-tint px-4 py-3 text-[13px] leading-5 text-ink-2">
          <HighlightedPage text={citation.page_text} quote={citation.quote} />
        </div>
      )}
    </li>
  );
}

/** Alasan dari AI beserta kutipan pendukungnya. */
export default function ProposalView({ proposal }: { proposal: AgentProposal }) {
  return (
    <div>
      <p className="mt-2 max-w-[65ch] break-words text-[14.5px] leading-6 text-ink">{proposal.reasoning}</p>
      {proposal.run_mode === "local-demo" && (
        <Note tone="bad" icon={<TriangleAlert className="h-4 w-4" />} className="mt-4">
          Hasil ini dibuat tanpa AI (mode cadangan berbasis kata kunci), jadi lebih mudah keliru. Periksa kutipannya baik-baik.
        </Note>
      )}
      {proposal.downgrade_reason && (
        <p className="mt-2.5 max-w-[65ch] break-words rounded-md border border-line bg-surface-tint px-3 py-2 text-[13px] text-ink-2">
          {proposal.downgrade_reason}
        </p>
      )}
      {proposal.citations.length > 0 && (
        <div className="mt-5 border-t border-line-subtle pt-4">
          <p className="text-[13px] font-semibold text-ink-2">Kutipan bukti</p>
          <ul aria-label="Kutipan bukti" className="mt-2 divide-y divide-line-subtle">
            {proposal.citations.map((c, i) => <CitationItem key={`${c.doc_id}-${i}`} citation={c} />)}
          </ul>
        </div>
      )}
    </div>
  );
}
