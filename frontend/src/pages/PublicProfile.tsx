import { useEffect, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { dealService } from "@/services/dealService";
import { investorDealService, InvestmentThesisFE } from "@/services/investorDealService";
import { useAuth } from "@/contexts/AuthContext";
import { UserRole } from "@/types/user";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { BRAND } from "@/config/brand";
import { 
  Loader2, 
  Linkedin, 
  Globe, 
  Mail, 
  MapPin, 
  Briefcase, 
  Building2, 
  ArrowLeft,
  ArrowUpRight,
  ShieldCheck,
  Target,
  Zap
} from "lucide-react";

export default function PublicProfile() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user: authUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<any>(null);
  const [thesis, setThesis] = useState<InvestmentThesisFE | null>(null);

  useEffect(() => {
    if (id) {
      setUser(null);
      setThesis(null);
      fetchProfile();
    }
  }, [id, authUser?.id]);

  const fetchProfile = async () => {
    try {
      setLoading(true);
      const userData = await dealService.getUserProfile(id!);
      setUser(userData);
      
      if (userData.roles?.includes("investor")) {
        const thesisData = await investorDealService.getInvestmentThesis(id!);
        setThesis(thesisData);
      }
    } catch (e) {
      console.error("Failed to load profile", e);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-4rem)]">
        <Loader2 className="h-8 w-8 animate-spin text-tag-text" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[calc(100vh-4rem)]">
        <h2 className="text-2xl font-bold">Profile Not Found</h2>
        <Button onClick={() => navigate(-1)} className="mt-4">
          Go Back
        </Button>
      </div>
    );
  }

  const isInvestor = user.roles?.includes("investor");
  const isFounder = user.roles?.includes("startup");

  return (
    <div className="max-w-5xl mx-auto p-8 space-y-8 animate-in fade-in duration-500">
      {/* Navigation */}
      <button 
        onClick={() => navigate(-1)} 
        className="inline-flex items-center text-sm text-muted-foreground hover:text-tag-text transition-colors bg-transparent border-none cursor-pointer p-0"
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        Back
      </button>

      {/* Header Section */}
      <div className="flex flex-col md:flex-row items-center md:items-start gap-8 bg-card p-8 rounded-2xl border shadow-sm">
        <Avatar className="h-32 w-32 border-4 border-background shadow-xl">
          <AvatarImage src={user.user_avatar} />
          <AvatarFallback className="text-3xl bg-primary text-primary-foreground">
            {user.first_name?.[0]}{user.last_name?.[0]}
          </AvatarFallback>
        </Avatar>

        <div className="flex-1 text-center md:text-left space-y-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-extrabold tracking-tight">
              {user.first_name} {user.last_name}
            </h1>
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 mt-2">
              {user.roles?.map((role: string) => (
                <Badge key={role} variant="secondary" className="capitalize">
                  {role === 'startup' ? 'Founder' : role}
                </Badge>
              ))}
              {user.profile_metadata?.job_title && (
                <Badge variant="outline" className="bg-muted/50">
                  {user.profile_metadata.job_title}
                </Badge>
              )}
            </div>
          </div>

          <div className="flex flex-wrap justify-center md:justify-start gap-4 text-sm text-muted-foreground">
            {user.profile_metadata?.location && (
              <div className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4" />
                {user.profile_metadata.location}
              </div>
            )}
            {user.organization_name && (
              <div className="flex items-center gap-1.5">
                <Building2 className="h-4 w-4" />
                {user.organization_name}
              </div>
            )}
            {authUser?.roles?.includes(UserRole.ADMIN) && (
              <div className="flex items-center gap-1.5">
                <Mail className="h-4 w-4" />
                {user.email}
              </div>
            )}
          </div>

          <div className="flex justify-center md:justify-start gap-3">
            {user.user_linkedin && (
              <Button asChild variant="outline" size="sm" className="rounded-full">
                <a href={user.user_linkedin} target="_blank" rel="noreferrer">
                  <Linkedin className="mr-2 h-4 w-4 text-[#0077b5]" />
                  LinkedIn
                </a>
              </Button>
            )}
            {user.organization_website && (
              <Button asChild variant="outline" size="sm" className="rounded-full">
                <a href={user.organization_website} target="_blank" rel="noreferrer">
                  <Globe className="mr-2 h-4 w-4" />
                  Website
                </a>
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Main Info */}
        <div className="lg:col-span-2 space-y-8">
          {/* Bio Section */}
          <Card className="border-none shadow-none bg-transparent">
            <CardHeader className="px-0">
              <CardTitle className="text-xl flex items-center gap-2">
                <Zap className="h-5 w-5 text-primary" />
                About
              </CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              <p className="text-muted-foreground leading-relaxed text-lg">
                {user.user_bio || `No biography provided. This user is a dedicated member of the ${BRAND.name} community.`}
              </p>
            </CardContent>
          </Card>

          {/* Investment Thesis (Only for Investors) */}
          {isInvestor && thesis && (
            <Card className="border-primary/10 bg-primary/[0.02]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Target className="h-5 w-5 text-primary" />
                  Investment Thesis
                </CardTitle>
                <CardDescription>Target criteria for potential investments</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Sectors</h4>
                    <div className="flex flex-wrap gap-2">
                      {thesis.sectors?.map(s => (
                        <Badge key={s} variant="outline" className="bg-background">{s}</Badge>
                      )) || <span className="text-sm text-muted-foreground italic">Generalist</span>}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Stages</h4>
                    <div className="flex flex-wrap gap-2">
                      {thesis.stages?.map(s => (
                        <Badge key={s} variant="outline" className="bg-background">{s}</Badge>
                      )) || <span className="text-sm text-muted-foreground italic">Any Stage</span>}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Geographies</h4>
                    <div className="flex flex-wrap gap-2">
                      {thesis.regions?.map(r => (
                        <Badge key={r} variant="outline" className="bg-background">{r}</Badge>
                      ))}
                      {thesis.countries?.map(c => (
                        <Badge key={c} variant="outline" className="bg-background">{c}</Badge>
                      ))}
                      {!thesis.regions?.length && !thesis.countries?.length && (
                        <span className="text-sm text-muted-foreground italic">Global focus</span>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Criteria</h4>
                    <div className="space-y-1">
                      {thesis.pre_product && <Badge variant="secondary" className="mr-2">Pre-product</Badge>}
                      {thesis.pre_revenue && <Badge variant="secondary" className="mr-2">Pre-revenue</Badge>}
                      {thesis.minimum_revenue && <div className="text-sm">Min Revenue: {thesis.minimum_revenue}</div>}
                    </div>
                  </div>
                </div>

                {thesis.additional_criteria && (
                  <>
                    <Separator className="bg-primary/10" />
                    <div className="space-y-2">
                      <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Additional Notes</h4>
                      <p className="text-sm text-muted-foreground italic leading-relaxed">
                        {thesis.additional_criteria}
                      </p>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Sidebar Info */}
        <div className="space-y-8">
          {/* Trust Badge */}
          <Card className="bg-badge-bg border-badge-text/20">
            <CardContent className="pt-6 flex flex-col items-center text-center space-y-3">
              <div className="h-12 w-12 rounded-full bg-primary flex items-center justify-center">
                <ShieldCheck className="h-6 w-6 text-primary-foreground" />
              </div>
              <div>
                <h4 className="font-bold text-foreground">Verified Connection</h4>
                <p className="text-xs text-badge-text mt-1">
                  You are actively connected with this member on {BRAND.name}.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Quick Stats/Details */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Member Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex justify-between items-center text-sm">
                <span className="text-muted-foreground flex items-center gap-2">
                  <Briefcase className="h-4 w-4" />
                  Role
                </span>
                <span className="font-medium">{user.profile_metadata?.job_title || (isInvestor ? "Investor" : isFounder ? "Founder" : "Member")}</span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-muted-foreground flex items-center gap-2">
                  <Building2 className="h-4 w-4" />
                  Organization
                </span>
                <span className="font-medium">{user.organization_name || "—"}</span>
              </div>
              <Separator />
              <div className="pt-2">
                 <Button asChild variant="outline" className="w-full">
                    <Link to={`/connections`}>
                      <MessageSquare className="mr-2 h-4 w-4" />
                      Message Connection
                    </Link>
                 </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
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
