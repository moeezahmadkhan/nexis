import { useEffect, useState } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { dealService } from "@/services/dealService";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { 
  Loader2, 
  ArrowDownLeft,
  Check,
  X,
  Mail,
  Send
} from "lucide-react";
import { ChatInterface } from "@/components/ChatInterface";
import { ConnectionList } from "@/components/ConnectionList";
import { UserProfileSidebar } from "@/components/UserProfileSidebar";
import { UNREAD_CHANGED_EVENT } from "@/hooks/useHasUnreadConnections";
import { formatIntent } from "@/lib/connectionIntent";

export default function ConnectionsPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [incoming, setIncoming] = useState<any[]>([]);
  const [sent, setSent] = useState<any[]>([]);
  const [active, setActive] = useState<any[]>([]);
  const [initialTab, setInitialTab] = useState<"messages" | "invitations">("messages");
  const [initialInvitationsTab, setInitialInvitationsTab] = useState<"incoming" | "sent">("incoming");
  
  // Messaging state
  const [selectedConnection, setSelectedConnection] = useState<any | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [incData, sentData, activeData] = await Promise.all([
        dealService.getIncomingRequests(),
        dealService.getSentRequests(),
        dealService.getMyConnections()
      ]);
      setIncoming(incData);
      setSent(sentData);
      setActive(activeData);
      
      // Auto-select ONLY based on URL
      if (id) {
        const found = activeData.find((c: any) => c.id === id);
        if (found) setSelectedConnection(found);
      } else {
        setSelectedConnection(null);
      }
    } catch (e: any) {
      toast.error("Failed to load connections");
    } finally {
      setLoading(false);
    }
  };

  const refreshList = async () => {
    // Silent background refresh for sorting/unread counts
    try {
      const [incData, sentData, activeData] = await Promise.all([
        dealService.getIncomingRequests(),
        dealService.getSentRequests(),
        dealService.getMyConnections()
      ]);
      setIncoming(incData);
      setSent(sentData);
      setActive(activeData);
    } catch (e) {
      console.error("Silent refresh failed", e);
    }
  };

  useEffect(() => {
    // Read tab preferences from query string on first load
    const qs = new URLSearchParams(location.search);
    const tab = qs.get("tab");
    if (tab === "sent") {
      setInitialTab("invitations");
      setInitialInvitationsTab("sent");
    }
    fetchData();
  }, [user?.id]);

  // Sync selected connection with URL ID
  useEffect(() => {
    if (active.length > 0) {
      if (id) {
        const found = active.find((c: any) => c.id === id);
        if (found) {
          setSelectedConnection(found);
        }
      } else {
        setSelectedConnection(null);
      }
    }
  }, [id, active]);

  const handleAction = async (id: string, action: 'accept' | 'decline') => {
    try {
      setProcessingId(id);
      if (action === 'accept') {
        await dealService.acceptRequest(id);
        toast.success("Connection accepted!");
      } else {
        await dealService.declineRequest(id);
        toast.info("Request declined");
      }
      window.dispatchEvent(new Event(UNREAD_CHANGED_EVENT));
      fetchData();
    } catch (e: any) {
      toast.error("Failed to process request");
    } finally {
      setProcessingId(null);
    }
  };

  if (loading && active.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-4rem)]">
        <Loader2 className="h-8 w-8 animate-spin text-tag-text" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] overflow-hidden">
      <Tabs defaultValue={initialTab} className="flex flex-col h-full bg-background">
        
        {/* Top Navigation Bar */}
        <div className="border-b px-6 py-3 flex items-center justify-between bg-background shrink-0 z-10">
           <div className="flex items-center gap-6">
             <h1 className="text-xl font-bold tracking-tight">Connections</h1>
             <TabsList className="h-9">
              <TabsTrigger value="messages" className="text-xs">Messages</TabsTrigger>
              <TabsTrigger value="invitations" className="text-xs">
                Invitations
                {incoming.length > 0 && <Badge variant="secondary" className="ml-2 h-4 px-1">{incoming.length}</Badge>}
              </TabsTrigger>
            </TabsList>
           </div>
        </div>

        {/* Tab Contents - Full Height */}
        
        {/* 1. MESSAGES TAB (SPLIT VIEW) */}
        <TabsContent value="messages" className="flex-1 flex overflow-hidden m-0 p-0 outline-none data-[state=inactive]:hidden">
          {active.length === 0 ? (
             <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground">
              <Mail className="h-12 w-12 opacity-20 mb-4" />
              <h3 className="font-semibold text-lg">No active connections</h3>
              <p>Accepted connections will appear here.</p>
             </div>
          ) : (
             <>
                {/* Left: List */}
                <ConnectionList 
                  connections={active} 
                  selectedId={selectedConnection?.id}
                  onSelect={(conn) => navigate(`/connections/${conn.id}`)}
                  currentUserId={user?.id || ''}
                />
                
                {/* Center: Chat */}
                {selectedConnection ? (
                  <ChatInterface 
                    connection={selectedConnection}
                    currentUserId={user?.id || ''}
                    onShowProfile={() => setShowProfile(!showProfile)}
                    onMessageAction={refreshList}
                  />
                ) : (
                  <div className="flex-1 flex items-center justify-center bg-muted/5">
                    <span className="text-muted-foreground">Select a conversation</span>
                  </div>
                )}
                
                {/* Right: Profile Sidebar */}
                {showProfile && selectedConnection && user && (
                  <UserProfileSidebar 
                    user={selectedConnection.founder_id === user.id ? selectedConnection.investor : selectedConnection.founder}
                    deal={selectedConnection.deal}
                    onClose={() => setShowProfile(false)}
                    isTeamConnection={selectedConnection.is_team_connection}
                  />
                )}
             </>
          )}
        </TabsContent>

        {/* 2. INVITATIONS TAB (INCOMING + SENT) */}
        <TabsContent value="invitations" className="flex-1 flex flex-col overflow-hidden m-0 p-0 outline-none data-[state=inactive]:hidden">
        <Tabs defaultValue={initialInvitationsTab} className="flex-1 flex flex-col overflow-hidden">
            <div className="px-8 pt-4 pb-2 bg-muted/30 border-b">
              <TabsList className="h-8 bg-background border shadow-none">
                <TabsTrigger value="incoming" className="text-xs px-4 h-6">Incoming</TabsTrigger>
                <TabsTrigger value="sent" className="text-xs px-4 h-6">Sent</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="incoming" className="flex-1 overflow-auto p-8 m-0 outline-none">
              <div className="max-w-4xl mx-auto space-y-6">
                <h2 className="text-lg font-semibold">Incoming Requests</h2>
                {incoming.length === 0 ? (
                  <div className="text-center py-12 bg-muted/20 rounded-xl border border-dashed">
                    <ArrowDownLeft className="mx-auto h-10 w-10 text-muted-foreground opacity-20 mb-3" />
                    <p className="text-muted-foreground">No pending requests.</p>
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {incoming.map(req => (
                      <Card key={req.id}>
                        <CardHeader className="pb-3">
                          <div className="flex items-start gap-3">
                            <div className="h-10 w-10 rounded-full bg-[#234F3E] flex items-center justify-center text-white font-bold shrink-0">
                              {req.fromUser?.first_name?.[0]}
                            </div>
                            <div className="flex-1 min-w-0">
                              <CardTitle
                                className="text-base hover:text-tag-text cursor-pointer transition-colors"
                                onClick={() => navigate(`/profile/${req.fromUser?.id}`)}
                              >
                                {req.fromUser?.first_name} {req.fromUser?.last_name}
                              </CardTitle>
                              <p className="text-xs text-muted-foreground">
                                via {req.deal?.startup?.name}
                              </p>
                              {req.intent && (
                                <Badge variant="secondary" className="mt-1.5 font-normal">
                                  {formatIntent(req.intent)}
                                </Badge>
                              )}
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent>
                          <div className="bg-muted/50 p-3 rounded-md text-sm italic text-muted-foreground mb-4">
                            "{req.message}"
                          </div>
                          <div className="flex justify-end gap-2">
                             <Button size="sm" variant="ghost" onClick={() => handleAction(req.id, 'decline')} disabled={!!processingId}>
                               <X className="h-4 w-4 mr-2" /> Decline
                             </Button>
                             <Button size="sm" onClick={() => handleAction(req.id, 'accept')} disabled={!!processingId}>
                               {processingId === req.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4 mr-2" />} 
                               Accept
                             </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="sent" className="flex-1 overflow-auto p-8 m-0 outline-none">
               <div className="max-w-4xl mx-auto space-y-6">
                <h2 className="text-lg font-semibold">Sent Requests</h2>
                {sent.length === 0 ? (
                  <div className="text-center py-12 bg-muted/20 rounded-xl border border-dashed">
                    <Send className="mx-auto h-10 w-10 text-muted-foreground opacity-20 mb-3" />
                    <p className="text-muted-foreground">You haven't sent any requests yet.</p>
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                     {sent.map(req => (
                      <Card key={req.id}>
                        <CardHeader className="pb-3">
                          <div className="flex items-start gap-3">
                            <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center text-muted-foreground font-bold shrink-0">
                              {req.toUser?.first_name?.[0]}
                            </div>
                            <div className="flex-1 min-w-0">
                              <CardTitle
                                className="text-base hover:text-tag-text cursor-pointer transition-colors"
                                onClick={() => navigate(`/profile/${req.toUser?.id}`)}
                              >
                                {req.toUser?.first_name} {req.toUser?.last_name}
                              </CardTitle>
                              <p className="text-xs text-muted-foreground">
                                Sent via {req.deal?.startup?.name} • Pending • {new Date(req.created_at).toLocaleDateString()}
                              </p>
                              {req.intent && (
                                <Badge variant="secondary" className="mt-1.5 font-normal">
                                  {formatIntent(req.intent)}
                                </Badge>
                              )}
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent>
                          {req.message ? (
                            <div className="bg-muted/50 p-3 rounded-md text-sm italic text-muted-foreground">
                              "{req.message}"
                            </div>
                          ) : null}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
               </div>
            </TabsContent>
          </Tabs>
        </TabsContent>

      </Tabs>
    </div>
  );
}

function MessageSquare(props: any) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}
