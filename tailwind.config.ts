import type { Config } from "tailwindcss";
export default {
 darkMode: "class", content:["./app/**/*.{ts,tsx}","./components/**/*.{ts,tsx}"],
 theme:{extend:{colors:{background:"var(--bg)",foreground:"var(--text)",card:"var(--card)",border:"var(--line)",muted:"var(--muted)",primary:"var(--accent)",secondary:"var(--soft)"},borderRadius:{lg:"10px"}}},plugins:[]
} satisfies Config;
