import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import PwaRegister from "@/components/pwa/PwaRegister";
import { WorkspaceProvider } from "@/context/WorkspaceContext";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "RecallRead AI – Read More. Understand Better. Remember Longer.",
  description:
    "RecallRead AI is your digital library, intelligent PDF reader, image tutor, and personal AI learning assistant.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#7c3aed",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-[#0b0d12]">
        <PwaRegister />
        <WorkspaceProvider>{children}</WorkspaceProvider>
      </body>
    </html>
  );
}
