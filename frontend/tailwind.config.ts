// tailwind.config.ts
import type { Config } from "tailwindcss";

// Colours are defined once in src/index.css as HSL triplets and referenced
// here as hsl(var(--token)). That indirection is what lets a single class
// like `bg-card` resolve correctly in both themes — a literal hex here
// cannot respond to a theme change.
const token = (name: string) => `hsl(var(--${name}))`;
const tokenPair = (name: string) => ({
  DEFAULT: token(name),
  foreground: token(`${name}-foreground`),
});

export default {
  // Class-based, driven by next-themes writing `class="dark"` on <html>.
  // Previously "media", which made the 51 dark: variants follow the OS while
  // the :root variables were dark unconditionally — the two disagreed.
  darkMode: "class",
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        // Matched to Pawlyse: Instrument Serif display, Inter Tight body,
        // DM Mono for figures and wide-tracked micro-labels.
        display: ["Instrument Serif", "Georgia", "serif"],
        sans: ["Inter Tight", "Inter", "system-ui", "sans-serif"],
        mono: ["DM Mono", "SFMono-Regular", "ui-monospace", "monospace"],
      },
      colors: {
        background: token("background"),
        foreground: token("foreground"),
        card: tokenPair("card"),
        popover: tokenPair("popover"),
        primary: tokenPair("primary"),
        secondary: tokenPair("secondary"),
        muted: tokenPair("muted"),
        accent: tokenPair("accent"),
        destructive: tokenPair("destructive"),
        success: tokenPair("success"),
        warning: tokenPair("warning"),
        border: token("border"),
        input: token("input"),
        ring: token("ring"),

        // Sidebar reads as its own plane, so it carries a parallel token set.
        sidebar: {
          DEFAULT: token("sidebar-background"),
          background: token("sidebar-background"),
          foreground: token("sidebar-foreground"),
          primary: token("sidebar-primary"),
          "primary-foreground": token("sidebar-primary-foreground"),
          accent: token("sidebar-accent"),
          "accent-foreground": token("sidebar-accent-foreground"),
          border: token("sidebar-border"),
          ring: token("sidebar-ring"),
        },
        // Flat aliases kept because existing markup uses them directly.
        "sidebar-background": token("sidebar-background"),
        "sidebar-foreground": token("sidebar-foreground"),
        "sidebar-accent": token("sidebar-accent"),
        "sidebar-accent-foreground": token("sidebar-accent-foreground"),
        "sidebar-border": token("sidebar-border"),

        // Categorical tokens for tags, badges and status pills.
        "tag-bg": token("tag-bg"),
        "tag-text": token("tag-text"),
        "badge-bg": token("badge-bg"),
        "badge-text": token("badge-text"),
        amber: token("amber"),
        "success-bg": token("success-bg"),
        "destructive-bg": token("destructive-bg"),
        "amber-bg": token("amber-bg"),
        blue: token("blue"),
        "blue-bg": token("blue-bg"),
        violet: token("violet"),
        "violet-bg": token("violet-bg"),
        "accent-purple": token("accent-purple"),
      },
      borderRadius: {
        "p-radius": "var(--radius)",
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        // Pawlyse buttons and chips are full pills.
        pill: "999px",
      },
      letterSpacing: {
        mono: "0.2em",
      },
      boxShadow: {
        // Pawlyse's --shadow-premium, expressed against the ink token.
        premium: "0 25px 50px -12px hsl(var(--foreground) / 0.18)",
        "inner-light": "inset 0 1px 0 0 hsl(var(--foreground) / 0.05)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
