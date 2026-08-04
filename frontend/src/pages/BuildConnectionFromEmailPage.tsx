import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { dealService } from "@/services/dealService";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { BRAND } from "@/config/brand";

function useQuery() {
  return new URLSearchParams(useLocation().search);
}

export default function BuildConnectionFromEmailPage() {
  const query = useQuery();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [status, setStatus] = useState<"idle" | "running" | "success" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  const token = query.get("token");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setError("This link is missing a token or is malformed.");
      return;
    }

    // If not logged in, send the user through login and come back here.
    if (!user) {
      const redirectUrl = `/connections/build-from-email?token=${encodeURIComponent(token)}`;
      navigate(`/login?redirect=${encodeURIComponent(redirectUrl)}`, { replace: true });
      return;
    }

    const run = async () => {
      try {
        setStatus("running");
        setError(null);
        await dealService.createConnectionFromEmail({ token });
        setStatus("success");
      } catch (e: any) {
        console.error("Failed to create connection from email", e);
        const msg =
          e?.response?.data?.message ||
          e?.message ||
          "We couldn’t create this connection request. It may have already been used or expired.";
        setError(msg);
        setStatus("error");
        toast.error("Could not create connection request");
      }
    };

    run();
  }, [token, user, navigate]);

  const goToConnections = () => {
    navigate("/connections?tab=sent");
  };

  if (!token) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-4rem)] px-4">
        <Card className="max-w-md w-full">
          <CardHeader>
            <CardTitle>Link problem</CardTitle>
            <CardDescription>
              This connection link is missing required information. You can still view your connections from the app.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-end">
            <Button onClick={() => navigate("/connections")}>Go to Connections</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center min-h-[calc(100vh-4rem)] px-4">
      <Card className="max-w-md w-full">
        <CardHeader>
          {status === "running" && (
            <>
              <CardTitle>Sending connection request…</CardTitle>
              <CardDescription>
                We’re creating a connection request to the investor who saved your deal.
              </CardDescription>
            </>
          )}

          {status === "success" && (
            <>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-green-600" />
                <CardTitle>Connection request sent</CardTitle>
              </div>
              <CardDescription>
                We’ve sent a connection request in {BRAND.name}. You can manage it from your Connections page.
              </CardDescription>
            </>
          )}

          {status === "error" && (
            <>
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
                <CardTitle>We couldn’t create this connection</CardTitle>
              </div>
              <CardDescription>{error}</CardDescription>
            </>
          )}
        </CardHeader>
        <CardContent className="flex justify-end">
          {status === "running" ? (
            <Button disabled className="gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Sending…
            </Button>
          ) : (
            <Button onClick={goToConnections}>Open Connections</Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

