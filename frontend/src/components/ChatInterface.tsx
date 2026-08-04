import { useEffect, useState, useRef } from "react";
import { UNREAD_CHANGED_EVENT } from "@/hooks/useHasUnreadConnections";
import { dealService } from "@/services/dealService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Send, Loader2, Info } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { format } from "date-fns";
import { Link } from "react-router-dom";

interface ChatInterfaceProps {
  connection: any;
  currentUserId: string;
  onShowProfile: () => void;
  onMessageAction?: () => void; // [NEW] refresh sidebar
}

export function ChatInterface({ connection, currentUserId, onShowProfile, onMessageAction }: ChatInterfaceProps) {
  const [messages, setMessages] = useState<any[]>([]);
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Determine partner: if current user is founder_id, partner is investor, else partner is founder
  const isMeFounder = String(connection.founder_id) === String(currentUserId);
  const partner = isMeFounder ? connection.investor : connection.founder;

  const fetchMessages = async () => {
    try {
      setLoading(true);
      const data = await dealService.getMessages(connection.id);
      setMessages(data);
      // Mark as read whenever we load/view
      await dealService.markMessagesRead(connection.id);
      window.dispatchEvent(new Event(UNREAD_CHANGED_EVENT));
      onMessageAction?.();
    } catch (e) {
      console.error("Failed to load messages", e);
    } finally {
      setLoading(false);
      scrollToBottom();
    }
  };

  useEffect(() => {
    if (connection?.id) {
      fetchMessages();
    }
  }, [connection?.id]);

  const scrollToBottom = () => {
    setTimeout(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollIntoView({ behavior: "smooth" });
      }
    }, 100);
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputText.trim()) return;

    const content = inputText;
    setInputText(""); // optimistic clear
    setSending(true);

    try {
      const newMsg = await dealService.sendMessage(connection.id, content);
      // Append locally or refetch
      setMessages(prev => [...prev, { ...newMsg, sender: { id: currentUserId } }]); // Manual patch for immediate feedback
      scrollToBottom();
      onMessageAction?.();
    } catch (err) {
      console.error("Failed to send", err);
      setInputText(content); // revert on fail
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-background flex-1 min-w-0">
      {/* Header */}
      <div className="h-14 border-b flex items-center justify-between px-6 shrink-0 bg-background/50 backdrop-blur">
        <div className="flex items-center gap-3">
          <Link to={`/profile/${partner?.id}`} className="flex items-center gap-3 hover:opacity-80 transition-opacity">
            <Avatar className="h-8 w-8">
              <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                {partner?.first_name?.[0]}{partner?.last_name?.[0]}
              </AvatarFallback>
            </Avatar>
            <div>
              <h3 className="text-sm font-semibold leading-none">
                {partner?.first_name} {partner?.last_name}
              </h3>
              <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                {connection.is_team_connection ? "Team Connection" : "Investor Connection"} • {connection.deal?.startup?.name}
              </span>
            </div>
          </Link>
        </div>
        <div className="flex items-center gap-1">
          <Button asChild variant="outline" size="sm" className="h-8 px-3 rounded-full text-xs font-medium">
            <Link to={`/profile/${partner?.id}`}>
              Profile
            </Link>
          </Button>
          <Button variant="ghost" size="sm" onClick={onShowProfile} className="h-8 w-8 p-0">
            <Info className="h-4 w-4 text-muted-foreground" />
          </Button>
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-muted/5 scrollbar-thin">
        {loading ? (
          <div className="h-full flex items-center justify-center text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-muted-foreground opacity-50">
            <div className="h-16 w-16 bg-muted rounded-full flex items-center justify-center mb-4">
              <Send className="h-6 w-6" />
            </div>
            <p>Start the conversation</p>
          </div>
        ) : (
          messages.map((msg, i) => {
            const isMe = msg.sender?.id === currentUserId || msg.sender_id === currentUserId;
            const showTime = i === 0 || (new Date(msg.created_at).getTime() - new Date(messages[i-1].created_at).getTime() > 1000 * 60 * 30); // 30m gap
            
            return (
              <div key={msg.id || i} className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}>
                {showTime && (
                  <span className="text-[10px] text-muted-foreground/50 mb-4 self-center uppercase tracking-widest font-medium">
                    {format(new Date(msg.created_at), "MMM d, h:mm a")}
                  </span>
                )}
                
                <div 
                  className={`
                    max-w-[70%] px-4 py-2.5 rounded-2xl text-sm shadow-sm
                    ${isMe 
                      ? "bg-primary text-primary-foreground rounded-tr-sm" 
                      : "bg-white border rounded-tl-sm dark:bg-muted dark:border-none"
                    }
                  `}
                >
                  {msg.content}
                </div>
              </div>
            );
          })
        )}
        <div ref={scrollRef} />
      </div>

      {/* Input Area */}
      <div className="p-4 bg-background border-t shrink-0">
        <form onSubmit={handleSend} className="flex gap-2 max-w-4xl mx-auto">
          <Input 
            value={inputText}
            onChange={e => setInputText(e.target.value)}
            placeholder={`Message ${partner?.first_name}...`}
            className="flex-1 bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-primary/20"
            disabled={sending}
          />
          <Button type="submit" size="icon" disabled={!inputText.trim() || sending} className="h-10 w-10 shrink-0">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </form>
      </div>
    </div>
  );
}
