import React, { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  FolderOpen,
  UploadCloud,
  Link as LinkIcon,
  ExternalLink,
  AlertTriangle,
  Loader2,
  Mail,
  Lock,
} from "lucide-react";
import { dealService } from "@/services/dealService";
import { toast } from "sonner";
import { BRAND } from "@/config/brand";

const getDriveFolderIdFromUrl = (url?: string | null) => {
  if (!url) return null;
  try {
    const u = new URL(url);
    const m = u.pathname.match(/\/folders\/([a-zA-Z0-9_\-]+)/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
};

type AccessState = "ok" | "no_read" | "invalid_url" | "missing";

type DataroomPanelProps = {
  dealId: string;
  startupId: string;
  dealRoomUrl: string;
  startupDealRoom?: string | null;
  iframeHeight?: number;
  isFounderOfThisDeal: boolean;
  roleTags?: {
    isFounder?: boolean;
    isInvestor?: boolean;
    isConnector?: boolean;
  };
};

export const DataroomPanel: React.FC<DataroomPanelProps> = ({
  dealId,
  startupId,
  dealRoomUrl,
  startupDealRoom,
  isFounderOfThisDeal,
  iframeHeight = 480,
  roleTags
}) => {

  const isFounder = !!roleTags?.isFounder;
  const isInvestor = !!roleTags?.isInvestor;
  const isConnector = !!roleTags?.isConnector;

  const isOwnerView = !!(isFounder && isFounderOfThisDeal);               // full control (embed, upload, manage sync folder)
  const isOtherFounder = !!(isFounder && !isOwnerView);
  const isViewerOnly = !isOwnerView;

  const [userFolderUrlDraft, setUserFolderUrlDraft] = useState<string>("");
  const [savedUserFolderUrl, setSavedUserFolderUrl] = useState<string | null>(startupDealRoom ?? null);
  const [startupAccess, setStartupAccess] = useState<AccessState>("missing");

  const [isSavingUrl, setIsSavingUrl] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadCount, setUploadCount] = useState<number>(0);

  const [isRequesting, setIsRequesting] = useState(false);

  const [driveAccessChecked, setDriveAccessChecked] = useState(false);
  const [hasDriveAccess, setHasDriveAccess] = useState<boolean>(false);
  const [driveAccessRole, setDriveAccessRole] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Embed only the Data Room (our folder)
  const dealRoomFolderId = useMemo(() => getDriveFolderIdFromUrl(dealRoomUrl), [dealRoomUrl]);

  // Fetch initial status so we can reflect the saved URL and its access state.
  const refreshStatus = async () => {
    try {
      const s = await dealService.getStartupDataroomStatus(startupId);
      setSavedUserFolderUrl(s.startup_url);
      setStartupAccess(s.startup_access);
    } catch {
      // Non-fatal; keep defaults
    }
  };

  useEffect(() => {
    refreshStatus();
    // also re-check access when startup or deal changes
    (async () => {
      try {
        const res = await dealService.checkDataroomAccess(dealId);
        setHasDriveAccess(!!res.has_access);
        setDriveAccessRole(res.role ?? null);
      } catch {
        // If API fails, fall back to "unknown" => treat as not having access
        setHasDriveAccess(false);
        setDriveAccessRole(null);
      } finally {
        setDriveAccessChecked(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startupId, dealId]);

  const saveUserFolderUrl = async () => {
    const url = userFolderUrlDraft.trim();

    if (!url) {
      toast.error("Please paste your Drive folder link (or leave it blank).");
      return;
    }

    // Fast client-side sanity check so we fail early on obviously wrong links.
    const folderId = getDriveFolderIdFromUrl(url);
    if (!folderId) {
      toast.warning("That doesn’t look like a valid Google Drive *folder* URL.");
      return;
    }

    setIsSavingUrl(true);
    try {
      const res = await dealService.setStartupDataroomUrl(startupId, url);
      if (res.status === "ok") {
        toast.success("Your Drive folder has been saved.");
        setSavedUserFolderUrl(res.url ?? url);
        setStartupAccess("ok");
        setUserFolderUrlDraft("");
      } else if (res.status === "no_read") {
        setSavedUserFolderUrl(url);
        setStartupAccess("no_read");
        toast.warning(
          res.serviceAccountEmail
            ? `Share the folder with this account (Viewer): ${res.serviceAccountEmail}`
            : (res.message ?? `We can't read that folder. Share it with the ${BRAND.name} Drive service account (Viewer).`)
        );
      } else if (res.status === "invalid_url") {
        setStartupAccess("invalid_url");
        toast.error(res.message ?? "That URL doesn’t look like a valid or accessible Drive folder.");
      } else {
        toast.warning(res.message ?? "We couldn’t verify access to that folder.");
      }
    } catch {
      toast.error("Failed to save your Drive folder link");
    } finally {
      setIsSavingUrl(false);
      // Re-sync status from server to keep UI truthful
      refreshStatus();
    }
  };

  const onClickUpload = () => fileInputRef.current?.click();

  const onFilesPicked: React.ChangeEventHandler<HTMLInputElement> = async (e) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (!files.length) return;

    setIsUploading(true);
    setUploadCount(files.length);

    try {
      // Uploads to OUR Data Room (the app-created folder), not the Startup Data Room.
      const resp = await dealService.uploadToDealRoom(startupId, files);
      const uploaded = resp.results.filter((r) => r.status === "uploaded").length;
      const failed = resp.results.length - uploaded;

      if (uploaded) toast.success(`Uploaded ${uploaded} file(s) to the Data Room`);
      if (failed) toast.warning(`${failed} file(s) failed to upload`);

      resp.results
        .filter((r) => r.status === "failed")
        .forEach((r) => {
          if (r.error) toast.error(`${r.filename}: ${r.error}`);
        });
    } catch {
      toast.error("Upload failed");
    } finally {
      setIsUploading(false);
      setUploadCount(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // ——— Viewer: request access CTA ———
  const requestAccess = async () => {
    setIsRequesting(true);
    try {
      await dealService.requestAccess(dealId);
      toast.success("Request sent to the founder.");
    } catch {
      toast.error("Failed to send access request");
    } finally {
      setIsRequesting(false);
    }
  };

  const accessBadge = (() => {
    switch (startupAccess) {
      case "ok":
        return <Badge className="bg-primary text-primary-foreground">Access OK</Badge>;
      case "no_read":
        return <Badge variant="destructive">No read access</Badge>;
      case "invalid_url":
        return <Badge variant="destructive">Invalid URL</Badge>;
      case "missing":
      default:
        return <Badge variant="secondary">Not set</Badge>;
    }
  })();

  return (
    <div className="space-y-8">
      {/* Top message (role aware) */}
      <div className="rounded-md border p-4 text-sm">
        {isOwnerView ? (
          <p>
            This is <strong>your Data Room</strong>. We sync daily from your
            <em> Startup Drive folder</em> (if provided), and you can also upload files directly here.
          </p>
        ) : (
          <p>
            This is the startup’s <strong>Data Room</strong>. Access is managed in Google Drive by the founder.
          </p>
        )}
      </div>

      {/* Data Room (always present) */}
      <Card>
        <CardHeader>
          <CardTitle>Data Room</CardTitle>
          <CardDescription>Inline preview</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {dealRoomFolderId ? (
            <>
              <div className="relative rounded-lg border overflow-hidden">
                <iframe
                  title="Data Room"
                  src={`https://drive.google.com/embeddedfolderview?id=${dealRoomFolderId}#grid`}
                  className="w-full"
                  style={{ height: iframeHeight }}
                />
                {/* Overlay only if viewer-only AND we have checked and they *do not* have access */}
                {isViewerOnly && driveAccessChecked && !hasDriveAccess && (
                  <div className="absolute inset-0 bg-background/70 backdrop-blur-sm flex flex-col items-center justify-center text-center p-6">
                    <Lock className="h-6 w-6 mb-2" />
                    <p className="text-sm mb-4">
                      You don’t have permission to view this dataroom. Please request access and you’ll be notified when it’s granted.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <Button onClick={requestAccess} disabled={isRequesting}>
                        {isRequesting ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Requesting…
                          </>
                        ) : (
                          <>
                            <Mail className="mr-2 h-4 w-4" />
                            Request Access
                          </>
                        )}
                      </Button>
                      {dealRoomUrl && (
                        <Button asChild variant="secondary">
                          <a href={dealRoomUrl} target="_blank" rel="noreferrer">
                            <ExternalLink className="mr-2 h-4 w-4" />
                            Open in Drive
                          </a>
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex gap-3 items-center">
                  <Button asChild variant="secondary">
                    <a href={dealRoomUrl} target="_blank" rel="noreferrer">
                      <FolderOpen className="mr-2 h-4 w-4" />
                      Open in Drive
                    </a>
                  </Button>

                  {/* Uploads are OWNER-ONLY */}
                  {isOwnerView && (
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        className="hidden"
                        onChange={onFilesPicked}
                      />
                      <Button onClick={onClickUpload} disabled={isUploading}>
                        {isUploading ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Uploading…
                          </>
                        ) : (
                          <>
                            <UploadCloud className="mr-2 h-4 w-4" />
                            Upload files to Data Room
                          </>
                        )}
                      </Button>
                    </>
                  )}
                </div>

                {/* Owner tip about uploads */}
                {isOwnerView && (
                  <p className="text-xs text-muted-foreground">
                    You can select <strong>multiple files</strong>. Uploads go to the <strong>Data Room</strong>.
                  </p>
                )}

                {isViewerOnly && driveAccessChecked && !hasDriveAccess && (
                  <p className="text-xs text-muted-foreground">
                    Access is managed in Google Drive by the founder. Request permission or open the folder in Drive.
                  </p>
                )}

                {isUploading && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="text-sm inline-flex items-center gap-2 text-muted-foreground"
                  >
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Uploading {uploadCount} file{uploadCount === 1 ? "" : "s"}…
                  </div>
                )}
              </div>
            </>
          ) : dealRoomUrl ? (
            // URL exists but not a Drive folder (can't embed) — offer open link
            <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <span>We couldn’t embed the Data Room, but you can open it directly.</span>
              <Button asChild variant="secondary" className="shrink-0">
                <a href={dealRoomUrl} target="_blank" rel="noreferrer">
                  <ExternalLink className="mr-2 h-4 w-4" />
                  Open
                </a>
              </Button>
            </div>
          ) : (
            // No dataroom URL — minimal prompt; "Sync your dataroom" below is the main CTA
            <p className="text-sm text-muted-foreground">Add your Google Drive folder below to get started.</p>
          )}
        </CardContent>
      </Card>

      {/* User’s Startup Drive folder (optional) — founders only */}
      {isOwnerView && (
        <Card>
          <CardHeader>
            <CardTitle>Sync your dataroom with {BRAND.name}</CardTitle>
            <div className="text-sm text-muted-foreground flex flex-wrap items-center gap-2">
              {startupDealRoom ? (
                <>
                  {accessBadge}
                  <span className="text-muted-foreground">
                    We sync this folder daily. Make sure it has read access so we can pull files.
                  </span>
                </>
              ) : (
                <>
                  {accessBadge}
                  <span className="text-muted-foreground">
                    Already have your own dataroom? Add the link here and we’ll sync daily to your private {BRAND.name} drive. This helps investors with a smooth due diligence process.
                  </span>
                </>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            {startupDealRoom ? (
              <div className="flex items-center justify-between rounded-md border p-3">
                <div className="min-w-0">
                  <div className="font-medium truncate">{startupDealRoom}</div>
                  <div className="text-xs text-muted-foreground">
                    We’ll pull updates from this folder automatically.
                  </div>
                  {startupAccess === "no_read" && (
                    <div className="text-xs text-amber-600 mt-1">
                      We can’t read this folder. Please update its sharing to allow read access.
                    </div>
                  )}
                  {startupAccess === "invalid_url" && (
                    <div className="text-xs text-red-600 mt-1">This doesn’t look like a valid folder URL.</div>
                  )}
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button asChild variant="secondary">
                    <a href={startupDealRoom} target="_blank" rel="noreferrer">
                      <FolderOpen className="mr-2 h-4 w-4" /> Open
                    </a>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex w-full gap-2">
                <Input
                  placeholder="https://drive.google.com/drive/folders/…"
                  value={userFolderUrlDraft}
                  onChange={(e) => setUserFolderUrlDraft(e.target.value)}
                  disabled={isSavingUrl}
                />
                <Button onClick={saveUserFolderUrl} disabled={isSavingUrl}>
                  {isSavingUrl ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…
                    </>
                  ) : (
                    <>
                      <LinkIcon className="mr-2 h-4 w-4" /> Save
                    </>
                  )}
                </Button>
              </div>
            )}

            {!startupDealRoom && (
              <p className="text-xs text-muted-foreground">
                Tip: The folder should be link-readable so we can index its contents.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default DataroomPanel;
