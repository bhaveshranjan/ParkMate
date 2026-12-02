import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "parkmate — parking that fits your day",
  description: "Find or share flexible parking spaces near home and work.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
