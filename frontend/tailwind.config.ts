// tailwind.config.ts
import type { Config } from "tailwindcss";

export default {
  darkMode: "media",
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"], // Professional Figma Typography
      },
      colors: {
        background: "#0B0F14",
        foreground: "#FFFFFF",
        card: {
          DEFAULT: "#1A1F26",
          foreground: "#FFFFFF",
        },
        primary: {
          DEFAULT: "#234F3E",
          foreground: "#ffffff",
        },
        muted: {
          DEFAULT: "#13171D",
          foreground: "#8E95A1",
        },
        border: "#1E2530",
        // Sidebar active pill
        "sidebar-accent": "#234F3E",
        // Semantic color palette
        "tag-bg":      "#1E3D2A",   // forest green tag background (visible on dark cards)
        "tag-text":    "#4DB88A",   // forest green tag text (lightened for contrast)
        "badge-bg":    "#0C1A11",   // muted dark green for badges/pills (non-interactive)
        "badge-text":  "#3A8866",   // dimmer green text for badges/pills
        amber:         "#E8A838",   // gold — deal status, HOT, financials
        "amber-bg":    "#2A1A08",   // gold badge background
        blue:          "#3B8FE8",   // blue — investor view accents
        "blue-bg":     "#08182A",   // blue badge background
        violet:        "#8B7CF6",   // AI scores, analytics, verified
        "violet-bg":   "#1E1640",   // violet badge background
        "accent-purple": "#9D4EDD",
      },
      borderRadius: {
        "p-radius": "12px", // Your Figma card radius
        lg: "12px",
        md: "10px",
        sm: "8px",
      },
      boxShadow: {
        // The subtle glow for buttons and indicators
        "glow-emerald": "0 0 20px rgba(35, 79, 62, 0.40)",
        "inner-light": "inset 0 1px 0 0 rgba(255, 255, 255, 0.05)",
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
