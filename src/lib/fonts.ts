import { Plus_Jakarta_Sans } from "next/font/google";

/** Plus Jakarta Sans: friendly, modern SaaS face. next/font downloads it at build time and serves it from this site, so no visitor data goes to a font CDN. */
export const sans = Plus_Jakarta_Sans({
    subsets: ["latin"],
    display: "swap",
    variable: "--font-sans",
    fallback: ["system-ui", "Segoe UI", "Roboto", "sans-serif"],
});
