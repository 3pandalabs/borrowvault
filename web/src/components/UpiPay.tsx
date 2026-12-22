"use client";

import QRCode from "qrcode";
import { Copy, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import type { PaymentInstruction, Rail } from "@/lib/types";
import { Button } from "./ui/button";

const OPEN_LABEL: Record<Rail, string> = {
  upi: "Open UPI app",
  venmo: "Open Venmo",
  cashapp: "Open Cash App",
  paypal: "Open PayPal",
  zelle: "",
};

/**
 * A payment instruction rendered for the payee's rail. UPI shows a QR (scan with
 * any UPI app) + an "Open UPI app" deep link; US rails (Venmo/Cash App/PayPal)
 * show an "Open <app>" link; Zelle has no link, so the handle is copy-to-pay.
 * Money always goes straight to the handle — BorrowVault never touches it.
 */
export function UpiPay({ payment, label }: { payment: PaymentInstruction; label: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const isUpi = payment.rail === "upi";
  const amount = `${isUpi ? "₹" : "$"}${(payment.amountMinor / 100).toLocaleString(isUpi ? "en-IN" : "en-US", { minimumFractionDigits: 2 })}`;

  useEffect(() => {
    if (!isUpi || !payment.link) {
      // Clear a stale QR when the rail/link changes to one with no QR (e.g. Zelle).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setQr(null);
      return;
    }
    let alive = true;
    QRCode.toDataURL(payment.link, { margin: 1, width: 220 }).then(
      (url) => alive && setQr(url),
      () => alive && setQr(null),
    );
    return () => {
      alive = false;
    };
  }, [payment.link, isUpi]);

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-line p-4 sm:flex-row sm:items-center">
      {isUpi ? (
        <div className="hidden shrink-0 sm:block">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- generated data URL
            <img src={qr} alt={`UPI QR code: ${label}`} width={160} height={160} className="rounded-lg border border-line" />
          ) : (
            <div className="size-40 animate-pulse rounded-lg bg-zinc-100" />
          )}
        </div>
      ) : null}
      <div className="min-w-0 flex-1 space-y-2 text-sm">
        <p className="font-medium">{label}</p>
        <p className="text-2xl font-semibold">{amount}</p>
        <p className="flex items-center gap-2 text-fg-muted">
          To <span className="font-mono text-fg">{payment.handle}</span>
          <button
            type="button"
            aria-label="Copy payee handle"
            onClick={() => {
              navigator.clipboard?.writeText(payment.handle).then(() => setCopied(true), () => undefined);
            }}
          >
            <Copy className="size-3.5" />
          </button>
          {copied ? <span className="text-xs text-accent">Copied</span> : null}
        </p>
        <p className="text-xs text-fg-muted">{payment.text}</p>
        {isUpi ? <p className="hidden text-xs text-fg-muted sm:block">Scan with any UPI app (GPay, PhonePe, Paytm, BHIM).</p> : null}
        {payment.link ? (
          <a href={payment.link} target="_blank" rel="noopener noreferrer">
            <Button type="button" size="sm" variant="dark">
              <Smartphone /> {OPEN_LABEL[payment.rail]}
            </Button>
          </a>
        ) : (
          <p className="text-xs font-medium text-fg">Open Zelle in your bank app and send to the handle above.</p>
        )}
      </div>
    </div>
  );
}
