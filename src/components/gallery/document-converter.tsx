"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  ConvertError,
  FORMATS,
  SAMPLE_MARKDOWN,
  documentStats,
  makeZip,
  pastedFileName,
  readDocument,
  writeDocument,
  type Block,
  type DocFormat,
  type DocImage,
  type DocModel,
  type Inline,
  type OcrPaths,
  type TextRun,
  type WriteResult,
} from "./document-converter-engine";

export type { DocFormat, DocModel } from "./document-converter-engine";

export interface ConvertedFile {
  /** Name of the file that was dropped. */
  source: string;
  from: DocFormat;
  to: DocFormat;
  fileName: string;
  blob: Blob;
}

export interface DocumentConverterProps {
  title?: string;
  /** Output formats to offer, in order. */
  formats?: DocFormat[];
  defaultFormat?: DocFormat;
  defaultPageSize?: "a4" | "letter";
  /** Optional cap per file. Leave empty for no limit. */
  maxFileMB?: number;
  /** Accept several files at once. */
  multiple?: boolean;
  /** Show the "Try a sample" buttons. */
  samples?: boolean;
  /** Text to load on first render, as if it was pasted (Markdown, HTML or plain text). */
  initialText?: string;
  initialTextName?: string;
  /** Override where pdf.js loads its worker script from. */
  pdfWorkerSrc?: string;
  /** Override where pdf.js loads font tables (cmaps/, standard_fonts/) from. */
  pdfAssetsUrl?: string;
  /**
   * Some PDFs store Bangla text with the wrong letters; it is then read from the page image with
   * Tesseract, loaded from jsDelivr. Pass paths to self-host it, or false to turn it off.
   */
  pdfOcr?: false | OcrPaths;
  /** Called after every download. */
  onConvert?: (file: ConvertedFile) => void;
  className?: string;
}

const ALL_FORMATS: DocFormat[] = ["pdf", "docx", "md", "html", "txt", "csv"];
const ACCEPT =
  ".pdf,.docx,.md,.markdown,.mdown,.mkd,.html,.htm,.xhtml,.txt,.text,.csv,.tsv,.json,.xml,.log,.zip,.png,.jpg,.jpeg,.gif,.webp,.svg,application/pdf,text/*";
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const MAX_PREVIEW_BLOCKS = 250;
const MAX_PREVIEW_CHARS = 120_000;

const BADGE: Record<DocFormat, string> = {
  pdf: "bg-rose-500/12 text-rose-700 ring-rose-500/30 dark:text-rose-300",
  docx: "bg-sky-500/12 text-sky-700 ring-sky-500/30 dark:text-sky-300",
  md: "bg-violet-500/12 text-violet-700 ring-violet-500/30 dark:text-violet-300",
  html: "bg-amber-500/12 text-amber-700 ring-amber-500/30 dark:text-amber-300",
  txt: "bg-zinc-500/12 text-zinc-700 ring-zinc-500/30 dark:text-zinc-300",
  csv: "bg-emerald-500/12 text-emerald-700 ring-emerald-500/30 dark:text-emerald-300",
};

type Status = "reading" | "ready" | "password" | "error";

interface Entry {
  id: string;
  file: File;
  status: Status;
  progress: { done: number; total: number; label?: string } | null;
  password?: string;
  wrongPassword?: boolean;
  model?: DocModel;
  error?: string;
  outputs: Record<string, WriteResult & { url?: string }>;
  writeError?: string;
}

function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

function guessFormat(name: string): DocFormat | null {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (["md", "markdown", "mdown", "mkd", "zip"].includes(ext)) return "md";
  if (["html", "htm", "xhtml"].includes(ext)) return "html";
  if (["csv", "tsv"].includes(ext)) return "csv";
  return ext ? "txt" : null;
}

const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

function summary(model: DocModel) {
  const s = documentStats(model);
  const parts = [
    model.pages ? plural(model.pages, "page") : null,
    s.headings ? plural(s.headings, "heading") : null,
    s.tables ? plural(s.tables, "table") : null,
    s.images ? plural(s.images, "image") : null,
    s.lists ? plural(s.lists, "list") : null,
    plural(s.words, "word"),
  ];
  return parts.filter(Boolean).join(" · ");
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Object URLs for preview images, created once per picture. */
const imageUrls = new WeakMap<DocImage, string>();
function imageUrl(image: DocImage) {
  let url = imageUrls.get(image);
  if (!url) {
    url = URL.createObjectURL(new Blob([image.data], { type: image.mime }));
    imageUrls.set(image, url);
  }
  return url;
}

function forEachImage(blocks: Block[], visit: (image: DocImage) => void) {
  for (const b of blocks) {
    if (b.t === "image") visit(b.image);
    else if (b.t === "quote") forEachImage(b.blocks, visit);
    else if (b.t === "list") b.items.forEach((item) => forEachImage(item.blocks, visit));
  }
}

function releaseEntry(entry: Entry) {
  for (const output of Object.values(entry.outputs)) if (output.url) URL.revokeObjectURL(output.url);
  if (entry.model) {
    forEachImage(entry.model.blocks, (image) => {
      const url = imageUrls.get(image);
      if (url) URL.revokeObjectURL(url);
      imageUrls.delete(image);
    });
  }
}

const previewHref = (href: string) => (/^(https?:|mailto:|#)/i.test(href) ? href : undefined);

function RunView({ run }: { run: TextRun }) {
  let node: ReactNode = run.text;
  if (run.code) node = <code className="rounded bg-zinc-100 px-1 py-px font-mono text-[0.88em] dark:bg-zinc-800">{node}</code>;
  if (run.i) node = <em>{node}</em>;
  if (run.b) node = <strong className="font-semibold">{node}</strong>;
  if (run.s) node = <s>{node}</s>;
  const href = run.href ? previewHref(run.href) : undefined;
  if (href) {
    node = (
      <a href={href} target="_blank" rel="noreferrer noopener" className="text-indigo-600 underline underline-offset-2 dark:text-indigo-400">
        {node}
      </a>
    );
  }
  return node;
}

function InlineView({ inlines }: { inlines: Inline[] }) {
  return inlines.map((x, k) => (x.t === "br" ? <br key={k} /> : <RunView key={k} run={x} />));
}

const HEADING_CLASS = [
  "text-2xl font-bold tracking-tight",
  "text-xl font-bold tracking-tight",
  "text-lg font-semibold",
  "text-base font-semibold",
  "text-sm font-semibold",
  "text-sm font-semibold text-zinc-600 dark:text-zinc-300",
];

function BlockView({ block }: { block: Block }): ReactNode {
  switch (block.t) {
    case "heading": {
      const Tag = `h${Math.min(6, block.level + 2)}` as "h3";
      return (
        <Tag className={cn(HEADING_CLASS[block.level - 1], "mt-5 mb-2 first:mt-0")}>
          <InlineView inlines={block.content} />
        </Tag>
      );
    }
    case "para":
      return (
        <p className="my-2.5 leading-relaxed">
          <InlineView inlines={block.content} />
        </p>
      );
    case "list": {
      const items = block.items.map((item, k) => (
        <li key={k} className={cn("my-1 pl-1", item.checked !== undefined && "list-none")}>
          {item.checked !== undefined && (
            <span aria-label={item.checked ? "Done" : "Not done"} className="mr-1.5 font-mono text-xs">
              {item.checked ? "☑" : "☐"}
            </span>
          )}
          {item.blocks.map((b, n) =>
            b.t === "para" ? (
              <span key={n} className={cn(n > 0 && "mt-1 block")}>
                <InlineView inlines={b.content} />
              </span>
            ) : (
              <BlockView key={n} block={b} />
            ),
          )}
        </li>
      ));
      return block.ordered ? (
        <ol start={block.start} className="my-2.5 list-decimal pl-6 marker:text-zinc-400">
          {items}
        </ol>
      ) : (
        <ul className="my-2.5 list-disc pl-6 marker:text-zinc-400">{items}</ul>
      );
    }
    case "code":
      return (
        <pre className="my-3 overflow-x-auto rounded-lg bg-zinc-100 p-3 font-mono text-xs leading-relaxed dark:bg-zinc-800/80">
          <code>{block.text}</code>
        </pre>
      );
    case "quote":
      return (
        <blockquote className="my-3 border-l-4 border-zinc-300 pl-3.5 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300">
          {block.blocks.map((b, n) => (
            <BlockView key={n} block={b} />
          ))}
        </blockquote>
      );
    case "table":
      return (
        <div className="my-3 overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-700">
          <table className="w-full border-collapse text-left text-xs">
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r} className={cn(block.header && r === 0 && "bg-zinc-100 font-semibold dark:bg-zinc-800")}>
                  {row.map((cell, c) => {
                    const Cell = block.header && r === 0 ? "th" : "td";
                    return (
                      <Cell
                        key={c}
                        scope={Cell === "th" ? "col" : undefined}
                        style={{ textAlign: block.align[c] ?? undefined }}
                        className="border-t border-zinc-200 px-2.5 py-1.5 align-top first:border-l-0 dark:border-zinc-700 [&+&]:border-l"
                      >
                        <InlineView inlines={cell} />
                      </Cell>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "image":
      return (
        // eslint-disable-next-line @next/next/no-img-element -- local object URL, not a remote asset
        <img
          src={imageUrl(block.image)}
          alt={block.image.alt}
          width={block.image.width}
          height={block.image.height}
          className="my-3 h-auto max-w-full rounded-md"
          style={{ width: block.image.widthPt ? Math.min(block.image.widthPt * 1.33, block.image.width) : undefined }}
        />
      );
    case "rule":
      return <hr className="my-4 border-zinc-200 dark:border-zinc-700" />;
    case "pagebreak":
      return (
        <div role="separator" aria-label="Page break" className="my-4 flex items-center gap-2 text-[10px] tracking-wider text-zinc-400 uppercase">
          <span className="h-px flex-1 border-t border-dashed border-zinc-300 dark:border-zinc-700" />
          page break
          <span className="h-px flex-1 border-t border-dashed border-zinc-300 dark:border-zinc-700" />
        </div>
      );
  }
}

function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cn("size-4 motion-safe:animate-spin", className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function FormatBadge({ format, name }: { format: DocFormat | null; name: string }) {
  const ext = (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "file").slice(0, 4).toUpperCase();
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid h-10 w-9 shrink-0 place-items-end justify-center rounded-md pb-1.5 font-mono text-[9px] font-bold ring-1 ring-inset",
        format ? BADGE[format] : BADGE.txt,
      )}
    >
      {ext}
    </span>
  );
}

let idCounter = 0;
const nextId = () => `file-${++idCounter}-${Date.now().toString(36)}`;

function initialEntries(text?: string, name?: string): Entry[] {
  if (!text) return [];
  const fileName = name ?? pastedFileName(text);
  return [{ id: "initial", file: new File([text], fileName, { type: "text/plain" }), status: "reading", progress: null, outputs: {} }];
}

export function DocumentConverter({
  title = "Document Converter",
  formats = ALL_FORMATS,
  defaultFormat,
  defaultPageSize = "a4",
  maxFileMB,
  multiple = true,
  samples = true,
  initialText,
  initialTextName,
  pdfWorkerSrc,
  pdfAssetsUrl,
  pdfOcr,
  onConvert,
  className,
}: DocumentConverterProps) {
  const uid = useId();
  const offered = formats.length ? formats : ALL_FORMATS;
  const [format, setFormat] = useState<DocFormat>(defaultFormat && offered.includes(defaultFormat) ? defaultFormat : offered[0]);
  const [pageSize, setPageSize] = useState<"a4" | "letter">(defaultPageSize);
  const [mdImages, setMdImages] = useState<"files" | "embed" | "none">("files");
  const [entries, setEntries] = useState<Entry[]>(() => initialEntries(initialText, initialTextName));
  const [assets, setAssets] = useState<Map<string, File>>(() => new Map());
  const [dragOver, setDragOver] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [previewId, setPreviewId] = useState<string | null>(initialText ? "initial" : null);
  const [previewTab, setPreviewTab] = useState<"document" | "output">("document");
  const [busy, setBusy] = useState<Set<string>>(() => new Set());
  const [announce, setAnnounce] = useState("");
  const [sampleBusy, setSampleBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const started = useRef(new Set<string>());
  const controllers = useRef(new Map<string, AbortController>());
  const pending = useRef(new Map<string, Promise<WriteResult & { url?: string }>>());
  const entriesRef = useRef(entries);
  const onConvertRef = useRef(onConvert);
  const assetsRef = useRef(assets);
  useEffect(() => {
    entriesRef.current = entries;
    onConvertRef.current = onConvert;
    assetsRef.current = assets;
  });
  useEffect(() => {
    const running = controllers.current;
    const begun = started.current;
    return () => {
      for (const [id, controller] of running) {
        controller.abort();
        begun.delete(id);
      }
      running.clear();
      entriesRef.current.forEach(releaseEntry);
    };
  }, []);

  const update = useCallback((id: string, patch: (entry: Entry) => Partial<Entry>) => {
    setEntries((list) => list.map((e) => (e.id === id ? { ...e, ...patch(e) } : e)));
  }, []);

  // Read queued files one at a time so huge files don't all sit in memory at once.
  useEffect(() => {
    if ([...controllers.current.keys()].length) return;
    const next = entries.find((e) => e.status === "reading" && !started.current.has(e.id));
    if (!next) return;
    started.current.add(next.id);
    const controller = new AbortController();
    controllers.current.set(next.id, controller);
    let lastPaint = 0;
    const run = async () => {
      try {
        const model = await readDocument(next.file, next.file.name, {
          password: next.password,
          signal: controller.signal,
          assets: new Map([...assetsRef.current].map(([k, v]) => [k, v as Blob])),
          pdf: { workerSrc: pdfWorkerSrc, assetsUrl: pdfAssetsUrl, ocr: pdfOcr },
          onProgress: (done, total, label) => {
            const now = performance.now();
            if (now - lastPaint < 80 && done < total) return;
            lastPaint = now;
            update(next.id, () => ({ progress: { done, total, label } }));
          },
        });
        if (controller.signal.aborted) return;
        update(next.id, () => ({ status: "ready", model, progress: null, error: undefined, wrongPassword: false, outputs: {} }));
        setAnnounce(`${next.file.name} is ready. ${summary(model)}.`);
        setPreviewId((current) => current ?? next.id);
      } catch (error) {
        const e = error instanceof ConvertError ? error : null;
        if (e?.code === "cancelled" || controller.signal.aborted) return;
        if (e?.code === "password" || e?.code === "wrong-password") {
          update(next.id, () => ({ status: "password", progress: null, wrongPassword: e.code === "wrong-password" }));
          setAnnounce(`${next.file.name} needs a password.`);
          return;
        }
        const message = e?.message ?? `Something went wrong while reading this file${error instanceof Error ? ` (${error.message})` : ""}.`;
        update(next.id, () => ({ status: "error", progress: null, error: message }));
        setAnnounce(`${next.file.name}: ${message}`);
      } finally {
        if (controllers.current.get(next.id) === controller) controllers.current.delete(next.id);
        // Let the effect pick the next file.
        setEntries((list) => [...list]);
      }
    };
    void run();
  }, [entries, pdfAssetsUrl, pdfOcr, pdfWorkerSrc, update]);

  const addFiles = useCallback(
    (files: File[]) => {
      if (!files.length) return;
      const images = files.filter((f) => IMAGE_FILE.test(f.name) || f.type.startsWith("image/"));
      const docs = files.filter((f) => !images.includes(f));
      if (images.length) {
        setAssets((current) => {
          const next = new Map(current);
          for (const img of images) next.set(img.name.toLowerCase(), img);
          return next;
        });
        // Re-read Markdown and HTML files so their pictures are picked up.
        setEntries((list) =>
          list.map((e) => {
            const kind = guessFormat(e.file.name);
            if ((kind !== "md" && kind !== "html") || e.status === "reading") return e;
            started.current.delete(e.id);
            releaseEntry(e);
            return { ...e, status: "reading", progress: null, model: undefined, outputs: {} };
          }),
        );
        if (!docs.length) setAnnounce(`${plural(images.length, "image")} added for Markdown and HTML files.`);
      }
      const chosen = multiple ? docs : docs.slice(0, 1);
      if (!chosen.length) return;
      const fresh: Entry[] = chosen.map((file) => {
        const tooBig = maxFileMB !== undefined && file.size > maxFileMB * 1024 * 1024;
        return {
          id: nextId(),
          file,
          status: tooBig ? "error" : "reading",
          error: tooBig ? `This file is ${formatBytes(file.size)}, over the ${maxFileMB} MB limit.` : undefined,
          progress: null,
          outputs: {},
        };
      });
      setEntries((list) => {
        if (multiple) return [...list, ...fresh];
        list.forEach(releaseEntry);
        for (const controller of controllers.current.values()) controller.abort();
        controllers.current.clear();
        return fresh;
      });
      if (!multiple) setPreviewId(fresh[0].id);
      setAnnounce(`Reading ${chosen.map((f) => f.name).join(", ")}…`);
    },
    [maxFileMB, multiple],
  );

  const remove = (id: string) => {
    controllers.current.get(id)?.abort();
    controllers.current.delete(id);
    setEntries((list) => {
      const gone = list.find((e) => e.id === id);
      if (gone) releaseEntry(gone);
      return list.filter((e) => e.id !== id);
    });
    setPreviewId((current) => (current === id ? null : current));
  };

  const optionKey = `${format}|${pageSize}|${mdImages}`;

  /** Writes (or reuses) the chosen format for one file. */
  const produce = useCallback(
    async (entry: Entry): Promise<(WriteResult & { url?: string }) | null> => {
      if (!entry.model) return null;
      const cached = entry.outputs[optionKey];
      if (cached) return cached;
      const pendingKey = `${entry.id}|${optionKey}`;
      let job = pending.current.get(pendingKey);
      if (!job) {
        job = writeDocument(entry.model, format, {
          pageSize,
          images: mdImages,
          baseName: entry.file.name.replace(/\.[^.]+$/, "") || "document",
        }).then((result) => (format === "pdf" ? { ...result, url: URL.createObjectURL(result.blob) } : result));
        pending.current.set(pendingKey, job);
      }
      try {
        const result = await job;
        update(entry.id, (e) => ({ outputs: { ...e.outputs, [optionKey]: result }, writeError: undefined }));
        return result;
      } catch (error) {
        const message = error instanceof Error ? error.message : "This file could not be converted.";
        update(entry.id, () => ({ writeError: message }));
        return null;
      } finally {
        pending.current.delete(pendingKey);
      }
    },
    [format, mdImages, optionKey, pageSize, update],
  );

  const download = async (entry: Entry) => {
    setBusy((s) => new Set(s).add(entry.id));
    const result = await produce(entry);
    setBusy((s) => {
      const next = new Set(s);
      next.delete(entry.id);
      return next;
    });
    if (!result || !entry.model) return;
    save(result.blob, result.fileName);
    setAnnounce(`Saved ${result.fileName}.`);
    onConvertRef.current?.({ source: entry.file.name, from: entry.model.source, to: format, fileName: result.fileName, blob: result.blob });
  };

  const downloadAll = async () => {
    const ready = entries.filter((e) => e.status === "ready");
    setBusy((s) => new Set(s).add("all"));
    const files: { name: string; data: Uint8Array<ArrayBuffer>; store: boolean }[] = [];
    const used = new Set<string>();
    for (const entry of ready) {
      const result = await produce(entry);
      if (!result) continue;
      let name = result.fileName;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = result.fileName.replace(/(\.[^.]+)?$/, ` (${n})$1`);
      used.add(name.toLowerCase());
      files.push({ name, data: new Uint8Array(await result.blob.arrayBuffer()), store: /\.(pdf|docx|zip)$/i.test(name) });
      onConvertRef.current?.({ source: entry.file.name, from: entry.model!.source, to: format, fileName: name, blob: result.blob });
    }
    setBusy((s) => {
      const next = new Set(s);
      next.delete("all");
      return next;
    });
    if (!files.length) return;
    save(await makeZip(files), `converted-${FORMATS[format].ext}.zip`);
    setAnnounce(`Saved ${plural(files.length, "file")} in one zip.`);
  };

  const preview = entries.find((e) => e.id === previewId && e.status === "ready") ?? null;
  const previewOutput = preview?.outputs[optionKey];

  // Prepare the output for the open preview tab.
  useEffect(() => {
    if (previewTab !== "output" || !preview || preview.outputs[optionKey] || preview.writeError) return;
    void produce(preview);
  }, [optionKey, preview, previewTab, produce]);

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragOver(false);
    addFiles(Array.from(event.dataTransfer.files ?? []));
  };
  const onPaste = (event: ClipboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("textarea, input")) return;
    const files = Array.from(event.clipboardData.files);
    if (files.length) {
      event.preventDefault();
      addFiles(files);
    }
  };

  const addPasted = () => {
    if (!pasteText.trim()) return;
    addFiles([new File([pasteText], pastedFileName(pasteText), { type: "text/plain" })]);
    setPasteText("");
    setPasteOpen(false);
  };

  const loadSample = async (kind: "md" | "pdf" | "docx") => {
    const source = new File([SAMPLE_MARKDOWN], "field-notes.md", { type: "text/markdown" });
    if (kind === "md") {
      addFiles([source]);
      return;
    }
    setSampleBusy(true);
    try {
      const model = await readDocument(source, source.name);
      const result = await writeDocument(model, kind, { pageSize, baseName: "field-notes" });
      addFiles([new File([result.blob], result.fileName, { type: result.blob.type })]);
    } finally {
      setSampleBusy(false);
    }
  };

  const copyOutput = async () => {
    if (!previewOutput?.text) return;
    try {
      await navigator.clipboard.writeText(previewOutput.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setAnnounce("Copy was blocked by the browser.");
    }
  };

  const readyCount = entries.filter((e) => e.status === "ready").length;
  const ext = FORMATS[format].ext;
  const chip = (selected: boolean) =>
    cn(
      "flex cursor-pointer flex-col items-start rounded-xl border px-3 py-2 text-left transition peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500 peer-focus-visible:ring-offset-2 dark:peer-focus-visible:ring-offset-zinc-950",
      selected
        ? "border-indigo-600 bg-indigo-600 text-white shadow-sm shadow-indigo-600/30 dark:border-indigo-500 dark:bg-indigo-500"
        : "border-zinc-300 bg-white text-zinc-800 hover:border-indigo-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-indigo-400",
    );
  const segment = (selected: boolean) =>
    cn(
      "rounded-md px-2.5 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
      selected ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-50" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
    );
  const smallButton =
    "inline-flex items-center gap-1.5 rounded-full border border-zinc-300 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 active:scale-95 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500";

  return (
    <section
      aria-labelledby={`${uid}-title`}
      onPaste={onPaste}
      className={cn(
        "@container w-full max-w-4xl rounded-3xl border border-zinc-200 bg-zinc-50 p-4 text-zinc-900 shadow-xl shadow-black/5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${uid}-title`} className="text-lg font-semibold tracking-tight">
          {title}
        </h2>
        <p className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          <svg className="size-3.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 10V8a6 6 0 1 1 12 0v2m-13 0h14v10H5z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          </svg>
          Files never leave your device
        </p>
      </div>

      <input
        ref={fileRef}
        id={`${uid}-file`}
        type="file"
        multiple={multiple}
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          addFiles(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />

      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={cn(
          "mt-4 flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition",
          entries.length ? "min-h-0" : "min-h-52",
          dragOver ? "border-indigo-500 bg-indigo-500/10" : "border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-900",
        )}
      >
        <span aria-hidden="true" className="grid size-11 place-items-center rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
          <svg className="size-6" viewBox="0 0 24 24" fill="none">
            <path
              d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zm0 0v5h5M9.5 14.5l2.5-2.5 2.5 2.5M12 12v6"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <div>
          <p className="font-semibold">Drop {multiple ? "files" : "a file"} here</p>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            PDF, Word (.docx), Markdown, HTML, TXT or CSV ·{" "}
            {maxFileMB === undefined ? (
              <span className="font-medium text-emerald-700 dark:text-emerald-400">no size limit</span>
            ) : (
              `up to ${maxFileMB} MB each`
            )}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 active:scale-95 dark:focus-visible:ring-offset-zinc-900"
          >
            Choose {multiple ? "files" : "a file"}
          </button>
          <button
            type="button"
            aria-expanded={pasteOpen}
            aria-controls={`${uid}-paste`}
            onClick={() => setPasteOpen((open) => !open)}
            className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 active:scale-95 dark:border-zinc-700 dark:text-zinc-200"
          >
            Paste text
          </button>
        </div>
        {samples && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <span>Try a sample:</span>
            {(["md", "pdf", "docx"] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                disabled={sampleBusy}
                onClick={() => void loadSample(kind)}
                className="rounded-full px-2 py-0.5 font-semibold text-indigo-600 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50 dark:text-indigo-400"
              >
                {kind === "md" ? "Markdown" : kind === "pdf" ? "PDF" : "Word"}
              </button>
            ))}
          </div>
        )}
      </div>

      {pasteOpen && (
        <div id={`${uid}-paste`} className="mt-3 rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
          <label htmlFor={`${uid}-paste-text`} className="text-xs font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
            Paste Markdown, HTML or plain text
          </label>
          <textarea
            id={`${uid}-paste-text`}
            value={pasteText}
            onChange={(event) => setPasteText(event.target.value)}
            rows={6}
            placeholder={"# My notes\n\n- point one\n- point two"}
            className="mt-2 block w-full resize-y rounded-xl border border-zinc-300 bg-zinc-50 p-3 font-mono text-xs leading-relaxed outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-zinc-700 dark:bg-zinc-950"
          />
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setPasteOpen(false)} className={smallButton}>
              Cancel
            </button>
            <button
              type="button"
              onClick={addPasted}
              disabled={!pasteText.trim()}
              className="rounded-full bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-50 dark:focus-visible:ring-offset-zinc-900"
            >
              Add text
            </button>
          </div>
        </div>
      )}

      <fieldset className="mt-5">
        <legend className="text-xs font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">Convert to</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 @sm:grid-cols-3 @2xl:grid-cols-6">
          {offered.map((f) => (
            <label key={f} className="relative">
              <input
                type="radio"
                name={`${uid}-format`}
                value={f}
                checked={format === f}
                onChange={() => setFormat(f)}
                className="peer sr-only"
              />
              <span className={chip(format === f)}>
                <span className="text-sm font-semibold">{FORMATS[f].label}</span>
                <span className={cn("font-mono text-[11px]", format === f ? "text-indigo-100" : "text-zinc-500 dark:text-zinc-400")}>
                  .{FORMATS[f].ext}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {(format === "pdf" || format === "docx" || format === "md" || format === "csv") && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-600 dark:text-zinc-300">
          {(format === "pdf" || format === "docx") && (
            <div role="group" aria-label="Page size" className="flex items-center gap-2">
              <span className="font-medium">Page size</span>
              <span className="flex rounded-lg bg-zinc-200/70 p-0.5 dark:bg-zinc-800">
                {(["a4", "letter"] as const).map((size) => (
                  <button key={size} type="button" aria-pressed={pageSize === size} onClick={() => setPageSize(size)} className={segment(pageSize === size)}>
                    {size === "a4" ? "A4" : "Letter"}
                  </button>
                ))}
              </span>
            </div>
          )}
          {format === "md" && (
            <div role="group" aria-label="Pictures in Markdown" className="flex flex-wrap items-center gap-2">
              <span className="font-medium">Pictures</span>
              <span className="flex flex-wrap rounded-lg bg-zinc-200/70 p-0.5 dark:bg-zinc-800">
                {(
                  [
                    ["files", "Image files (.zip)"],
                    ["embed", "Inside the .md"],
                    ["none", "Leave out"],
                  ] as const
                ).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={mdImages === value} onClick={() => setMdImages(value)} className={segment(mdImages === value)}>
                    {label}
                  </button>
                ))}
              </span>
            </div>
          )}
          {format === "csv" && <p>Every table becomes a CSV file (several tables come in one zip).</p>}
        </div>
      )}

      {entries.length > 0 && (
        <ul aria-label="Files" className="mt-5 flex flex-col gap-2">
          {entries.map((entry) => {
            const kind = entry.model?.source ?? guessFormat(entry.file.name);
            const pct = entry.progress ? Math.round((entry.progress.done / Math.max(1, entry.progress.total)) * 100) : null;
            const isBusy = busy.has(entry.id);
            const output = entry.outputs[optionKey];
            return (
              <li
                key={entry.id}
                className={cn(
                  "rounded-2xl border bg-white p-3 transition dark:bg-zinc-900",
                  previewId === entry.id && entry.status === "ready" ? "border-indigo-400 dark:border-indigo-500/70" : "border-zinc-200 dark:border-zinc-800",
                )}
              >
                {/* On narrow screens the buttons wrap to their own line instead of squeezing the name. */}
                <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                  <FormatBadge format={kind} name={entry.file.name} />
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate text-sm font-semibold" title={entry.file.name}>
                      {entry.file.name}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      {formatBytes(entry.file.size)}
                      {entry.status === "ready" && entry.model && <> · {summary(entry.model)}</>}
                      {entry.status === "reading" && (
                        <>
                          {" · "}
                          {entry.progress
                            ? (entry.progress.label ?? `Reading page ${entry.progress.done.toLocaleString("en-US")} of ${entry.progress.total.toLocaleString("en-US")}…`)
                            : "Reading…"}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="ml-auto flex shrink-0 items-center gap-1.5">
                    {entry.status === "ready" && (
                      <>
                        <button
                          type="button"
                          onClick={() => setPreviewId(entry.id)}
                          aria-pressed={previewId === entry.id}
                          className={smallButton}
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => void download(entry)}
                          disabled={isBusy}
                          aria-label={`Download ${entry.file.name} as ${FORMATS[format].label}`}
                          className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 active:scale-95 disabled:opacity-70 dark:focus-visible:ring-offset-zinc-900"
                        >
                          {isBusy ? (
                            <Spinner className="size-3.5" />
                          ) : (
                            <svg className="size-3.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          )}
                          .{format === "md" && mdImages === "files" && entry.model && documentStats(entry.model).images ? "zip" : output?.fileName.split(".").pop() ?? ext}
                        </button>
                      </>
                    )}
                    {entry.status === "reading" && (
                      <button type="button" onClick={() => remove(entry.id)} className={smallButton}>
                        Cancel
                      </button>
                    )}
                    {entry.status !== "reading" && (
                      <button
                        type="button"
                        onClick={() => remove(entry.id)}
                        aria-label={`Remove ${entry.file.name}`}
                        className="grid size-7 place-items-center rounded-full text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                      >
                        <svg className="size-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>

                {entry.status === "reading" && (
                  <div
                    role="progressbar"
                    aria-label={`Reading ${entry.file.name}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={pct ?? undefined}
                    aria-valuetext={entry.progress?.label}
                    className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
                  >
                    <div
                      className={cn("h-full rounded-full bg-indigo-500 transition-[width] duration-300", pct === null && "w-1/3 motion-safe:animate-pulse")}
                      style={pct === null ? undefined : { width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                )}

                {entry.status === "password" && (
                  <form
                    className="mt-2.5 flex flex-wrap items-center gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const value = new FormData(event.currentTarget).get("password");
                      started.current.delete(entry.id);
                      update(entry.id, () => ({ status: "reading", password: String(value ?? ""), wrongPassword: false }));
                    }}
                  >
                    <label htmlFor={`${uid}-${entry.id}-pw`} className="text-xs font-medium text-amber-700 dark:text-amber-300">
                      {entry.wrongPassword ? "Wrong password. Try again:" : "This PDF is locked. Password:"}
                    </label>
                    <input
                      id={`${uid}-${entry.id}-pw`}
                      name="password"
                      type="password"
                      autoComplete="off"
                      // After a wrong try the field comes back; put the cursor in it again.
                      autoFocus={entry.wrongPassword}
                      aria-invalid={entry.wrongPassword || undefined}
                      className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-zinc-700 dark:bg-zinc-950"
                    />
                    <button type="submit" className="rounded-full bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:bg-zinc-100 dark:text-zinc-900">
                      Unlock
                    </button>
                  </form>
                )}

                {entry.status === "error" && (
                  <p role="alert" className="mt-2 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-700 dark:text-rose-300">
                    {entry.error}
                  </p>
                )}
                {entry.writeError && (
                  <p role="alert" className="mt-2 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-700 dark:text-rose-300">
                    {entry.writeError}
                  </p>
                )}
                {entry.status === "ready" && entry.model && entry.model.warnings.length > 0 && (
                  <details className="mt-2 text-xs text-amber-800 dark:text-amber-300">
                    <summary className="cursor-pointer rounded font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                      {plural(entry.model.warnings.length, "note")} about this file
                    </summary>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5">
                      {entry.model.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {assets.size > 0 && (
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          {plural(assets.size, "picture")} attached for Markdown and HTML files.
        </p>
      )}

      {readyCount > 1 && (
        <div className="mt-3 flex justify-end">
          <button type="button" onClick={() => void downloadAll()} disabled={busy.has("all")} className={smallButton}>
            {busy.has("all") && <Spinner className="size-3.5" />}
            Download all as {FORMATS[format].label} (.zip)
          </button>
        </div>
      )}

      {preview?.model && (
        <div className="mt-5 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
            <div role="tablist" aria-label="Preview" className="flex rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
              {(
                [
                  ["document", "What was read"],
                  ["output", `${FORMATS[format].label} output`],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  id={`${uid}-tab-${tab}`}
                  type="button"
                  role="tab"
                  aria-selected={previewTab === tab}
                  aria-controls={`${uid}-panel`}
                  onClick={() => setPreviewTab(tab)}
                  className={segment(previewTab === tab)}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="min-w-0 truncate text-xs text-zinc-500 dark:text-zinc-400">{preview.file.name}</p>
          </div>
          <div
            id={`${uid}-panel`}
            role="tabpanel"
            aria-labelledby={`${uid}-tab-${previewTab}`}
            tabIndex={0}
            className="max-h-[30rem] overflow-auto p-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-inset"
          >
            {previewTab === "document" ? (
              <div className="min-w-0 break-words">
                {preview.model.blocks.length === 0 && <p className="text-zinc-500">No text was found in this file.</p>}
                {preview.model.blocks.slice(0, MAX_PREVIEW_BLOCKS).map((block, n) => (
                  <BlockView key={n} block={block} />
                ))}
                {preview.model.blocks.length > MAX_PREVIEW_BLOCKS && (
                  <p className="mt-4 rounded-lg bg-zinc-100 px-3 py-2 text-xs text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                    Showing the first {MAX_PREVIEW_BLOCKS} of {preview.model.blocks.length.toLocaleString("en-US")} parts. The download has everything.
                  </p>
                )}
              </div>
            ) : preview.writeError ? (
              <p className="text-rose-700 dark:text-rose-300">{preview.writeError}</p>
            ) : !previewOutput ? (
              <p role="status" className="flex items-center gap-2 text-zinc-500 dark:text-zinc-400">
                <Spinner className="text-indigo-500" /> Making the {FORMATS[format].label} file…
              </p>
            ) : previewOutput.url ? (
              <iframe title={`PDF preview of ${preview.file.name}`} src={previewOutput.url} className="h-[26rem] w-full rounded-lg border border-zinc-200 dark:border-zinc-700" />
            ) : previewOutput.text !== undefined ? (
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {previewOutput.fileName} · {formatBytes(previewOutput.blob.size)}
                  </p>
                  <button type="button" onClick={() => void copyOutput()} className={smallButton}>
                    {copied ? "Copied" : "Copy text"}
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-lg bg-zinc-50 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap dark:bg-zinc-950">
                  {previewOutput.text.length > MAX_PREVIEW_CHARS ? `${previewOutput.text.slice(0, MAX_PREVIEW_CHARS)}\n…` : previewOutput.text}
                </pre>
              </div>
            ) : (
              <p className="text-zinc-600 dark:text-zinc-300">
                {previewOutput.fileName} is ready ({formatBytes(previewOutput.blob.size)}). Word files can’t be shown in the browser; the “What was read” tab shows what is inside.
              </p>
            )}
          </div>
        </div>
      )}

      <p aria-live="polite" className="sr-only">
        {announce}
      </p>
    </section>
  );
}
