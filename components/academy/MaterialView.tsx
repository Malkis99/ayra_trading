"use client";

import React from "react";
import { AlertTriangle, Check, CheckCircle2, ExternalLink, Info, ListOrdered, X } from "lucide-react";
import { useApp } from "@/lib/context";
import { formatDate, formatString } from "@/lib/i18n";
import type { Language } from "@/lib/i18n/types";
import { cn } from "@/components/ui";
import type { Block, ClaimKind, Material } from "@/lib/academy/registry";
import { Figure } from "./figures";

/** **term** → <strong>; nothing else is parsed (the materials are typed data, not markup). */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return <>{parts.map((p, i) => (i % 2 ? <strong key={i} className="font-semibold text-tx">{p}</strong> : <React.Fragment key={i}>{p}</React.Fragment>))}</>;
}

const CLAIM_TONE: Record<ClaimKind, string> = {
  fact: "border-success/40 text-success",
  method: "border-vi/50 text-vi",
  interpretation: "border-mu/50 text-mu",
  approach: "border-short/50 text-short",
};

/** Words of the material in one language, at a calm reading pace (≈ 180 words a minute): an estimate, shown as one. */
export function readingMinutes(m: Material, lang: Language): number {
  let words = 0;
  const count = (v: unknown) => {
    if (v && typeof v === "object" && "ru" in v && "en" in v) words += String((v as Record<Language, string>)[lang]).split(/\s+/).filter(Boolean).length;
    else if (Array.isArray(v)) v.forEach(count);
    else if (v && typeof v === "object") Object.values(v).forEach(count);
  };
  count(m);
  return Math.max(1, Math.round(words / 180));
}

/** Source id → its number in the material's list, so a claim can point at the exact source that backs it. */
const SourceNumbers = React.createContext<Map<string, { n: number; title: string }>>(new Map());

function SourceRefs({ ids }: { ids?: readonly string[] }) {
  const { dict } = useApp();
  const numbers = React.useContext(SourceNumbers);
  const refs = (ids ?? []).map((id) => ({ id, ...numbers.get(id) })).filter((r): r is { id: string; n: number; title: string } => r.n !== undefined);
  if (!refs.length) return null;
  return (
    <span className="ml-1 whitespace-nowrap" data-testid="academy-claim-sources">
      {refs.map((r) => (
        <a key={r.id} href={`#source-${r.id}`} title={r.title} aria-label={formatString(dict.academy.material.sourceRef, { n: r.n, title: r.title })}
          className="ml-0.5 align-super text-[11px] font-semibold text-vi hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">[{r.n}]</a>
      ))}
    </span>
  );
}

function BlockView({ block }: { block: Block }) {
  const { dict, lang } = useApp();
  const t = dict.academy.material;
  switch (block.kind) {
    case "p":
      return <p className="text-[15px] leading-relaxed text-tx/90"><Rich text={block.text[lang]} /></p>;
    case "definition":
      return (
        <div className="rounded-md border-l-2 border-vi bg-s2/50 px-3 py-2.5">
          <p className="text-sm font-semibold text-tx"><Rich text={block.term[lang]} /></p>
          <p className="mt-0.5 text-[14px] leading-relaxed text-tx/85"><Rich text={block.text[lang]} /></p>
        </div>
      );
    case "claim":
      return (
        <div className="space-y-1" data-claim={block.claim}>
          <span title={t.claimHint[block.claim]} className={cn("inline-flex items-center rounded-full border px-2 py-px text-[11px] font-semibold", CLAIM_TONE[block.claim])}>
            {t.claims[block.claim]}<span className="sr-only">: {t.claimHint[block.claim]}</span>
          </span>
          <p className="text-[15px] leading-relaxed text-tx/90"><Rich text={block.text[lang]} /><SourceRefs ids={block.sources} /></p>
        </div>
      );
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag className={cn("space-y-1.5 pl-5 text-[15px] leading-relaxed text-tx/90", block.ordered ? "list-decimal" : "list-disc marker:text-vi")}>
          {block.items.map((item, i) => <li key={i}><Rich text={item[lang]} /></li>)}
        </Tag>
      );
    }
    case "formula":
      return (
        <div className="overflow-x-auto rounded-md border border-line bg-field px-3 py-2.5">
          <p className="sr-only">{t.formula}</p>
          <p className="whitespace-nowrap font-mono text-[13px] text-tx">{block.text[lang]}</p>
          {block.note && <p className="mt-1 text-xs text-mu">{block.note[lang]}</p>}
        </div>
      );
    case "example":
      return (
        <div className="rounded-lg border border-line bg-s1 p-3 sm:p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-vi">{t.example}</p>
          <p className="mt-0.5 text-sm font-semibold text-tx">{block.title[lang]}</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-[14px] leading-relaxed text-tx/90 marker:text-mu">
            {block.steps.map((s, i) => <li key={i} className="tabular-nums"><Rich text={s[lang]} /></li>)}
          </ol>
          <p className="mt-2 flex gap-2 rounded-md bg-pri/20 px-3 py-2 text-[14px] leading-relaxed text-tx">
            <Check size={16} className="mt-0.5 shrink-0 text-vi" aria-hidden="true" /><span><span className="sr-only">{t.result}: </span><Rich text={block.result[lang]} /></span>
          </p>
        </div>
      );
    case "table":
      return (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[420px] border-collapse text-left text-[13px]">
            {block.caption && <caption className="px-3 pt-2 text-left text-xs text-mu">{block.caption[lang]}</caption>}
            <thead><tr className="bg-s2/70">{block.head.map((h, i) => <th key={i} scope="col" className="px-3 py-2 font-semibold text-mu">{h[lang]}</th>)}</tr></thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r} className="border-t border-line/70">
                  {row.map((cell, c) => c === 0
                    ? <th key={c} scope="row" className="px-3 py-2 align-top font-semibold text-tx">{cell[lang]}</th>
                    : <td key={c} className="px-3 py-2 align-top tabular-nums text-tx/90">{cell[lang]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "figure":
      return (
        <figure className="space-y-1.5">
          <div className="overflow-x-auto rounded-lg border border-line bg-field p-2 sm:p-3 [&_svg]:h-auto [&_svg]:w-full [&_svg]:min-w-[400px] [&_svg]:max-w-[560px]"><Figure id={block.figure} lang={lang} /></div>
          <figcaption className="text-xs text-mu">{block.caption[lang]}</figcaption>
        </figure>
      );
    case "callout": {
      const warn = block.tone === "warning";
      const Icon = warn ? AlertTriangle : Info;
      return (
        <p className={cn("flex gap-2 rounded-lg px-3 py-2.5 text-[14px] leading-relaxed", warn ? "bg-danger/10 text-tx" : "bg-s2/60 text-tx/90")}>
          <Icon size={16} className={cn("mt-0.5 shrink-0", warn ? "text-danger" : "text-vi")} aria-hidden="true" /><span><Rich text={block.text[lang]} /></span>
        </p>
      );
    }
    case "details":
      return (
        <details className="group rounded-lg border border-line bg-s1/60 px-3 py-2 open:pb-3">
          <summary className="cursor-pointer list-none text-sm font-semibold text-vi marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi [&::-webkit-details-marker]:hidden">
            <span aria-hidden="true" className="mr-1.5 inline-block transition-transform group-open:rotate-90">›</span>{block.summary[lang]}
          </summary>
          <div className="mt-2 space-y-2">{block.blocks.map((b, i) => <BlockView key={i} block={b} />)}</div>
        </details>
      );
  }
}

const EXTRA = ["mistakes", "takeaways", "sources"] as const;

/** The anchors of one material, for the side column (desktop) and the folded «Contents» (phone). */
function Toc({ material, compact }: { material: Material; compact?: boolean }) {
  const { dict, lang } = useApp();
  const t = dict.academy.material;
  const items = [...material.sections.map((s) => ({ id: s.id, label: s.title[lang] })), ...EXTRA.map((id) => ({ id, label: t[id] }))];
  const list = (
    <ol className="space-y-0.5 text-[13px]">
      {items.map((i) => (
        <li key={i.id}>
          <a href={`#${i.id}`} className="block rounded px-2 py-1.5 text-mu hover:bg-s2/60 hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">{i.label}</a>
        </li>
      ))}
    </ol>
  );
  if (compact) return (
    <details className="rounded-lg border border-line bg-s1 px-3 py-2 lg:hidden" data-testid="academy-toc-mobile">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-tx [&::-webkit-details-marker]:hidden"><ListOrdered size={16} className="text-vi" aria-hidden="true" />{t.contents}</summary>
      <div className="mt-2">{list}</div>
    </details>
  );
  return (
    <nav aria-label={t.onPage} className="sticky top-20 hidden max-h-[calc(100vh-6rem)] overflow-y-auto lg:block" data-testid="academy-toc">
      <p className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-mu">{t.onPage}</p>
      {list}
    </nav>
  );
}

export function MaterialMeta({ material }: { material: Material }) {
  const { dict, lang } = useApp();
  const t = dict.academy.material;
  const date = formatDate(lang, new Date(`${material.reviewedAt}T12:00:00Z`), { day: "2-digit", month: "2-digit", year: "numeric" });
  return (
    <p className="text-xs text-mu" data-testid="academy-material-meta">
      {formatString(t.meta, { version: material.version, date })} · {formatString(t.readingTime, { minutes: readingMinutes(material, lang) })}
    </p>
  );
}

export function MaterialView({ material, after }: { material: Material; after?: React.ReactNode }) {
  const { dict, lang } = useApp();
  const t = dict.academy.material;
  const date = (d: string) => formatDate(lang, new Date(`${d}T12:00:00Z`), { day: "2-digit", month: "2-digit", year: "numeric" });
  const heading = "scroll-mt-20 font-serif text-xl font-bold leading-tight text-tx";
  const numbers = React.useMemo(() => new Map(material.sources.map((s, i) => [s.id, { n: i + 1, title: s.title }])), [material]);

  return (
    <SourceNumbers.Provider value={numbers}>
    <div className="grid items-start gap-6 lg:grid-cols-[200px_minmax(0,1fr)]" data-testid="academy-material">
      <Toc material={material} />
      <div className="min-w-0 max-w-3xl space-y-6">
        <section className="rounded-lg border border-vi/30 bg-pri/10 p-3 sm:p-4" aria-labelledby="outcomes-title">
          <h2 id="outcomes-title" className="text-[11px] font-bold uppercase tracking-wider text-vi">{t.outcomes}</h2>
          <ul className="mt-1.5 space-y-1 text-[14px] text-tx">
            {material.outcomes.map((o, i) => <li key={i} className="flex gap-2"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-vi" aria-hidden="true" />{o[lang]}</li>)}
          </ul>
        </section>
        <Toc material={material} compact />

        {material.sections.map((s) => (
          <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`} className="scroll-mt-20 space-y-3">
            <h2 id={`${s.id}-title`} className={heading}>{s.title[lang]}</h2>
            {s.blocks.map((b, i) => <BlockView key={i} block={b} />)}
          </section>
        ))}

        <section id="mistakes" aria-labelledby="mistakes-title" className="scroll-mt-20 space-y-3">
          <h2 id="mistakes-title" className={heading}>{t.mistakes}</h2>
          <ul className="divide-y divide-line/70 rounded-lg border border-line bg-s1">
            {material.mistakes.map((m, i) => (
              <li key={i} className="grid gap-1.5 p-3 sm:grid-cols-2 sm:gap-4">
                <p className="flex gap-2 text-[14px] text-tx"><X size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />{m.mistake[lang]}</p>
                <p className="flex gap-2 text-[14px] text-tx/90"><Check size={16} className="mt-0.5 shrink-0 text-success" aria-hidden="true" /><span><span className="sr-only">{t.instead}: </span>{m.instead[lang]}</span></p>
              </li>
            ))}
          </ul>
        </section>

        <section id="takeaways" aria-labelledby="takeaways-title" className="scroll-mt-20 rounded-lg border border-vi/30 bg-pri/10 p-3 sm:p-4">
          <h2 id="takeaways-title" className="font-serif text-lg font-bold text-tx">{t.takeaways}</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] text-tx marker:text-vi">{material.takeaways.map((k, i) => <li key={i}>{k[lang]}</li>)}</ul>
        </section>

        <section id="sources" aria-labelledby="sources-title" className="scroll-mt-20 space-y-2">
          <h2 id="sources-title" className={heading}>{t.sources}</h2>
          {material.sources.length ? (
            <ol className="space-y-2 text-[13px]">
              {material.sources.map((s, i) => (
                <li key={s.id} id={`source-${s.id}`} className="flex scroll-mt-20 gap-2 rounded-md bg-s2/40 px-3 py-2 target:ring-2 target:ring-vi">
                  <span className="shrink-0 font-semibold tabular-nums text-vi">[{i + 1}]</span>
                  <div className="min-w-0">
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1 text-tx hover:text-vi hover:underline">
                    <span>{s.title}</span><ExternalLink size={12} className="mt-1 shrink-0" aria-hidden="true" />
                  </a>
                  <p className="text-xs text-mu">{s.publisher} · {formatString(t.checked, { date: date(s.checkedAt) })}</p>
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="text-[13px] text-mu">{t.sourcesNone}</p>}
        </section>

        <p className="text-xs text-mu">{t.disclaimer}</p>
        {after}
      </div>
    </div>
    </SourceNumbers.Provider>
  );
}
