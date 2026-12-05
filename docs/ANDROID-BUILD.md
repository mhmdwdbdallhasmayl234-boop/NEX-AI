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
   original NEX AI Android package. Do not guess or change it.
5. Run the workflow and download the `nex-ai-android-preview-debug-apk` artifact.

The workflow creates the Android project, syncs the local web assets, builds
`app-debug.apk`, and uploads it as a workflow artifact. The debug APK is for
installation and testing only; it is not a signed release APK.

## Important release checks

- The supplied application ID is `dev.workers.mhmdwdbdallhasmayl234.nex_robin_2026.twa`. It has been placed in the side-branch build configuration, but still must be verified against the original PWABuilder APK before release.
- Test email and Google sign-in on a real Android device. The current web auth
  flow uses Firebase redirect/popup and has not been proven in the Capacitor
  WebView; native Firebase Authentication integration may be required.
- The current notification UI now explicitly reports that native Android push
  is not integrated. Web Push relies on Service Worker APIs and must not be
  represented as working in the Capacitor app until an FCM native plugin is
  configured and tested.
- Test image upload/edit, image sharing, reminders, conversation history, and
  API requests on device. Native push remains an open integration task.
- Native plugin dependencies are included in the Android project; UI-level
  integration and end-to-end testing are still required before describing
  these capabilities as native or submitting a release.
- Do not upload the debug APK to an app store.


## Google Play release gates (not yet cleared)

- Google Play requires new mobile apps submitted from 31 August 2026 to target Android 16 / API 36 or higher. This branch therefore uses Capacitor 8; Capacitor 7 is limited to target API 35.
- Google Play production delivery requires a signed Android App Bundle (AAB), not the debug APK produced by the current validation workflow. A release signing/upload key must be created and stored as protected GitHub Actions secrets; never commit a keystore or passwords.
- The exact Android application ID must be independently confirmed by inspecting the original PWABuilder APK before any release build.
- The current preview APK includes native `.so` libraries. CI now checks 16 KB ZIP alignment and 64-bit ELF LOAD alignment for arm64-v8a/x86_64. The final signed AAB still needs bundletool validation and runtime testing in a 16 KB Android environment.
- Account creation is enabled. Before submission, provide in-app account deletion and a public web page where users can request deletion, and ensure associated Firebase and D1 data are deleted. The side branch now reauthenticates password/Google users before deleting D1 data, but end-to-end deletion still requires real-device testing.
- Publish a complete privacy policy with developer contact, data categories, processing/sharing providers, retention, and deletion details. The Play Data safety form must match the actual Firebase, Cloudflare, Gemini, search, and notification behavior.
- Complete Play Console declarations: app access/reviewer instructions, ads declaration, target audience/content rating, data safety, and any sensitive permission declarations.
- Test Google sign-in, email sign-in, chat, memory, image upload/generation, sharing, notifications, reminders, offline/poor-network behavior, and account deletion on real Android devices.
- For new personal Play developer accounts created after 13 November 2023, production access requires a closed test with at least 12 testers opted in continuously for 14 days.
- Do not treat a successful CI build as store approval. The generated debug APK is for testing only; the release AAB and store listing remain pending.


### Important: application identity is not confirmed

The GitHub Actions output is a **preview/debug build**, not a store release. The supplied ID `dev.workers.mhmdwdbdallhasmayl234.nex_robin_2026.twa` has not yet been independently verified against the original PWABuilder APK. Do not upload this debug APK to Google Play or use it as an update.

Before creating the Play release, extract and confirm the exact `applicationId` from the original `NEX AI.apk` at `Download/NEX AI - Google Play package/NEX AI.apk`. Preserve the original signing keystore from the PWABuilder package as well. Do not overwrite, regenerate, or publish using a guessed package ID or signing key.
