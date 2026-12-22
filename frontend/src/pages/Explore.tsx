import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  X, Check, TrendingUp, Building2, MapPin, DollarSign,
  Sparkles, Globe2, Layers, Tag
} from "lucide-react";
import { investorDealService } from "@/services/investorDealService";
import { useAuth } from "@/contexts/AuthContext";
import { codeToName } from "@/lib/country_codes";
const Explore = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, roleTags } = useAuth();

  const isFounder = !!roleTags?.isFounder;
  const isAdmin = !!roleTags?.isAdmin;

  // restrict access to investors/connectors only
  if (!user || isFounder || isAdmin) {
    navigate("/deals");
    return null;
  }

  const [deals, setDeals] = useState<any[]>([]);
  const [index, setIndex] = useState(0);
  const [animating, setAnimating] = useState(false);
  const [direction, setDirection] = useState<"left" | "right" | null>(null);

  const current = deals[index];

  console.log("Current: ",current)

  // pitch deck viewer
  const [openDeck, setOpenDeck] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await investorDealService.getSwipeDeals(user.id);
        setDeals(res ?? []);
      } catch {
        toast({ title: "Error", description: "Failed to load deals", variant: "destructive" });
      }
    };
    if (user?.id) load();
  }, [user, toast]);

  const handleAdd = async () => {
    if (!current) return;
    setAnimating(true); setDirection("right");
    try {
      await investorDealService.addToMyDeals(user.id, current.id, "swipe_add");
      toast({ title: "Deal added", description: "Added to your pipeline" });
      setTimeout(() => { setIndex(p => p + 1); setAnimating(false); setDirection(null); }, 300);
    } catch {
      toast({ title: "Error", description: "Could not add to pipeline", variant: "destructive" });
      setAnimating(false); setDirection(null);
    }
  };

  const handleSkip = async () => {
    if (!current) return;
    setAnimating(true); setDirection("left");
    try { await investorDealService.skipDeal(user.id, current.id); } catch { }
    setTimeout(() => { setIndex(p => p + 1); setAnimating(false); setDirection(null); }, 300);
  };

  const prettifyStage = (raw?: string | null): string => {
    if (!raw) return "-";
    const key = String(raw).toLowerCase().replace(/_/g, " ").trim();

    const map: Record<string, string> = {
      idea_mvp: "Idea/MVP",
      pre_seed: "Pre Seed",
      seed: "Seed",
      series_a: "Series A",
      series_b: "Series B",
      series_c: "Series C",
      series_d: "Series D",
      series_e: "Series E",
    };

    if (map[key]) return map[key];
    // fallback: capitalize first letters (for unknown/other)
    return key
      .split(" ")
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join(" ");
  };

  const colorScore = (s?: number | null) =>
    s == null ? "text-muted-foreground" : s >= 80 ? "text-success" : s >= 60 ? "text-warning" : "text-destructive";

  // ---------- deck helpers ----------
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
  const officeEmbedSrc = (u: string) => `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(u)}`;
  const docsEmbedSrc = (u: string) => `https://docs.google.com/gview?embedded=1&url=${encodeURIComponent(u)}`;
  const drawerPdfSrc = (u: string) => `${u.replace(/#.*$/, "")}#zoom=page-width`;

  // Resolve deck URL from multiple possible shapes/keys
  const getDeckUrl = (d?: any): string | undefined => {
    if (!d) return undefined;
    return (
      d.pitch_deck_file_url ||
      d.pitchDeckFileUrl ||
      d.pitch_deck_url ||
      d.pitchDeckUrl ||
      d.deck_url ||
      d.deckUrl ||
      d?.pitch_deck?.file_url ||
      d?.pitchDeck?.fileUrl ||
      undefined
    );
  };

  // Normalize founder tags if present (supports snake/camel + string list)
  const getFounderTags = (d?: any): string[] => {
    const raw = d?.founder_tags ?? d?.founderTags ?? [];
    if (Array.isArray(raw)) return raw.filter(Boolean).map(String);
    if (typeof raw === "string") {
      return raw.replace(/[{}]/g, "").split(",").map(s => s.trim()).filter(Boolean);
    }
    return [];
  };

  const openDeckViewer = () => {
    const url = getDeckUrl(current);
    if (!url) {
      toast({ description: "No pitch deck available for this deal." });
      return;
    }
    setOpenDeck(true);
  };

  if (!current) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-muted/20">
        <Card className="max-w-md w-full mx-4">
          <CardContent className="py-12 text-center space-y-4">
            <Sparkles className="h-16 w-16 text-primary mx-auto" />
            <h2 className="text-2xl font-bold">You're all caught up!</h2>
            <p className="text-muted-foreground">No more recommendations for now.</p>
            <Button onClick={() => navigate("/deals")} className="mt-4">View My Deals</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const deckUrl = getDeckUrl(current);
  const founderTags = getFounderTags(current);

  // ----- Section 3 logic: "Other tags" as badges -----
  const productStatus: string | null =
    typeof current?.pre_post_product_label === "string"
      ? current.pre_post_product_label
      : current?.is_pre_product === true
        ? "Pre-product"
        : current?.is_pre_product === false
          ? "Post-product"
          : null;

  let revenueBadge: string | null = null;
  if (current?.annual_revenue_usd === "Pre-revenue") {
    revenueBadge = "Pre-revenue";
  } else if (current?.is_revenue_generating === true) {
    revenueBadge = "Revenue-generating";
  } else if (current?.is_revenue_generating === false) {
    revenueBadge = "Not revenue-generating";
  }

  const otherBadges = [
    ...(productStatus ? [productStatus] : []),
    ...(revenueBadge ? [revenueBadge] : []),
    ...founderTags
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted/20 py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-6">

        {/* Header */}
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-bold text-foreground">Explore Deals</h1>
          <p className="text-muted-foreground">Swipe through personalized startup matches</p>
          <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Sparkles className="h-4 w-4 text-primary" />
            <span>{deals.length - index} deals remaining</span>
          </div>
        </div>

        {/* Card */}
        <div className="relative flex items-center justify-center">
          <Card
            className={`w-full max-w-xl transition-all duration-300 shadow-2xl ${animating
                ? direction === "right"
                  ? "translate-x-[150%] rotate-12 opacity-0"
                  : "-translate-x-[150%] -rotate-12 opacity-0"
                : "translate-x-0 rotate-0 opacity-100"
              }`}
          >
            <CardContent className="p-8 space-y-6">

              {/* ===== Section 1: Company name + one-liner (left), AI score (right) ===== */}
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <div className="text-lg font-semibold truncate">
                      {current.startup_name ?? "—"}
                    </div>
                  </div>
                  {current.one_liner && (
                    <div className="mt-1 text-sm text-muted-foreground whitespace-pre-wrap break-words leading-relaxed">
                      {current.one_liner}
                    </div>
                  )}
                </div>

                <div className="shrink-0 text-right">
                  <div className={`text-2xl font-bold leading-none ${colorScore(current.ai_score)}`}>
                    {current.ai_score ?? "--"}
                  </div>
                  <div className="text-xs text-muted-foreground">AI Score</div>
                  {/* Recommended badge moved here */}
                  <div className="mt-2">
                    <Badge className="px-2.5 py-0.5 text-xs bg-badge-bg text-badge-text border-badge-text/35">
                      <Sparkles className="h-3 w-3 mr-1" />
                      Recommended
                    </Badge>
                  </div>
                </div>
              </div>

              {/* ===== Section 2: Sector, Country, Stage, Revenue ===== */}
              <div className="grid grid-cols-2 gap-4 pt-2">
                <div className="flex items-center gap-3">
                  <Building2 className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <div className="text-xs text-muted-foreground">Sector</div>
                    <div className="font-medium">{current.sector_name ?? "-"}</div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <Globe2 className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <div className="text-xs text-muted-foreground">Country</div>
                    <div className="font-medium">{codeToName.get(current.country) ?? "-"}</div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <TrendingUp className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <div className="text-xs text-muted-foreground">Stage</div>
                    <div className="font-medium">{prettifyStage(current.stage_label) ?? "-"}</div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <DollarSign className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <div className="text-xs text-muted-foreground">Revenue</div>
                    <div className="font-medium">{current.annual_revenue_usd ?? "-"}</div>
                  </div>
                </div>
              </div>

              {/* ===== Section 3: Other tags (badges) ===== */}
              {otherBadges.length > 0 && (
                <div className="pt-2">
                  <div className="text-xs text-muted-foreground mb-2">Status</div>
                  <div className="flex flex-wrap gap-2">
                    {otherBadges.map((t: string, i: number) => (
                      <Badge
                        key={`other-${i}`}
                        variant="outline"
                        className="bg-badge-bg text-badge-text border-badge-text/20"
                      >
                        <Tag className="h-3 w-3 mr-1" /> {t}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* ===== Section 4: Keywords (tags) ===== */}
              {current.tags?.length ? (
                <div className="pt-3">
                  <div className="text-xs text-muted-foreground mb-2">Keywords</div>
                  <div className="flex flex-wrap gap-2">
                    {current.tags.map((t: string, i: number) => (
                      <Badge key={`kw-${i}`} variant="secondary">
                        <Tag className="h-3 w-3 mr-1" /> {t}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Actions */}
              <div className="flex gap-4 pt-6">
                <Button
                  variant="outline"
                  size="lg"
                  className="flex-1 h-14 text-lg border-2 hover:bg-destructive/10 hover:text-destructive hover:border-destructive"
                  onClick={handleSkip}
                  disabled={animating}
                >
                  <X className="h-6 w-6 mr-2" />
                  Skip
                </Button>
                <Button
                  size="lg"
                  className="flex-1 h-14 text-lg"
                  onClick={handleAdd}
                  disabled={animating}
                >
                  <Check className="h-6 w-6 mr-2" />
                  Add
                </Button>
              </div>

              {/* View Pitch Deck */}
              <Sheet open={openDeck} onOpenChange={setOpenDeck}>
                <SheetTrigger asChild>
                  <Button
                    variant="link"
                    className="w-full"
                    onClick={(e) => {
                      e.preventDefault();
                      openDeckViewer();
                    }}
                  >
                    View Pitch Deck
                  </Button>
                </SheetTrigger>

                <SheetContent side="right" className="max-w-none sm:max-w-none w-[min(1100px,95vw)] p-0">
                  <SheetHeader className="p-4 border-b">
                    <SheetTitle>
                      {current.startup_name ? `${current.startup_name} – Pitch Deck` : "Pitch Deck"}
                    </SheetTitle>
                  </SheetHeader>

                  <div className="h-[calc(100vh-4rem)]">
                    {(() => {
                      const url = deckUrl;
                      if (!url) {
                        return (
                          <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                            No deck
                          </div>
                        );
                      }
                      const ext = guessExt(url);
                      const isPdf = ext === "pdf";
                      const isPpt = ext === "ppt" || ext === "pptx";
                      const canOffice = isPpt && looksPublic(url);

                      if (isPdf) {
                        return <iframe src={drawerPdfSrc(url)} className="w-full h-full" title="Pitch Deck" />;
                      }
                      if (isPpt && canOffice) {
                        const officeUrl = officeEmbedSrc(url);
                        const fallback = docsEmbedSrc(url);
                        return (
                          <iframe
                            src={officeUrl}
                            className="w-full h-full"
                            title="Pitch Deck"
                            allowFullScreen
                            loading="lazy"
                            onError={(e) => { (e.currentTarget as HTMLIFrameElement).src = fallback; }}
                          />
                        );
                      }
                      return (
                        <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                          We couldn't load the preview.
                        </div>
                      );
                    })()}
                  </div>
                </SheetContent>
              </Sheet>
            </CardContent>
          </Card>
        </div>

        {/* Progress */}
        <div className="flex justify-center gap-2">
          {deals.map((_, i) => (
            <div
              key={i}
              className={`h-2 rounded-full transition-all ${i < index ? "w-8 bg-primary" : i === index ? "w-12 bg-primary" : "w-8 bg-muted"
                }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

export default Explore;
