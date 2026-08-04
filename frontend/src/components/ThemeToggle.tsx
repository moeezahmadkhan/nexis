import { Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"
import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"

/**
 * Switches between the cream and ink themes.
 *
 * Renders a placeholder of the same size until mounted: the resolved theme is
 * unknown during server-side/first paint, and swapping the icon afterwards
 * would flash the wrong one.
 */
export function ThemeToggle({ className, showLabel = false }: { className?: string; showLabel?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)

  useEffect(() => setMounted(true), [])

  const isDark = resolvedTheme === "dark"

  if (!mounted) {
    return <div className={cn("h-9 w-9", className)} aria-hidden />
  }

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={cn(
        "inline-flex items-center gap-2 rounded-pill border border-border px-3 h-9",
        "text-foreground/80 hover:text-foreground hover:border-ring transition-colors",
        className,
      )}
      // The label names the destination, not the current state, so the
      // control says what happens when it is used.
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Switch to light theme" : "Switch to dark theme"}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      {showLabel && <span className="label-mono">{isDark ? "Light" : "Dark"}</span>}
    </button>
  )
}
