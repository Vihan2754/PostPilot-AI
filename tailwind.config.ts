import type { Config } from "tailwindcss";
const v = (n: string) => `hsl(var(--${n}) / <alpha-value>)`;
export default {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: { extend: {
    colors: { bg: v("bg"), surface: v("surface"), ink: v("ink"), muted: v("muted"), line: v("line"), brand: v("brand"), "brand-ink": v("brand-ink"), warn: v("warn"), danger: v("danger"), good: v("good") },
    fontFamily: { sans: ["var(--font-sans)", "system-ui", "sans-serif"] },
    borderRadius: { DEFAULT: "6px", lg: "10px" },
  } },
} satisfies Config;
