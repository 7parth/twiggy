import type { Metadata } from "next";
import { Fraunces, Plus_Jakarta_Sans } from "next/font/google";
import { TwiggyProvider } from "@/components/TwiggyProvider";
import { connection } from "next/server";
import { auth } from "@/lib/auth/server";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  style: ["normal", "italic"],
  variable: "--font-fraunces",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Twiggy Genie — Safe AI Food Ordering Across 6 Cities",
  description:
    "Order from 120 open Indian kitchens through Genie or any MCP assistant with diet, allergen, budget, and confirmation guardrails enforced in code.",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${jakarta.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[var(--bg)] text-[var(--ink)] flex flex-col">
        <TwiggyProvider authEnabled={Boolean(auth)}>{children}</TwiggyProvider>
      </body>
    </html>
  );
}
