# BorrowVault on Google Play

Android app `app/` (Expo), package `com.threepandalabs.borrowvault`, United States and India.

| File | What it's for |
|---|---|
| `listing.md` | Name, descriptions and release notes for en-US and en-IN, contacts, graphics |
| `data-safety.md` | Data safety answers, from the code |
| `content-rating.md` | IARC questionnaire, target audience (18+), ads (none) |
| `app-access.md` | Reviewer accounts and the sign-in form text |
| `screenshots.md` | Shot list and Play's size rules |
| `graphics/`, `tools/` | Icon, feature graphics, and the scripts that draw them (`npm install && npm run graphics`, `npm run frame`) |

## Before the first upload

1. **Package name is permanent** after the first upload: `com.threepandalabs.borrowvault`, matching the other 3PandaLabs apps.
2. **Firebase:** add an Android app with that package to the existing Firebase project and put its new `google-services.json` in the EAS secret file `GOOGLE_SERVICES_JSON`. The old file is for `com.threepanda.borrowvault`, and the build fails with it.
3. **Build:** `cd app && eas build -p android --profile production`. The November build predates US support and has the old package name. Don't upload it.
4. **Check the built permissions.** Expected: internet, camera, fine and coarse location, notifications, vibrate, boot completed, wake lock, network state. Must not be there: `READ_MEDIA_*`, `RECORD_AUDIO`, `ACCESS_BACKGROUND_LOCATION`, `AD_ID`.
5. **Real phone:** one full booking in a US society and one in an Indian society.
6. **Screenshots** for each language.
7. **Reviewer accounts** (`app-access.md`).

## In Play Console

1. Create app: name from `listing.md`, default language English (United States), App, Free.
2. Store listing (en-US), then add English (India).
3. App content: privacy policy, sign-in details, ads (no), content rating, target audience (18+), data safety with the account deletion URL, government (no), health (no), advertising ID (no).
4. Financial features: none. BorrowVault shows another resident's payment details and can open the user's own payment app. It never holds or moves money and has no payment SDK.
5. The first AAB has to be uploaded by hand: internal testing first, then production.
6. Production countries: United States and India. Managed publishing on.
