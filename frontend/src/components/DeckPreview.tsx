import { useMemo, useState } from "react";
import { FileText, FileType2 } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/* ---------- helpers ---------- */
function guessExt(url?: string | null): "pdf" | "ppt" | "pptx" | "unknown" {
  if (!url) return "unknown";
  const m = /\.(pdf|pptx?|PDF|PPTX?)(?=([?#]|$))/.exec(url);
  if (!m) return "unknown";
  const ext = m[1].toLowerCase();
  return ext === "pdf" ? "pdf" : ext === "ppt" ? "ppt" : "pptx";
}

const looksPublic = (u?: string | null) =>
  !!u &&
  /^https?:\/\//i.test(u) &&
  !/(^https?:\/\/(localhost|127\.0\.0\.1)|^https?:\/\/(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.))/i.test(u);

function officeEmbedSrc(u: string) {
  return `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(u)}`;
}

function docsEmbedSrc(u: string) {
  return `https://docs.google.com/gview?embedded=1&url=${encodeURIComponent(u)}`;
}

function drawerPdfSrc(u: string) {
  return `${u.replace(/#.*$/, "")}#zoom=page-width`;
}

function buildOnePagePdfSrc(u: string, page: number) {
  const clean = u.replace(/#.*$/, "");
  return `${clean}#page=${Math.max(1, page)}&toolbar=0&navpanes=0&scrollbar=0&view=FitH`;
}

/* ---------- component ---------- */
export function DeckPreview({
  url,
  companyName,
}: {
  url: string | null | undefined;
  companyName?: string | null;
}) {
  const [miniPage, setMiniPage] = useState(1);
  const [totalPages] = useState<number | null>(null);

  if (!url) {
    return (
      <div className="rounded-2xl border border-dashed border-border/50 bg-muted/10 flex flex-col items-center justify-center py-12 gap-3 text-center">
        <FileText className="h-10 w-10 text-muted-foreground/40" />
        <p className="text-sm text-muted-foreground">No deck uploaded yet</p>
      </div>
    );
  }

  const ext = guessExt(url);
  const isPdf = ext === "pdf";
  const isPpt = ext === "ppt" || ext === "pptx";
  const canOffice = isPpt && looksPublic(url);
  const baseName = companyName ? `${companyName} – Pitch Deck` : "Pitch Deck";

  const officeUrl = useMemo(() => (canOffice ? officeEmbedSrc(url) : null), [canOffice, url]);
  const docsUrl = useMemo(() => (canOffice ? docsEmbedSrc(url) : null), [canOffice, url]);

  const PreviewContent = () => {
    if (isPdf) {
      return (
        <iframe
          key={`mini-${miniPage}`}
          src={buildOnePagePdfSrc(url, miniPage)}
          title="Pitch Deck Preview"
          className="w-full h-full border-0 pointer-events-none"
        />
      );
    }
    if (canOffice) {
      return (
        <iframe
          src={officeUrl!}
          title="Pitch Deck"
          className="w-full h-full border-0 pointer-events-none"
          allowFullScreen
          loading="lazy"
          onError={(e) => { (e.currentTarget as HTMLIFrameElement).src = docsUrl!; }}
        />
      );
    }
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-3">
        <FileType2 className="h-12 w-12 text-muted-foreground/50" />
        <p className="text-sm text-muted-foreground">{baseName}</p>
        <p className="text-xs text-muted-foreground/60 uppercase tracking-wide">{ext === "unknown" ? "FILE" : ext}</p>
      </div>
    );
  };

  return (
    <Sheet>
      {/* Clickable preview card */}
      <SheetTrigger asChild>
        <div
          className="relative rounded-2xl overflow-hidden border border-border/40 bg-[#0d2016] cursor-pointer group"
          style={{ aspectRatio: "16/9" }}
        >
          {/* iframe preview — non-interactive, just visual */}
          <div className="absolute inset-0">
            <PreviewContent />
          </div>

          {/* Subtle hover overlay */}
          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors duration-200" />

          {/* Page indicator bottom-right */}
          <div className="absolute bottom-3 right-3 text-[11px] font-medium px-2 py-0.5 rounded bg-black/50 text-white/80 backdrop-blur-sm">
            {miniPage}{totalPages ? ` / ${totalPages}` : ""}
          </div>

          {/* Prev/Next page dots for PDF */}
          {isPdf && (
            <div className="absolute bottom-3 left-3 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
              <button
                className="h-6 px-2 rounded text-[10px] bg-black/60 text-white/80 hover:bg-black/80 transition-colors"
                onClick={(e) => { e.stopPropagation(); setMiniPage(p => Math.max(1, p - 1)); }}
              >
                ‹
              </button>
              <button
                className="h-6 px-2 rounded text-[10px] bg-black/60 text-white/80 hover:bg-black/80 transition-colors"
                onClick={(e) => { e.stopPropagation(); setMiniPage(p => p + 1); }}
              >
                ›
              </button>
            </div>
          )}
        </div>
      </SheetTrigger>

      {/* Full viewer */}
      <SheetContent side="right" className="max-w-none sm:max-w-none w-[min(1100px,95vw)] p-0">
        <SheetHeader className="p-4 border-b">
          <SheetTitle>{baseName}</SheetTitle>
        </SheetHeader>
        <div className="h-[calc(100vh-4rem)]">
          {isPdf ? (
            <iframe src={drawerPdfSrc(url)} className="w-full h-full" title="Pitch Deck" />
          ) : isPpt && canOffice ? (
            <iframe
              src={officeUrl!}
              className="w-full h-full"
              allowFullScreen
              loading="lazy"
              onError={(e) => { (e.currentTarget as HTMLIFrameElement).src = docsUrl!; }}
            />
          ) : (
            <div className="h-full flex items-center justify-center">
              <FileText className="h-12 w-12 text-muted-foreground mb-3" />
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
