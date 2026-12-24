import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        obsidian: "#0F1216",
        panel: "#171B21",
        crisp: "#F5F7FA",
        slateMuted: "#9AA5B4",
        crimson: "#D91E46"
      },
      borderRadius: {
        panel: "12px"
      },
      backgroundImage: {
        "architectural-grid":
          "linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.04) 1px, transparent 1px)"
      },
      backgroundSize: {
        "architectural-grid": "48px 48px"
      }
    }
  },
  plugins: []
};

export default config;
