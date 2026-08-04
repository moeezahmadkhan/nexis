import { useEffect, useState } from "react";
import { dealService } from "@/services/dealService";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Loader2, User, Check, X, MessageSquare } from "lucide-react";

interface ConnectionRequest {
  id: string;
  fromUser: {
    first_name: string;
    last_name: string;
    email: string;
  };
  message: string;
  intent: string;
  created_at: string;
}

export function ConnectionsTab() {
  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState<ConnectionRequest[]>([]);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const fetchRequests = async () => {
    try {
      setLoading(true);
      const data = await dealService.getIncomingRequests();
      setRequests(data);
    } catch (e: any) {
      toast.error("Failed to load connection requests");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
  }, []);

  const handleAction = async (id: string, action: 'accept' | 'decline') => {
    try {
      setProcessingId(id);
      if (action === 'accept') {
        await dealService.acceptRequest(id);
        toast.success("Connection accepted! You can now message the investor.");
      } else {
        await dealService.declineRequest(id);
        toast.info("Request declined");
      }
      // Refresh list
      setRequests(current => current.filter(r => r.id !== id));
    } catch (e: any) {
      toast.error("Failed to process request");
    } finally {
      setProcessingId(null);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-muted-foreground">Loading request...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Incoming Requests</h2>
          <p className="text-muted-foreground">Investors interested in connecting with you.</p>
        </div>
        <Badge variant="secondary" className="text-sm">
          {requests.length} Pending
        </Badge>
      </div>

      {requests.length === 0 ? (
        <Card className="text-center py-12">
          <CardContent>
            <div className="mx-auto w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-4">
              <User className="h-6 w-6 text-muted-foreground" />
            </div>
            <CardTitle className="mb-2">No pending requests</CardTitle>
            <CardDescription>
              When investors want to connect, their requests will appear here.
            </CardDescription>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {requests.map((req) => (
            <Card key={req.id}>
              <CardHeader className="pb-3">
                <div className="flex justify-between items-start gap-4">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-primary flex items-center justify-center text-white font-semibold">
                      {req.fromUser?.first_name?.[0] || '?'}
                      {req.fromUser?.last_name?.[0] || ''}
                    </div>
                    <div>
                      <CardTitle className="text-base">
                        {req.fromUser?.first_name} {req.fromUser?.last_name}
                      </CardTitle>
                      <div className="flex items-center gap-2 mt-1">
                        <Badge variant="outline" className="text-xs capitalize">
                          {req.intent?.replace('_', ' ')}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {new Date(req.created_at).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-destructive hover:text-destructive hover:bg-destructive-bg"
                      disabled={!!processingId}
                      onClick={() => handleAction(req.id, 'decline')}
                    >
                      {processingId === req.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4 mr-1" />}
                      Decline
                    </Button>
                    <Button
                      size="sm"
                      disabled={!!processingId}
                      onClick={() => handleAction(req.id, 'accept')}
                    >
                      {processingId === req.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4 mr-1" />}
                      Accept
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                 <div className="bg-muted/50 rounded-lg p-3 text-sm flex gap-3 items-start">
                    <MessageSquare className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                    <span>{req.message}</span>
                 </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
