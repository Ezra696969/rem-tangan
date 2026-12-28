"use client";
import { useState } from "react";
import type { AgentProposal, Citation } from "@/lib/types";
import { Button, Note } from "./ui";

/** Isi halaman dengan kutipan AI disorot, supaya bisa dicek langsung di konteksnya. */
function HighlightedPage({ text, quote }: { text: string; quote: string }) {
  const pattern = quote.trim().split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  const match = new RegExp(pattern, "i").exec(text);
  if (!match) return <>{text}</>;
  const end = match.index + match[0].length;
  return (
    <>
      {text.slice(0, match.index)}
      <mark className="rounded-[4px] bg-mark px-[3px] text-ink">{match[0]}</mark>
      {text.slice(end)}
    </>
  );
}

function CitationItem({ citation }: { citation: Citation }) {
  const [open, setOpen] = useState(false);
  const title = citation.title ?? "Halaman contoh";
  return (
    <li className="py-3">
      <blockquote className="break-words text-ink">“{citation.quote}”</blockquote>
      <div className="flex flex-wrap items-center gap-x-3.5 text-[13.5px] text-ink-2">
        <span className="min-w-0 break-words">{title}{citation.age_days != null && `, ${citation.age_days === 0 ? "hari ini" : `${citation.age_days} hari lalu`}`}</span>
        {citation.page_text && (
          <Button variant="link" size="sm" onClick={() => setOpen(v => !v)} aria-expanded={open} aria-label={`${open ? "Tutup" : "Lihat"} halaman ${title}`} className="min-h-8 text-[13.5px]">
            {open ? "Tutup" : "Lihat halaman"}
          </Button>
        )}
      </div>
      {open && citation.page_text && (
        <div className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-surface-tint px-4 py-3.5 text-[13.5px] text-ink-2">
          <HighlightedPage text={citation.page_text} quote={citation.quote} />
        </div>
      )}
    </li>
  );
}

/** Alasan yang ditulis AI apa adanya, dan kutipan pendukungnya. */
export default function ProposalView({ proposal }: { proposal: AgentProposal }) {
  return (
    <>
      <p className="mt-2 max-w-[62ch] break-words text-ink">{proposal.reasoning}</p>
      {proposal.run_mode === "local-demo" && <Note tone="bad" className="mt-4">AI tidak dipakai di sini. Hasilnya dari pencarian kata kunci, jadi lebih mudah keliru.</Note>}
      {proposal.downgrade_reason && <p className="mt-2 max-w-[62ch] break-words text-[13.5px] text-ink-2">{proposal.downgrade_reason}</p>}
      {proposal.citations.length > 0 && (
        <ul aria-label="Kutipan bukti" className="mt-4 divide-y divide-line-subtle">{proposal.citations.map((c, i) => <CitationItem key={`${c.doc_id}-${i}`} citation={c} />)}</ul>
      )}
    </>
  );
}
