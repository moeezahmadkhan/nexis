import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useEffect, useRef, useState } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { useNavigate, Link, useSearchParams } from "react-router-dom"
import { Loader2, ArrowLeft, Eye, EyeOff } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { authService } from "@/services/authService"
import { BRAND } from "@/config/brand"
import { ThemeToggle } from "@/components/ThemeToggle"

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined

const Login = () => {
  const [email, setEmail] = useState("")
  const [loading, setLoading] = useState(false);
  const [password, setPassword] = useState("")
  const [googleLoading, setGoogleLoading] = useState(false)
  const [gisReady, setGisReady] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  const { login, adoptTokenSession, refreshMe, initializing } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()
  const [search] = useSearchParams();

  const inviteTokenFromUrl = search.get("invite") || null;
  const inviteDeckFromUrl = search.get("deck") || null;
  const next = search.get("next");

  useEffect(() => {
    if (inviteTokenFromUrl) localStorage.setItem("dx.inviteToken", inviteTokenFromUrl);
    if (inviteDeckFromUrl) localStorage.setItem("dx.inviteDeck", inviteDeckFromUrl);
  }, [inviteTokenFromUrl, inviteDeckFromUrl]);

  const redirectAfterLogin = async () => {
    // Ensure we have a fresh user session, then always land on Deals
    try {
      await refreshMe();
    } catch {
      // ignore refresh errors; we still have a token from login
    }
    window.location.href = next || "/deals";
  };

  const googleBtnHost = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return
    const existing = document.getElementById("google-identity")
    const onLoad = () => {
      try {
        const google = (window as any).google
        if (!google?.accounts?.id) return
        google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: async (resp: { credential?: string }) => {
            if (!resp?.credential) {
              setGoogleLoading(false)
              toast({ title: "Google sign-in failed", description: "No credential received.", variant: "destructive" })
              return
            }
            try {
              setGoogleLoading(true);
              const { token } = await authService.googleLogin({ credential: resp.credential })
              await adoptTokenSession(token);
              toast({ title: "Login Successful", description: "Welcome back!" });
              await redirectAfterLogin();
            } catch (err: any) {
              toast({ title: "Google login failed", description: err?.message || "Something went wrong", variant: "destructive" })
            } finally {
              setGoogleLoading(false);
            }
          },
        })
        setGisReady(true)
      } catch (e) {
        console.error("[Google Login] init error:", e)
      }
    }
    if (existing) onLoad()
    else {
      const script = document.createElement("script")
      script.src = "https://accounts.google.com/gsi/client"
      script.async = true
      script.id = "google-identity"
      script.onload = onLoad
      document.head.appendChild(script)
    }
  }, [refreshMe])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      await login(email, password);
      toast({ title: "Login Successful", description: "Welcome back!" });
      await redirectAfterLogin();
    } catch {
      toast({ title: "Login Failed", description: "Invalid email or password", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleClick = () => {
    if (!GOOGLE_CLIENT_ID) return
    if (!(window as any).google?.accounts?.id || !gisReady) return
    setGoogleLoading(true)
      ; (window as any).google.accounts.id.prompt((n: any) => {
        if ((n?.isNotDisplayed && n.isNotDisplayed()) || (n?.isSkippedMoment && n.isSkippedMoment())) {
          setGoogleLoading(false)
        }
      })
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <Card className="w-full max-w-md">
        <CardHeader className="text-center space-y-2">
          <div className="brand-mark text-4xl leading-none text-foreground">{BRAND.name}</div>
          <CardTitle className="text-2xl">Welcome back</CardTitle>
          <CardDescription>Sign in to your {BRAND.name} account</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <Link to="/forgot-password" title="Forgot Password" className="text-xs text-tag-text hover:underline font-medium">Forgot password?</Link>
              </div>
              <div className="relative">
                <Input id="password" type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} required className="pr-10" />
                <button type="button" onClick={() => setShowPassword((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-muted-foreground hover:text-foreground">
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={loading || googleLoading}>
              {loading ? "Signing in..." : "Sign In"}
            </Button>
          </form>
          <div className="mt-3">
            <Button type="button" variant="outline" className="w-full" onClick={handleGoogleClick} disabled={googleLoading || initializing}>
              {googleLoading ? "Connecting to Google..." : "Continue with Google"}
            </Button>
          </div>
          <div className="text-center pt-4 border-t border-border mt-6">
            <p className="text-sm text-muted-foreground">
              Don't have an account? <Link to="/signup" className="text-tag-text hover:underline">Sign up</Link>
            </p>
          </div>
          <div className="text-center pt-2">
            <Link to="/"><Button variant="ghost" size="sm"><ArrowLeft className="mr-2 h-4 w-4" />Back to Home</Button></Link>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export default Login
