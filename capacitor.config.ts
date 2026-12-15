import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Android app shell. The Next.js static export in `out/` is bundled into the
 * APK/AAB, so the storefront opens instantly and works on flaky networks;
 * data comes live from Supabase over HTTPS.
 *
 * appId must match the package you register in Google Play Console and the
 * Firebase Android app used for push notifications.
 */
const config: CapacitorConfig = {
  appId: 'ke.co.wamaikovvip.shop',
  appName: 'Wamaiko VVIP Wholesalers',
  webDir: 'out',
  android: {
    allowMixedContent: false,
    // Keep the WebView's back/forward cache small on low-end phones
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https', // origin becomes https://localhost — add it to ALLOWED_ORIGINS
    // For live-reload during development only:
    // url: 'http://192.168.1.10:3000', cleartext: true,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      backgroundColor: '#16171a',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    StatusBar: { style: 'LIGHT', backgroundColor: '#ffffff', overlaysWebView: false },
  },
};

export default config;
