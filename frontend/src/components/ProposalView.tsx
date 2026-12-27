"use client";
import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { AgentProposal, Citation } from "@/lib/types";
import { destinationLabel, verdictLabel, verdictTone } from "@/lib/format";
import { Note, Status } from "./ui";

/** Isi halaman dengan kutipan AI disorot, supaya bisa dicek langsung di konteksnya. */
function HighlightedPage({ text, quote }: { text: string; quote: string }) {
  const pattern = quote.trim().split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  const match = new RegExp(pattern, "i").exec(text);
  if (!match) return <>{text}</>;
  const end = match.index + match[0].length;
  return (
    <>
      {text.slice(0, match.index)}
      <mark className="rounded-[4px] bg-mark px-1 font-medium text-ink">{match[0]}</mark>
      {text.slice(end)}
    </>
  );
}

function CitationItem({ citation }: { citation: Citation }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="py-3 first:pt-1 last:pb-0">
      <blockquote className="break-words text-[13.5px] font-medium text-ink">“{citation.quote}”</blockquote>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[12.5px] text-ink-3">
        <span className="min-w-0 break-words">{citation.title ?? "Halaman contoh"}, <span className="font-mono">{citation.doc_id}</span>{citation.age_days != null && `, umur ${citation.age_days} hari`}</span>
        {citation.page_text && (
          <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} aria-label={`${open ? "Tutup" : "Buka"} halaman ${citation.doc_id}`}
            className="font-semibold text-accent underline decoration-accent-line underline-offset-4 hover:decoration-accent">
            {open ? "Tutup halaman" : "Buka halaman"}
          </button>
        )}
      </p>
      {open && citation.page_text && (
        <div className="mt-2.5 whitespace-pre-wrap break-words rounded-xl bg-surface-tint p-3.5 text-[12.5px] leading-5 text-ink-2">
          <HighlightedPage text={citation.page_text} quote={citation.quote} />
        </div>
      )}
    </li>
  );
}

const AUTHOR: Record<string, string> = { gemini: "Alasan AI", "local-demo": "Alasan mode cadangan, tanpa AI", seed: "Catatan data awal" };

/** Satu usulan: tujuan uang, penilaian, alasan, dan kutipan pendukungnya. */
export default function ProposalView({ proposal }: { proposal: AgentProposal }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h3 className="break-all font-mono text-[17px] font-bold leading-6 text-ink">{proposal.destination}</h3>
        <Status tone={verdictTone[proposal.verdict]}>{verdictLabel[proposal.verdict]}</Status>
      </div>
      <p className="mt-1 break-words text-[13px] text-ink-2">{destinationLabel[proposal.destination_type]}{proposal.holder_name && ` atas nama ${proposal.holder_name}`}</p>
      <p className="mt-4 text-[12.5px] font-medium text-ink-3">{AUTHOR[proposal.run_mode] ?? "Alasan"}</p>
      <p className="mt-1 max-w-[70ch] break-words text-[14px] leading-[21px] text-ink">{proposal.reasoning}</p>
      {proposal.downgrade_reason && <Note tone="hold" icon={<TriangleAlert className="h-4 w-4" />} className="mt-4">{proposal.downgrade_reason}</Note>}
      {proposal.citations.length > 0 && (
        <>
          <p className="mt-5 text-[12.5px] font-medium text-ink-3">Kutipan pendukung</p>
          <ul className="mt-1.5 divide-y divide-line-subtle">{proposal.citations.map((c, i) => <CitationItem key={`${c.doc_id}-${i}`} citation={c} />)}</ul>
        </>
      )}
    </div>
  );
}
