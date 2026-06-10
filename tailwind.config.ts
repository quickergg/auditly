// tailwind.config.ts
import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50:  "#FDF2F2",
          100: "#FBE8E8",
          200: "#F5C6C6",
          300: "#D97070",
          400: "#A30000",
          500: "#8A0000",
          600: "#800000",
          700: "#660000",
          800: "#4D0000",
          900: "#330000",
        },
        navy: {
          50:  "#EEF1F7",
          100: "#D6DDF0",
          300: "#5B74B8",
          500: "#2D4A8A",
          600: "#1A2B4C",
          700: "#142240",
          900: "#0A1120",
        },
        gold: {
          300: "#E8CC6B",
          400: "#D4AF37",
        },
      },
      boxShadow: {
        xs:           "0 1px 2px rgba(0,0,0,0.05)",
        card:         "0 1px 3px rgba(0,0,0,0.06), 0 4px 16px rgba(0,0,0,0.05)",
        "card-hover": "0 4px 12px rgba(0,0,0,0.08), 0 8px 20px rgba(0,0,0,0.10)",
        sidebar:      "2px 0 12px rgba(0,0,0,0.06)",
        dropdown:     "0 4px 6px rgba(0,0,0,0.04), 0 10px 24px rgba(0,0,0,0.08)",
        modal:        "0 20px 60px rgba(0,0,0,0.15), 0 8px 24px rgba(0,0,0,0.10)",
      },
      borderRadius: {
        "2xl": "16px",
        "3xl": "20px",
      },
    },
  },
  plugins: [],
};

export default config;
