import "dotenv/config";
import { z } from "zod";

// Validated once at import. Every process that touches the database (API,
// Temporal worker, seed) loads this; pure modules (lib/upi, lib/geo,
// booking/nextAction, booking/states) deliberately do not, so unit tests run
// without any environment.
const optional = z.string().optional().default("");

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(8080),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 chars (openssl rand -hex 32)"),

  // The web origin. Used for CORS and for absolute links in emails (password
  // reset). CORS_ORIGINS adds extra comma-separated origins (local dev, previews).
  WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
  CORS_ORIGINS: optional,

  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET: z.string().min(1).default("borrowvault-evidence"),
  R2_ENDPOINT: z.string().url(),

  // Optional: unset → GET /metrics answers 503 and nothing else changes.
  METRICS_TOKEN: optional,

  // Shared org mail gateway. Optional: unset (or a gateway that refuses
  // BorrowVault, which has no verified sender yet) → sends are logged and skipped.
  MAILER_URL: optional,
  MAILER_TOKEN: optional,

  // Direct SMTP (a Gmail app password for 3pandalabs@gmail.com). With SMTP_USER
  // and SMTP_PASS set, mail goes out over SMTP and the gateway is skipped. This
  // exists because the gateway's only Resend domain belongs to RsvpVault.
  // Port 587 (STARTTLS), not 465: Hetzner blocks outbound 25 and 465.
  SMTP_HOST: z.string().default("smtp.gmail.com"),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: optional,
  SMTP_PASS: optional,
  EMAIL_FROM_NAME: z.string().default("BorrowVault"),
  // Visible From address. Defaults to SMTP_USER when unset or not a real address.
  // Over Gmail SMTP this must be a verified "Send mail as" alias of SMTP_USER,
  // or mail is rewritten / fails DMARC (see infra/README.md).
  EMAIL_FROM_ADDRESS: optional,

  // Where the web /contact form relays messages (Reply-To = the sender).
  OPS_EMAIL: z.string().default("support@3pandalabs.com"),

  // Shared with the web Worker (sent as X-Internal-Secret on api-internal calls).
  // Only with it is X-Client-IP trusted for rate-limit keys. Optional.
  INTERNAL_SHARED_SECRET: optional,

  // Cloudflare Turnstile bot check (lib/turnstile.ts). Optional, like the mailer:
  // unset TURNSTILE_SECRET → the check is disabled and signup/join/registration
  // behave exactly as before. When set, those requests must carry a token that
  // siteverify accepts from one of TURNSTILE_HOSTNAMES, so turn it on only once
  // the web is deploying the widget (NEXT_PUBLIC_TURNSTILE_SITE_KEY).
  TURNSTILE_SECRET: optional,
  TURNSTILE_HOSTNAMES: z.string().default("borrowvault.3pandalabs.com"),

  // Expo push service (chat push). Optional: unset → pushes are sent without an
  // Authorization header (fine unless "enhanced push security" is turned on in EAS).
  EXPO_ACCESS_TOKEN: optional,

  GIT_COMMIT: optional,
  SOURCE_COMMIT: optional,
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
  throw new Error(`Invalid environment: ${issues}`);
}

const e = parsed.data;

export const env = {
  ...e,
  CORS_ORIGINS: [e.WEB_ORIGIN, ...e.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean)],
  // Coolify injects SOURCE_COMMIT at runtime; GIT_COMMIT is a manual override.
  GIT_COMMIT: e.SOURCE_COMMIT || e.GIT_COMMIT || "unknown",
};
