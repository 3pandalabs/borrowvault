import type { Metadata } from "next";
import Link from "next/link";
import { Backdrop } from "@/components/Backdrop";
import { Mail, SUPPORT_EMAIL } from "@/components/legal";
import { Logo } from "@/components/Wordmark";
import { ContactForm } from "./ContactForm";

export const metadata: Metadata = {
  title: "Contact us",
  description: "Contact BorrowVault: questions, payments and deposits, safety reports, or deleting your data.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <div className="relative">
      <Backdrop />
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <Logo />
        <nav className="flex gap-4 text-sm text-fg-muted">
          <Link href="/privacy" className="hover:text-fg">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-fg">
            Terms
          </Link>
        </nav>
      </header>
      <main className="mx-auto max-w-2xl px-4 pb-20">
        <article className="rounded-3xl border border-line bg-white/90 p-6 backdrop-blur-sm sm:p-10">
          <h1 className="text-3xl font-semibold tracking-tight text-fg">Contact us</h1>
          <div className="mt-4 space-y-3 text-[15px] leading-7 text-fg">
            <p>
              Send us a message below, or email <Mail to={SUPPORT_EMAIL} /> directly. We&apos;ll reply by email.
            </p>
            <p className="text-sm text-fg-muted">
              Want your details removed, or can&apos;t sign in? Pick &ldquo;Delete my data&rdquo; and include the email on your account.
            </p>
          </div>
          <div className="relative mt-8">
            <ContactForm />
          </div>
        </article>
      </main>
    </div>
  );
}
