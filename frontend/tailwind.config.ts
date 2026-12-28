import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: "#050810",
          900: "#070B14",
          850: "#0B1120",
          800: "#111827",
          700: "#1E293B",
        },
        ivory: {
          50: "#FDFCF9",
          100: "#FAF9F6",
          200: "#F3EFE6",
          300: "#E7E0D2",
        },
        navy: {
          950: "#070B14",
          900: "#0F172A",
          800: "#1E293B",
          700: "#334155",
        },
        saffron: {
          50: "#FFFBEB",
          100: "#FEF3C7",
          400: "#FBBF24",
          500: "#F59E0B",
          600: "#D97706",
          700: "#B45309",
        },
        verified: {
          50: "#ECFDF5",
          100: "#D1FAE5",
          500: "#10B981",
          600: "#059669",
          700: "#047857",
        },
      },
      fontFamily: {
        display: ['"Newsreader"', "Georgia", '"Times New Roman"', "serif"],
        sans: [
          '"Plus Jakarta Sans"',
          '"Noto Sans Devanagari"',
          '"Noto Sans Telugu"',
          '"Noto Sans Tamil"',
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        mono: [
          '"JetBrains Mono"',
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
      keyframes: {
        orbPulse: {
          "0%, 100%": {
            transform: "scale(1)",
            opacity: "0.85",
          },
          "50%": {
            transform: "scale(1.08)",
            opacity: "1",
          },
        },
        scanLine: {
          "0%": {
            transform: "translateY(-10%)",
            opacity: "0",
          },
          "15%": {
            opacity: "1",
          },
          "85%": {
            opacity: "1",
          },
          "100%": {
            transform: "translateY(110%)",
            opacity: "0",
          },
        },
        shimmer: {
          "0%": {
            backgroundPosition: "-200% 0",
          },
          "100%": {
            backgroundPosition: "200% 0",
          },
        },
        float: {
          "0%, 100%": {
            transform: "translateY(0px)",
          },
          "50%": {
            transform: "translateY(-6px)",
          },
        },
        fadeUp: {
          "0%": {
            opacity: "0",
            transform: "translateY(10px)",
          },
          "100%": {
            opacity: "1",
            transform: "translateY(0)",
          },
        },
      },
      animation: {
        "orb-pulse": "orbPulse 3.2s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "scan-line": "scanLine 2.4s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite",
        shimmer: "shimmer 2.2s linear infinite",
        float: "float 5s ease-in-out infinite",
        "fade-up": "fadeUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) both",
      },
    },
  },
  plugins: [],
};

export default config;
