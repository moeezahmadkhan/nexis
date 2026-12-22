import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Search, Users } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface ConnectionListProps {
  connections: any[];
  selectedId: string | null;
  onSelect: (conn: any) => void;
  currentUserId: string;
}

export function ConnectionList({ connections, selectedId, onSelect, currentUserId }: ConnectionListProps) {
  // Simple helper to get the partner user object
  const getPartner = (conn: any) => {
    return String(conn.founder_id) === String(currentUserId) ? conn.investor : conn.founder;
  };

  return (
    <div className="flex flex-col h-full border-r bg-muted/10 w-80 shrink-0">
      <div className="p-4 border-b space-y-4">
        <h2 className="font-semibold text-lg px-1">Messages</h2>
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input 
            placeholder="Search connections..." 
            className="pl-9 bg-background/50"
          />
        </div>
      </div>
      
      <div className="flex-1 overflow-y-auto">
        {connections.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground text-sm">
            No active connections yet.
          </div>
        ) : (
          <div className="divide-y divide-border/50">
            {connections.map((conn) => {
              const partner = getPartner(conn);
              const isSelected = conn.id === selectedId;
              
              return (
                <div
                  key={conn.id}
                  onClick={() => onSelect(conn)}
                  className={`
                    flex items-start gap-3 p-4 cursor-pointer transition-colors
                    ${isSelected ? "bg-primary/5 hover:bg-primary/10" : "hover:bg-muted/50"}
                  `}
                >
                  <div className="relative shrink-0">
                    <Avatar className="h-10 w-10 border">
                      <AvatarFallback className={isSelected ? "bg-tag-bg text-tag-text" : ""}>
                        {partner?.first_name?.[0]}{partner?.last_name?.[0]}
                      </AvatarFallback>
                    </Avatar>
                    {conn.unread_count > 0 && (
                      <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-primary border-2 border-white" />
                    )}
                  </div>
                  
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-baseline mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`font-medium truncate ${isSelected ? "text-tag-text" : ""}`}>
                          {partner?.first_name} {partner?.last_name}
                        </span>
                        {conn.is_team_connection && (
                          <Badge variant="secondary" className="h-3.5 px-1 text-[8px] bg-indigo-50 text-indigo-700 border-indigo-100 flex gap-0.5 items-center font-normal uppercase tracking-wider">
                            <Users className="h-2 w-2" /> Team
                          </Badge>
                        )}
                      </div>
                      {conn.last_message_at && (
                        <span className="text-[10px] text-muted-foreground shrink-0">
                          {formatDistanceToNow(new Date(conn.last_message_at), { addSuffix: false })}
                        </span>
                      )}
                    </div>
                    
                    <div className="flex items-center justify-between">
                      <p className="text-xs text-muted-foreground truncate pr-2">
                        {conn.deal?.startup?.name || "Connected"}
                      </p>
                      {conn.unread_count > 0 && (
                        <Badge variant="default" className="h-5 w-5 p-0 flex items-center justify-center rounded-full text-[10px]">
                          {conn.unread_count}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
