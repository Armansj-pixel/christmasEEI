import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EEI Event Control Center",
  description: "Platform pengelolaan acara internal Elsewedy Electric Indonesia.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id"><body>{children}</body></html>;
}
