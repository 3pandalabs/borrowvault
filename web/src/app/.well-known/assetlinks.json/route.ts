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
  // Play App Signing (Play app 4973650368139729172), from "Copy all certificate
  // fingerprints" on 2026-12-21:
  // classical app signing key
  "98:D6:3D:EF:CD:9F:CC:B1:A9:6C:CA:F5:BC:3B:5C:2C:B7:18:FB:0F:26:6E:36:D4:E0:F0:18:68:DF:E3:41:BD",
  // quantum-ready (post-quantum) key
  "93:FC:52:8B:EC:71:96:E0:D5:51:08:33:F0:88:6D:B2:65:E7:27:93:E6:E6:8B:00:DA:50:89:87:79:4F:38:91",
  // further signing certificate (the one in Play's suggested asset-links snippet)
  "64:FC:8D:C1:9B:7C:82:C5:E2:00:93:9B:D3:EF:6B:6A:5A:F0:05:FA:26:9C:8A:05:09:30:6E:A3:5F:9B:62:A0",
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
