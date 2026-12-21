# BorrowVault on Google Play

The Android app is a **Trusted Web Activity** (`android/`, generated with Bubblewrap), the same way TransitVault ships: Chrome shows `https://borrowvault.3pandalabs.com` full screen, without a URL bar, starting at `/home`. There's no app code to keep in step. Every web deploy updates the app immediately. Rebuild the AAB only when the name, icon, colours, start URL, shortcuts or version change.

Package `com.threepandalabs.borrowvault` (permanent after the first upload) · United States and India · shortcuts: List an item (`/listings/new`), Bookings, Messages.

No Firebase, no Expo, no EAS, no `google-services.json`. The camera and location are asked for by Chrome on the booking page (`web/src/components/inspectionCapture.tsx`), only when a resident takes inspection photos. New chat messages reach people by email (`api/ROUTES.md`, "Chat email notices"); the TWA has notifications off. The old Expo app in `app/` is legacy: don't build or upload it.

| File | What it's for |
|---|---|
| `listing.md` | Name, descriptions and release notes for en-US and en-IN, contacts, graphics |
| `data-safety.md` | Data safety answers, from the code |
| `content-rating.md` | IARC questionnaire, target audience (18+), ads (none) |
| `app-access.md` | Reviewer accounts and the sign-in form text |
| `screenshots.md` | Shot list and Play's size rules |
| `graphics/`, `tools/` | Icon, feature graphics, PWA icons (`web/public/icons`), and the scripts that draw them (`npm install && npm run graphics`, `npm run frame`) |

## Signing

- Upload key: `C:\Users\Anil\Documents\borrowvault-secrets\borrowvault-upload.jks`, alias `upload` (password in Claude memory `borrowvault-upload-key`). It is outside every git repo. **Back it up off this PC.** If it's lost, request an upload-key reset in Play Console.
- If a Play app for this package already has an upload key from an earlier Expo/EAS build, Play rejects this key: request an upload-key reset in Play Console first.
- Google re-signs installs with the Play App Signing key. After creating the app, copy **every** SHA-256 Play shows (Play Console → Test and release → Setup → App signing → "Copy all certificate fingerprints": classical key, quantum-ready key, any extra certificate) into `web/src/app/.well-known/assetlinks.json/route.ts` next to the upload key's, and redeploy the web app **before** promoting a release, or Play installs show a URL bar.
- Check: https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://borrowvault.3pandalabs.com&relation=delegate_permission/common.handle_all_urls

## Build

```bash
cd android
export JAVA_HOME=~/.bubblewrap/jdk/jdk-17.0.21+9 ANDROID_HOME=~/.bubblewrap/android_sdk
# bump appVersionCode (+1 every upload) and appVersionName in twa-manifest.json AND app/build.gradle
./gradlew bundleRelease assembleRelease
# sign (gradle output is unsigned):
#   AAB: jarsigner -keystore ../../borrowvault-secrets/borrowvault-upload.jks app/build/outputs/bundle/release/app-release.aab upload
#   APK: apksigner sign --ks ../../borrowvault-secrets/borrowvault-upload.jks --ks-key-alias upload --out app-release-signed.apk app/build/outputs/apk/release/app-release-unsigned.apk
```

Or `npx @bubblewrap/cli build` (prompts for the keystore password and signs both).

## Before the first upload

1. **Web deployed** with `manifest.webmanifest`, `/icons/*` and `/.well-known/assetlinks.json` live (check the link above).
2. **Check the built permissions** (`aapt dump permissions` on the APK). Expected: internet only (plus what Bubblewrap adds for the TWA itself). Must not be there: camera, location, `READ_MEDIA_*`, `RECORD_AUDIO`, `ACCESS_BACKGROUND_LOCATION`, `AD_ID`. Camera and location are Chrome's, granted per site.
3. **Real phone:** install the signed APK, then do one full booking in a US society and one in an Indian society, including handover and return photos taken from the app (Chrome should ask for camera and location).
4. **Screenshots** for each language.
5. **Reviewer accounts** (`app-access.md`).

## In Play Console

1. Create app: name from `listing.md`, default language English (United States), App, Free.
2. Store listing (en-US), then add English (India).
3. App content: privacy policy, sign-in details, ads (no), content rating, target audience (18+), data safety with the account deletion URL, government (no), health (no), advertising ID (no).
4. Financial features: none. BorrowVault shows another resident's payment details and can open the user's own payment app. It never holds or moves money and has no payment SDK.
5. Test and release → **Internal testing** → upload the signed `app-release.aab`. Copy the App Signing SHA-256s into `assetlinks.json/route.ts`, redeploy web, verify, and install from the internal track: no URL bar = verified.
6. Production countries: United States and India. Managed publishing on. Promote and submit for review. (Organization account: no 12-tester/14-day closed test rule.)
