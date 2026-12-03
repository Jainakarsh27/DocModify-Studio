import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import AppNavbar from "@/components/AppNavbar";
import { AppProvider } from "@/context/AppContext";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrains = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "DocModify Studio — Exact-Style AI PDF & Document Platform",
  description:
    "Edit PDFs, Scanned Image PDFs, Word, Excel, PowerPoint, and PNG/JPG documents preserving exact font, size, color, and layout.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${inter.variable} ${jetbrains.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-gradient-to-br from-indigo-50 via-purple-50/50 to-rose-50/40 dark:from-[#0b0d14] dark:via-[#101322] dark:to-[#131020] text-slate-900 dark:text-slate-100 transition-colors">
        <AppProvider>
          <AppNavbar />
          <div className="flex-1 flex flex-col">{children}</div>
        </AppProvider>
      </body>
    </html>
  );
}
