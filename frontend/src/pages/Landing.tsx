import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { ArrowRight, Upload, Shield, Zap } from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"
import { useAuth } from "@/contexts/AuthContext"
import { BRAND } from "@/config/brand"
import { ThemeToggle } from "@/components/ThemeToggle"

type Persona = "founder" | "investor"

const Landing = () => {
  const [persona, setPersona] = useState<Persona>("founder")
  const { user, logout, getRedirectPath } = useAuth()
  const navigate = useNavigate()

  // L1 (positioning line)
  const identityLine =
    `${BRAND.name} helps founders & investors 10x connections, find winning startups and get deals done.`

  // Exact copy from the screenshot
  const copy = {
    founder: {
      headline:
        "The single platform to get diligence ready, streamline fundraising, and manage your investor pipeline.",
      sub:
        "Our AI builds your deal page and dataroom. Invite investors to your deal and track your fundraise with powerful analytics.",
      ctaPrimary: { label: "Start raising", to: "/signup?role=founder" },
    },
    investor: {
      headline:
        "The single platform for limitless dealflow, automated deal screening & completing your next deal.",
      sub:
        `Curated dealflow from ${BRAND.name} (or bring your own pipeline). Our AI synthesizes every deal so you can focus on being a great investor.`,
      ctaPrimary: { label: "Find your next deal", to: "/signup?role=investor" },
    },
  } as const

  const active = copy[persona]
  const isFounder = persona === "founder"

  const primaryTo = user
    ? isFounder
      ? "/deals/new"
      : getRedirectPath()
    : active.ctaPrimary.to

  return (
    <div className="min-h-screen bg-background">
      {/* Navigation */}
      <nav className="border-b border-border bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <div className="flex items-center">
              <h1 className="brand-mark text-3xl leading-none text-foreground">{BRAND.name}</h1>
            </div>
            <div className="flex items-center space-x-4">
              <ThemeToggle />
              {user ? (
                <>
                  <span className="text-sm text-muted-foreground">Hi, {user.first_name}</span>
                  <Button
                    variant="ghost"
                    onClick={async () => {
                      await logout()
                      navigate("/login", { replace: true })
                    }}
                  >
                    Log out
                  </Button>
                </>
              ) : (
                <>
                  <Link to="/login">
                    <Button variant="outline">Log in</Button>
                  </Link>
                  <Link to="/signup">
                    <Button>Sign up</Button>
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="py-28 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto text-center">
          {/* L1 identity statement */}
          <p className="text-base sm:text-lg text-muted-foreground mb-4">{identityLine}</p>

          {/* Persona Toggle */}
          <div className="inline-flex rounded-full border border-border p-1 mb-6 bg-card">
            <button
              onClick={() => setPersona("founder")}
              className={`px-4 py-2 text-sm rounded-full transition ${persona === "founder"
                  ? "bg-primary text-primary-foreground font-medium"
                  : "text-foreground hover:bg-muted font-medium border border-transparent hover:border-border"
                }`}
            >
              For Founders
            </button>
            <button
              onClick={() => setPersona("investor")}
              className={`px-4 py-2 text-sm rounded-full transition ${persona === "investor"
                  ? "bg-primary text-primary-foreground font-medium"
                  : "text-foreground hover:bg-muted font-medium border border-transparent hover:border-border"
                }`}
            >
              For Investors
            </button>
          </div>

          {/* Animated persona content */}
          <AnimatePresence mode="wait">
            <motion.div
              key={persona}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25 }}
            >
              <h1 className="text-4xl sm:text-6xl font-bold text-foreground mb-6 leading-tight tracking-tight">
                {active.headline}
              </h1>
              <p className="text-lg sm:text-xl text-muted-foreground mb-10 max-w-3xl mx-auto leading-relaxed">
                {active.sub}
              </p>

              <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
                <Link to={primaryTo}>
                  <Button size="lg" className="min-w-[220px] h-12 text-base font-medium px-8">
                    {active.ctaPrimary.label}
                    <ArrowRight className="ml-2 h-5 w-5" />
                  </Button>
                </Link>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      {/* Features Section (kept as-is for structure) */}
      <section className="py-24 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-4xl font-bold text-foreground mb-6">Built for founders and investors</h2>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              Whether you’re fundraising or looking for your next deal, {BRAND.name} gets you to faster outcomes.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6 lg:gap-8">
            {/* Founders */}
            <Link to="/founders" className="group block h-full">
              <div className="h-full rounded-2xl border bg-card p-6 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:border-primary/40">
                <div className="flex h-full flex-col items-center text-center">
                  <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-primary/25 to-primary/60 text-primary shadow-md">
                    <Upload className="h-7 w-7" />
                  </div>
                  <h3 className="text-xl font-semibold mb-2">For Founders</h3>
                  <p className="text-sm text-muted-foreground mb-6">
                    Raise faster with AI deal pages &amp; analytics.
                  </p>
                  <ul className="mt-auto space-y-2 text-sm text-left w-full max-w-xs">
                    <li className="flex items-start gap-2">
                      <span className="mt-1 h-2 w-2 rounded-full bg-primary" />
                      Easy deal page &amp; dataroom setup
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="mt-1 h-2 w-2 rounded-full bg-primary" />
                      Invite investors to review
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="mt-1 h-2 w-2 rounded-full bg-primary" />
                      Analytics &amp; investor feedback
                    </li>
                  </ul>
                </div>
              </div>
            </Link>

            {/* Connectors */}
            <Link to="/connectors" className="group block h-full">
              <div className="h-full rounded-2xl border bg-card p-6 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:border-primary/40">
                <div className="flex h-full flex-col items-center text-center">
                  <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-primary/25 to-primary/60 text-primary shadow-md">
                    <Shield className="h-7 w-7" />
                  </div>
                  <h3 className="text-xl font-semibold mb-2">For Connectors</h3>
                  <p className="text-sm text-muted-foreground mb-6">Turn your network into outcomes.</p>
                  <ul className="mt-auto space-y-2 text-sm text-left w-full max-w-xs">
                    <li className="flex items-start gap-2">
                      <span className="mt-1 h-2 w-2 rounded-full bg-primary" />
                      Share deals with the community
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="mt-1 h-2 w-2 rounded-full bg-primary" />
                      Help founders and investors get connected
                    </li>
                  </ul>
                </div>
              </div>
            </Link>

            {/* Investors */}
            <Link to="/investors" className="group block h-full">
              <div className="h-full rounded-2xl border bg-card p-6 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:border-primary/40">
                <div className="flex h-full flex-col items-center text-center">
                  <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-primary/25 to-primary/60 text-primary shadow-md">
                    <Zap className="h-7 w-7" />
                  </div>
                  <h3 className="text-xl font-semibold mb-2">For Investors</h3>
                  <p className="text-sm text-muted-foreground mb-6">Smarter dealflow. Less sifting.</p>
                  <ul className="mt-auto space-y-2 text-sm text-left w-full max-w-xs">
                    <li className="flex items-start gap-2">
                      <span className="mt-1 h-2 w-2 rounded-full bg-primary" />
                      Discover new deals or bring your own pipeline
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="mt-1 h-2 w-2 rounded-full bg-primary" />
                      No more manual pitch deck reviews
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="mt-1 h-2 w-2 rounded-full bg-primary" />
                      AI deal scores and summaries to help you prioritise
                    </li>
                  </ul>
                </div>
              </div>
            </Link>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 px-4 sm:px-6 lg:px-8 bg-muted/20">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-4xl font-bold text-foreground mb-6">Ready to get started?</h2>
          <p className="text-xl text-muted-foreground mb-12 leading-relaxed">
            Join startups and investors using {BRAND.name} to move faster together.
          </p>
          <Link to={primaryTo}>
            <Button size="lg" className="h-12 text-base font-medium px-8">
              {active.ctaPrimary.label}
              <ArrowRight className="ml-2 h-5 w-5" />
            </Button>
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border bg-card py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center text-muted-foreground">
            <p>&copy; 2025 {BRAND.name}. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default Landing
