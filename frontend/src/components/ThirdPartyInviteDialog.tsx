import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dealService } from "@/services/dealService";
import { AlertTriangle, Send } from "lucide-react";
import { BRAND } from "@/config/brand";

type Founder = { id: number; firstName: string; lastName: string; email?: string };

interface Props {
  open: boolean;
  founders: Founder[];
  submitting?: boolean; // optional external spinner flag; we still manage local loading
  onClose: () => void;
  /** selectedIndex: original team index (>=0) or -1 for "Other founder" */
  onInvite: (selectedIndex: number, email: string, firstName?: string, lastName?: string) => void | Promise<void>;
}

type ServerError = {
  code?: string;
  message?: string;
  associations?: Array<{ startup_id: string; startup_name: string; deal_id?: string; website?: string | null }>;
  // optional counts/reasons if you want to show more
  counts?: { deals?: number; pendingInvites?: number };
  reasons?: string[];
};


export default function ThirdPartyInviteDialog({
  open,
  founders,
  submitting,
  onClose,
  onInvite,
}: Props) {
  const OTHER_INDEX = -1;

  const options = useMemo(
    () =>
      (founders ?? []).map((f, i) => ({
        originalIndex: f.id,
        name: [f.firstName, f.lastName].filter(Boolean).join(" ") || `Founder ${i + 1}`,
        email: f.email ?? "",
      })),
    [founders]
  );

  // UI mode: 'parsed' list or 'other' manual entry
  const [mode, setMode] = useState<"parsed" | "other">(options.length > 0 ? "parsed" : "other");

  // selection index for parsed founders (>=0) or OTHER_INDEX
  const [selectedIndex, setSelectedIndex] = useState<number>(options.length > 0 ? options[0].originalIndex : OTHER_INDEX);

  const [email, setEmail] = useState<string>(options[0]?.email ?? "");
  const [otherFirst, setOtherFirst] = useState("");
  const [otherLast, setOtherLast] = useState("");

  const [errorText, setErrorText] = useState<string | null>(null); // client-side validation text
  const [serverErr, setServerErr] = useState<ServerError | null>(null); // API error payload
  const [loading, setLoading] = useState(false);

  const pendingAcceptMailto = useMemo(() => {
    const to = email.trim();
    if (!to) return null;
    const subject = encodeURIComponent(`Please accept your ${BRAND.name} founder invite`);
    const body = encodeURIComponent(
      `Hi,\n\nYou already have a pending founder invite on ${BRAND.name}. Please open your invite email and accept it to continue verification.\n\nIf you cannot find it, please check Spam/Promotions as well.\n`
    );
    return `mailto:${to}?subject=${subject}&body=${body}`;
  }, [email]);

  useEffect(() => {
    if (!open) return;
    const hasAny = options.length > 0;
    setMode(hasAny ? "parsed" : "other");
    setSelectedIndex(hasAny ? options[0].originalIndex : OTHER_INDEX);
    setEmail(hasAny ? options[0].email ?? "" : "");
    setOtherFirst("");
    setOtherLast("");
    setErrorText(null);
    setServerErr(null);
    setLoading(false);
  }, [open, options]);

  if (!open) return null;

  const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

  const submit = async () => {
    const e = email.trim();
    if (!isEmail(e)) {
      setErrorText("Enter a valid email address.");
      return;
    }
    if (mode === "other") {
      if (!otherFirst.trim()) { setErrorText("Please enter first name."); return; }
      if (!otherLast.trim()) { setErrorText("Please enter last name."); return; }
    }

    setErrorText(null);
    setServerErr(null);
    setLoading(true);

    try {
      // ===  email eligibility pre-check (fast-fail on the client) ===
      const elig = await dealService.getUploadEligibility({ email: e });

      if (!elig.eligible) {
        // Map to a server-like error shape so UI rendering stays consistent
        const code = elig.hasDeals ? "FOUNDER_ALREADY_ASSOCIATED" : "FOUNDER_HAS_PENDING_INVITE";

        setServerErr({
          code,
          message:
            elig.reasons?.[0] ||
            (elig.hasDeals
              ? "This person is already a founder on an existing startup in the system."
              : "This founder already has a pending invite. Ask them to accept from their email inbox."),
          counts: elig.counts,
        });

        // Block: DO NOT call onInvite
        return;
      }

      // -- proceed with actual server invite only if eligible --
      if (mode === "other") {
        await onInvite(OTHER_INDEX, e, otherFirst.trim(), otherLast.trim());
      } else {
        await onInvite(selectedIndex, e);
      }

      onClose();
    } catch (err: any) {
      const payload: ServerError =
        (err?.code || err?.message || err?.associations) ? err :
          (err?.response?.data || err?.data || { message: String(err) });

      setServerErr({
        code: payload?.code,
        message:
          payload?.message ||
          "We couldn’t send the invite. Please verify the email and try again.",
        associations: payload?.associations || [],
        counts: (payload as any)?.counts,
        reasons: (payload as any)?.reasons,
      });
    } finally {
      setLoading(false);
    }
  };


  const renderServerError = () => {
    if (!serverErr) return null;

    const isAssoc = serverErr.code === "FOUNDER_ALREADY_ASSOCIATED";
    const isPending = serverErr.code === "FOUNDER_HAS_PENDING_INVITE";

    return (
      <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900 text-sm">
        <div className="flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-medium">
              {isAssoc && "This email is already associated with another startup"}
              {isPending && "This founder already has a pending invite"}
              {!isAssoc && !isPending && "Invite could not be sent"}
            </div>

            <div className="mt-1">{serverErr.message}</div>

            {isAssoc && serverErr.associations && serverErr.associations.length > 0 && (
              <ul className="mt-2 list-disc pl-5">
                {serverErr.associations.map((a) => (
                  <li key={`${a.startup_id}-${a.deal_id || "na"}`}>
                    <span className="font-medium">{a.startup_name || "Existing startup"}</span>
                    {a.website ? (
                      <>
                        {" — "}
                        <a
                          className="underline"
                          href={/^https?:\/\//i.test(a.website) ? a.website : `https://${a.website}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {a.website}
                        </a>
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}

            {isAssoc && (
              <div className="mt-2">
                Please invite a <span className="font-medium">different founder</span> or double-check the email.
              </div>
            )}

            {isPending && (
              <div className="mt-3 space-y-2">
                <div>
                  Ask the same founder to accept their existing invite email (check Spam/Promotions too).
                </div>
                {pendingAcceptMailto ? (
                  <a
                    href={pendingAcceptMailto}
                    className="inline-flex items-center rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-amber-100"
                  >
                    Ask founder to accept via email
                  </a>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50">
      {/* overlay — do NOT close on click (they're only allowed to exit on success or Cancel) */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />

      {/* modal */}
      <div className="absolute inset-0 flex items-center justify-center p-4">
        <div className="w-full max-w-lg rounded-xl bg-card shadow-2xl border">
          <div className="p-6 space-y-5">
            {/* Header */}
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              <h3 className="text-lg font-semibold">Founder verification required</h3>
            </div>
            <p className="text-sm text-muted-foreground">
              Parsing is still in progress. Invite a founder now — they’ll receive a verification link.
            </p>

            {/* Segmented control */}
            <div className="inline-flex rounded-md border overflow-hidden">
              <button
                type="button"
                className={`px-3 py-1.5 text-sm ${mode === "parsed" ? "bg-primary text-primary-foreground" : "bg-background"}`}
                onClick={() => {
                  if (options.length === 0) return;
                  setMode("parsed");
                  if (selectedIndex === OTHER_INDEX && options[0]) {
                    setSelectedIndex(options[0].originalIndex);
                    setEmail(options[0].email ?? "");
                  }
                }}
                disabled={options.length === 0 || loading}
              >
                From list
              </button>
              <button
                type="button"
                className={`px-3 py-1.5 text-sm border-l ${mode === "other" ? "bg-primary text-primary-foreground" : "bg-background"}`}
                onClick={() => { setMode("other"); setSelectedIndex(OTHER_INDEX); }}
                disabled={loading}
              >
                Different founder
              </button>
            </div>

            {/* ===== Panel: Parsed founders list ===== */}
            {mode === "parsed" && options.length > 0 && (
              <section className="p-3 border rounded-lg">
                <h4 className="text-sm font-medium mb-2">Choose a founder from the list</h4>
                <div className="space-y-2">
                  {options.map((opt) => (
                    <label
                      key={opt.originalIndex}
                      className={`flex items-center gap-3 p-2 rounded-md cursor-pointer border ${selectedIndex === opt.originalIndex ? "border-primary" : "border-border"
                        }`}
                      onClick={() => {
                        if (loading) return;
                        setSelectedIndex(opt.originalIndex);
                        setEmail(opt.email ?? "");
                      }}
                    >
                      <input
                        type="radio"
                        name="founder_choice"
                        className="accent-primary w-4 h-4"
                        checked={selectedIndex === opt.originalIndex}
                        onChange={() => {
                          setSelectedIndex(opt.originalIndex);
                          setEmail(opt.email ?? "");
                        }}
                        disabled={loading}
                      />
                      <span className="font-medium">{opt.name}</span>
                    </label>
                  ))}
                </div>

                <div className="space-y-2 mt-3">
                  <Label htmlFor="parsedEmail">Founder email</Label>
                  <Input
                    id="parsedEmail"
                    placeholder="founder@startup.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={loading}
                  />
                </div>
              </section>
            )}

            {/* ===== Panel: Other founder ===== */}
            {mode === "other" && (
              <section className="p-3 border rounded-lg">
                <h4 className="text-sm font-medium mb-2">Enter founder details</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="otherFirst">First name</Label>
                    <Input
                      id="otherFirst"
                      placeholder="Jane"
                      value={otherFirst}
                      onChange={(e) => setOtherFirst(e.target.value)}
                      disabled={loading}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="otherLast">Last name</Label>
                    <Input
                      id="otherLast"
                      placeholder="Doe"
                      value={otherLast}
                      onChange={(e) => setOtherLast(e.target.value)}
                      disabled={loading}
                    />
                  </div>
                  <div className="md:col-span-2 space-y-2">
                    <Label htmlFor="otherEmail">Founder email</Label>
                    <Input
                      id="otherEmail"
                      placeholder="founder@startup.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={loading}
                    />
                  </div>
                </div>
              </section>
            )}

            {/* Validation error */}
            {errorText && <div className="text-xs text-red-600">{errorText}</div>}

            {/* Server error (FOUNDER_ALREADY_ASSOCIATED, etc.) */}
            {renderServerError()}

            {/* Actions */}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={onClose} disabled={!!submitting || loading}>
                Cancel
              </Button>
              <Button onClick={submit} disabled={!!submitting || loading}>
                <Send className="h-4 w-4 mr-2" />
                {submitting || loading ? "Sending…" : "Send invite"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
