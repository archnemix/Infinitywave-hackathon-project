import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ShifaCare Family Clinic — AI Booking Assistant",
  description:
    "Chat with the ShifaCare assistant to book, reschedule or cancel appointments. ShifaCare Family Clinic, Islamabad.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
