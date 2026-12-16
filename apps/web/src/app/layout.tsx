import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import { WebAnalytics } from "@/components/analytics";
import { TRPCReactProvider } from "@/trpc/client";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  axes: ["opsz"],
  display: "swap",
});

/** Origem das URLs absolutas (Open Graph). Um `APP_URL` mal escrito cai no domínio de produção. */
function metadataBase(): URL {
  try {
    return new URL(process.env.APP_URL?.trim() || "https://nutrindo.app.br");
  } catch {
    return new URL("https://nutrindo.app.br");
  }
}

export const metadata: Metadata = {
  metadataBase: metadataBase(),
  title: { default: "Nutrindo", template: "%s · Nutrindo" },
  description: "Conecta nutricionistas e pacientes: dietas, calorias e macros de forma simples.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${inter.variable} ${newsreader.variable}`}>
      <body className="min-h-dvh bg-bg font-sans text-text antialiased">
        <TRPCReactProvider>{children}</TRPCReactProvider>
        <WebAnalytics />
      </body>
    </html>
  );
}
