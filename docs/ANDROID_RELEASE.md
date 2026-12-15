# Android app → Google Play Store

The Android app is the same Next.js codebase, statically exported to `out/` and
packaged by Capacitor (`android/`). Prerequisites on your computer:
**Android Studio** (includes the SDK + JDK 17/21), **Node 20+**.

## 1. Point the build at production

```bash
cp .env.example .env.local   # fill NEXT_PUBLIC_SUPABASE_URL / ANON_KEY / SITE_URL
```

Add the app's WebView origin to the Edge Functions CORS list:
`ALLOWED_ORIGINS=...,https://localhost` (Capacitor serves the app from `https://localhost`).

## 2. Push notifications (Firebase Cloud Messaging)

1. Firebase console → *Add app* → Android, package name **`ke.co.wamaikovvip.shop`**
   (must match `appId` in `capacitor.config.ts`).
2. Download `google-services.json` → put it in `android/app/`.
3. Firebase → Project settings → Service accounts → *Generate new private key*.
   Save the JSON on one line as the `FCM_SERVICE_ACCOUNT_JSON` Edge Function secret.

The app asks for notification permission after the first session and stores the
device token in `device_tokens`; payment confirmations and status updates are
then pushed alongside WhatsApp/SMS.

## 3. Create the upload key (once — back it up!)

```bash
keytool -genkeypair -v -keystore android/wamaiko-upload.jks -alias wamaiko-upload \
  -keyalg RSA -keysize 2048 -validity 10000
```

Create `android/keystore.properties` (git-ignored):

```properties
storeFile=../wamaiko-upload.jks
storePassword=YOUR_STORE_PASSWORD
keyAlias=wamaiko-upload
keyPassword=YOUR_KEY_PASSWORD
```

Losing this key means you cannot ship updates (unless you use Play App Signing,
which is recommended: Play holds the app-signing key, you keep the upload key).

## 4. Build the signed bundle

```bash
npm run android:bundle
```

That runs `next build` → `npx cap sync android` → `./gradlew bundleRelease`.
Output: `android/app/build/outputs/bundle/release/app-release.aab`.

Before every new upload bump `versionCode` (and `versionName`) in
`android/app/build.gradle`.

To test on a phone first: `npx cap run android` (USB debugging on), or build an
APK with `cd android && ./gradlew assembleRelease`.

## 5. Play Console checklist

1. Create app → *Shopping* category, free.
2. Upload `app-release.aab` to *Internal testing* first, then *Production*.
3. Store listing: 512×512 icon (`public/icons/icon-512.png`), 1024×500 feature
   graphic, at least 2 phone screenshots.
4. **Data safety**: collects name, phone number, email (account), purchase
   history; payment is processed by M-Pesa (Safaricom). Data encrypted in transit;
   users can request deletion.
5. **Permissions**: Camera (staff product photos & pickup QR scanning — optional
   feature), Notifications.
6. Privacy policy URL (host one on your website).
7. Target API level: the project targets SDK 35 as Play currently requires.

## Regenerating icons / splash

Edit `resources/icon.png` / `resources/splash.png`, then:

```bash
npx @capacitor/assets generate --android --iconBackgroundColor '#16171a' --splashBackgroundColor '#16171a'
```
