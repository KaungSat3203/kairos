import type { Metadata } from "next";
import { Sora } from "next/font/google";
import QueryProvider from "@/components/query-provider";
import "./globals.css";

const sora = Sora({
  variable: "--font-sora",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Kairos — Your AI productivity agent",
  description:
    "Tell Kairos what you need to get done. It organizes your tasks, plans your schedule, and takes care of the details.",
  icons: {
    icon: [{ url: "/Kairos.svg", type: "image/svg+xml" }],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sora.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
