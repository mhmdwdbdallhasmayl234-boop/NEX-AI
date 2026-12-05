# NEX AI — Android build (Capacitor)

This is an isolated Android packaging track. It does not replace the deployed
Cloudflare Worker or change the existing PWA deployment.

## Architecture

- The app UI is copied from `public/` into `www/` and bundled inside Android.
- The Android app uses Capacitor 8 and includes native App, Camera, Filesystem,
  Network, Share, Splash Screen, and Status Bar plugins.
- Requests to `/api/*` are routed to the existing Cloudflare Worker by
  `public/native-bridge.js`; D1 and server-side API keys remain on Cloudflare.
- The PWA and its service worker remain unchanged for the web deployment.

## Build an unsigned debug APK from GitHub Actions

1. Open the repository's **Actions** tab.
2. Select **Build NEX AI Android (debug)**.
3. Choose **Run workflow**.
4. Enter the exact existing Android package/application ID shown in the
   rejected Uptodown submission. Do not guess or change it.
5. Run the workflow and download the `nex-ai-android-debug-apk` artifact.

The workflow creates the Android project, syncs the local web assets, builds
`app-debug.apk`, and uploads it as a workflow artifact. The debug APK is for
installation and testing only; it is not a signed release APK.

## Important release checks

- The Uptodown package/application ID must exactly match the rejected listing.
- Test email and Google sign-in on a real Android device. Firebase OAuth may
  require the Android app registration, SHA fingerprints, and native Firebase
  Authentication integration before it works in the bundled local origin.
- Test image upload/edit, image sharing, push notifications, reminders,
  conversation history, and API requests on device.
- Native plugin dependencies are included in the Android project; UI-level
  integration and end-to-end testing are still required before describing
  these capabilities as native or submitting a release.
- Do not upload the debug APK to an app store.


## Google Play release gates (not yet cleared)

- Google Play requires new mobile apps submitted from 31 August 2026 to target Android 16 / API 36 or higher. This branch therefore uses Capacitor 8; Capacitor 7 is limited to target API 35.
- Google Play production delivery requires a signed Android App Bundle (AAB), not the debug APK produced by the current validation workflow. A release signing/upload key must be created and stored as protected GitHub Actions secrets; never commit a keystore or passwords.
- The exact existing Android application ID must be confirmed from the prior Uptodown APK/listing before any release build.
- Inspect the generated APK/AAB for native `.so` libraries. If any native code is present, verify 64-bit ABIs and 16 KB memory-page compatibility; Google Play requires 16 KB support for apps that ship native code. Test the final bundle with Android's bundletool and a 16 KB emulator/device. Do not change it casually, because that can create a separate app identity.
- Account creation is enabled. Before submission, provide in-app account deletion and a public web page where users can request deletion, and ensure associated Firebase and D1 data are deleted.
- Publish a complete privacy policy with developer contact, data categories, processing/sharing providers, retention, and deletion details. The Play Data safety form must match the actual Firebase, Cloudflare, Gemini, search, and notification behavior.
- Complete Play Console declarations: app access/reviewer instructions, ads declaration, target audience/content rating, data safety, and any sensitive permission declarations.
- Test Google sign-in, email sign-in, chat, memory, image upload/generation, sharing, notifications, reminders, offline/poor-network behavior, and account deletion on real Android devices.
- For new personal Play developer accounts created after 13 November 2023, production access requires a closed test with at least 12 testers opted in continuously for 14 days.
- Do not treat a successful CI build as store approval. The generated debug APK is for testing only; the release AAB and store listing remain pending.


### Important: application identity is not confirmed

The current GitHub Actions APK is a **preview/debug build** and deliberately uses the temporary ID `com.nexai.preview` when a package ID is not supplied. It is not the same app identity as the previously generated PWABuilder APK and must not be uploaded to Google Play or used as an update.

Before creating the Play release, extract and confirm the exact `applicationId` from the original `NEX AI.apk` at `Download/NEX AI - Google Play package/NEX AI.apk`. Preserve the original signing keystore from the PWABuilder package as well. Do not overwrite, regenerate, or publish using a guessed package ID or signing key.
