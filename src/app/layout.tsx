import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ServiceWorker } from "@/components/sw";

export const metadata: Metadata = {
  title: "Reliable Tasks",
  description: "Task tracking for Reliable Management & Rentals",
  applicationName: "Reliable Tasks",
  appleWebApp: { capable: true, title: "Reliable Tasks", statusBarStyle: "default" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0f766e",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
