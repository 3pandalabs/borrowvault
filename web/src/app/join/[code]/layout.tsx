import type { Metadata } from "next";

// Invite links are shared privately: never indexed.
export const metadata: Metadata = { title: "Join your society", robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
