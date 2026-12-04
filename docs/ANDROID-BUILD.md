# NEX AI — Android build (Capacitor)

This is an isolated Android packaging track. It does not replace the deployed
Cloudflare Worker or change the existing PWA deployment.

## Architecture

- The app UI is copied from `public/` into `www/` and bundled inside Android.
- The Android app uses Capacitor 7 and includes native App, Camera, Filesystem,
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
