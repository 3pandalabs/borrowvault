// Digital Asset Links for the Android app (android/, package
// com.threepandalabs.borrowvault). Chrome checks this file before it opens the
// site as a Trusted Web Activity; without a matching fingerprint the app shows
// a browser URL bar, and Play reviewers reject that as a "webview wrapper".
//
// A route handler rather than a file in public/: dot-directories are handled
// inconsistently by the Workers asset upload, and this guarantees
// `Content-Type: application/json`, which the Digital Asset Links API requires.
//
// Fingerprints that belong here:
//   1. The UPLOAD key (below): signs the AAB we upload and any locally built APK.
//   2. EVERY Play App Signing fingerprint: Google re-signs what users install.
//      Play Console → Test and release → Setup → App signing → "Copy all
//      certificate fingerprints" lists the classical key, the "Quantum-ready
//      (beta)" post-quantum key and possibly a further signing certificate.
//      Add ALL of them and redeploy the web app BEFORE promoting a release.
//      AdVault listed only the classical key and newer phones still showed an
//      address bar until every one was listed.
// See infra/play-store/README.md.
const SHA256_CERT_FINGERPRINTS = [
  // Upload key: borrowvault-upload.jks (kept outside git), alias "upload".
  "3C:5D:E5:68:05:12:8C:AE:75:9E:63:7B:A8:D2:35:3B:53:80:2E:30:5D:81:3B:2E:CB:27:C8:8B:14:5B:95:4C",
  // Play App Signing fingerprints (classical + quantum-ready + any extra
  // certificate): ADD ALL HERE from Play Console.
];

const statements = [
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: "com.threepandalabs.borrowvault",
      sha256_cert_fingerprints: SHA256_CERT_FINGERPRINTS,
    },
  },
];

export const dynamic = "force-static";

export function GET() {
  return new Response(JSON.stringify(statements, null, 2), {
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" },
  });
}
