import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { 
  X, 
  MapPin, 
  Briefcase, 
  Linkedin, 
  Globe, 
  FileText,
  Building2,
  Mail
} from "lucide-react";
import { Link } from "react-router-dom";

interface UserProfileSidebarProps {
  user: any;
  deal?: any; // Contextual deal
  onClose: () => void;
  isTeamConnection?: boolean;
}

export function UserProfileSidebar({ user, deal, onClose, isTeamConnection }: UserProfileSidebarProps) {
  if (!user) return null;

  return (
    <div className="h-full flex flex-col bg-background border-l w-80 shrink-0">
      <div className="h-14 border-b flex items-center justify-between px-4 shrink-0">
        <span className="font-medium text-sm">Profile Details</span>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      
      <div className="flex-1 overflow-y-auto p-6 scrollbar-thin">
        <div className="flex flex-col items-center text-center">
          <Avatar className="h-20 w-20 mb-4">
            <AvatarImage src={user.avatar_url} />
            <AvatarFallback className="text-xl bg-primary text-primary-foreground">
              {user.first_name?.[0]}{user.last_name?.[0]}
            </AvatarFallback>
          </Avatar>
          
          <h2 className="text-xl font-bold">{user.first_name} {user.last_name}</h2>
          <p className="text-muted-foreground text-sm mt-1">{user.organization_name || user.email}</p>
          
          <div className="flex gap-2 mt-4">
            {user.linkedin_url && (
              <a href={user.linkedin_url} target="_blank" rel="noreferrer">
                <Button variant="outline" size="sm" className="h-8 w-8 p-0 rounded-full">
                  <Linkedin className="h-4 w-4 text-[#0077b5]" />
                </Button>
              </a>
            )}
            <a href={`mailto:${user.email}`}>
              <Button variant="outline" size="sm" className="h-8 w-8 p-0 rounded-full">
                <Mail className="h-4 w-4" />
              </Button>
            </a>
          </div>

          <Button asChild variant="outline" size="sm" className="mt-6 w-full rounded-full">
            <Link to={`/profile/${user.id}`}>
              View Full Profile
            </Link>
          </Button>
        </div>

        <Separator className="my-6" />

        <div className="space-y-6">
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">About</h4>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {user.bio || "No bio available."}
            </p>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Details</h4>
            
            {user.location && (
              <div className="flex items-center gap-3 text-sm">
                <MapPin className="h-4 w-4 text-muted-foreground" />
                <span>{user.location}</span>
              </div>
            )}
            
            {user.role_title && (
              <div className="flex items-center gap-3 text-sm">
                <Briefcase className="h-4 w-4 text-muted-foreground" />
                <span>{user.role_title}</span>
              </div>
            )}

            {deal && deal.startup && (
              <div className="flex items-start gap-3 text-sm">
                <Building2 className="h-4 w-4 text-muted-foreground mt-0.5" />
                <div>
                  <span className="block font-medium">
                    {isTeamConnection ? "Co-founder / Team Member" : "Connected via Deal"}
                  </span>
                  <Link to={`/deals/${deal.id}`} className="text-tag-text hover:underline flex items-center gap-1 mt-0.5">
                    {deal.startup.name} 
                    <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ArrowUpRight(props: any) {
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
      <path d="M7 7h10v10" />
      <path d="M7 17L17 7" />
    </svg>
  );
}
