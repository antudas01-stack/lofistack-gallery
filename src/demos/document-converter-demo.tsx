"use client";

import { useState, type ReactNode } from "react";
import { DocumentConverter, type ConvertedFile, type DocFormat } from "@/components/gallery/document-converter";
import { Segmented, Toggle } from "@/components/site/controls";
import { PlaygroundShell, StateTile } from "@/components/site/playground-shell";

const LIMITS = ["None", "10 MB", "50 MB"] as const;
const PAGE_SIZES = ["A4", "Letter"] as const;

const REPORT_MD = `# Weekly report

Sales went **up 12%** this week. Full numbers are on the [dashboard](https://example.com).

## To do
- [x] Send the invoices
- [ ] Call the paper supplier

| Item | Qty | Price |
| --- | ---: | ---: |
| Paper | 10 | 1,200 |
| Ink | 2 | 900 |
`;

const NOTES_TXT = `Meeting notes

We agreed to move the launch to Monday.
Rahim will send the price list by Friday.

Next meeting: Sunday at 4 PM.`;

const MD_AND_PDF: DocFormat[] = ["md", "pdf"];

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function DocumentConverterPlayground() {
  const [limit, setLimit] = useState<(typeof LIMITS)[number]>("None");
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>("A4");
  const [multiple, setMultiple] = useState(true);
  const [samples, setSamples] = useState(true);
  const [last, setLast] = useState<ConvertedFile | null>(null);

  return (
    <PlaygroundShell
      stage={
        <div className="flex w-full max-w-4xl min-w-0 flex-col gap-3">
          <DocumentConverter
            key={pageSize}
            maxFileMB={limit === "None" ? undefined : Number.parseInt(limit, 10)}
            defaultPageSize={pageSize === "A4" ? "a4" : "letter"}
            multiple={multiple}
            samples={samples}
            onConvert={setLast}
          />
          <p className="truncate font-mono text-[11px] text-fg-muted">
            {last
              ? `onConvert → ${last.source} (${last.from}) → ${last.fileName} · ${formatSize(last.blob.size)}`
              : "onConvert → nothing downloaded yet"}
          </p>
        </div>
      }
      controls={
        <>
          <Segmented label="Size limit per file" options={LIMITS} value={limit} onChange={setLimit} />
          <Segmented label="Page size for PDF and Word" options={PAGE_SIZES} value={pageSize} onChange={setPageSize} />
          <Toggle label="Several files at once" checked={multiple} onChange={setMultiple} />
          <Toggle label="Show sample buttons" checked={samples} onChange={setSamples} />
          <p className="text-xs leading-relaxed text-fg-muted">
            Everything runs in the browser. Nothing is uploaded, so with{" "}
            <span className="font-medium text-fg">None</span> the only limit is the memory of the device.
          </p>
          <p className="text-xs leading-relaxed text-fg-muted">
            Try <span className="font-medium text-fg">PDF</span> in the sample row, then convert it to{" "}
            <span className="font-medium text-fg">Markdown</span>: headings, lists, the table and links come back.
          </p>
        </>
      }
    />
  );
}

/** Renders the component at a fixed design width, scaled down to fit small tiles. */
function Mini({
  width,
  height,
  scale,
  children,
}: {
  width: number;
  height: number;
  scale: number;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden" style={{ width: width * scale, height: height * scale }}>
      <div className="origin-top-left" style={{ width, transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

const TILE = { width: 860, scale: 0.5 };

export function DocumentConverterStates() {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <StateTile label="Empty: drop, choose or paste">
        <Mini {...TILE} height={480}>
          <DocumentConverter />
        </Mini>
      </StateTile>
      <StateTile label="Only Markdown and PDF, one file, 10 MB limit">
        <Mini {...TILE} height={450}>
          <DocumentConverter formats={MD_AND_PDF} defaultFormat="md" multiple={false} maxFileMB={10} samples={false} />
        </Mini>
      </StateTile>
      <StateTile label="Pasted Markdown, ready to turn into a PDF">
        <Mini {...TILE} height={944}>
          <DocumentConverter initialText={REPORT_MD} initialTextName="weekly-report.md" />
        </Mini>
      </StateTile>
      <StateTile label="Plain text to Word">
        <Mini {...TILE} height={764}>
          <DocumentConverter initialText={NOTES_TXT} initialTextName="meeting-notes.txt" defaultFormat="docx" samples={false} />
        </Mini>
      </StateTile>
    </div>
  );
}

export function DocumentConverterCard() {
  return (
    <div className="overflow-hidden" style={{ width: 860 * 0.36, height: 400 * 0.36 }}>
      <div className="origin-top-left" style={{ width: 860, transform: "scale(0.36)" }}>
        <DocumentConverter />
      </div>
    </div>
  );
}
