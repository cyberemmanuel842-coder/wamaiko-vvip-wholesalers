/**
 * Capacitor integration. All imports are dynamic so the website never loads
 * native plugin code; on Android these talk to the native layer.
 */
import { Capacitor } from '@capacitor/core';
import { supabase } from './supabase';

export const isNative = () => Capacitor.isNativePlatform();

export async function initNativeShell(onBack: () => void) {
  if (!isNative()) return;
  const [{ StatusBar, Style }, { SplashScreen }, { App }] = await Promise.all([
    import('@capacitor/status-bar'),
    import('@capacitor/splash-screen'),
    import('@capacitor/app'),
  ]);
  await StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  await StatusBar.setBackgroundColor({ color: '#ffffff' }).catch(() => {});
  await SplashScreen.hide().catch(() => {});
  // Android hardware back button: navigate back, exit at the root.
  App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) onBack();
    else App.exitApp();
  });
}

/**
 * Register for FCM push notifications and store the device token against the
 * current user (guest or registered). Called after a session exists.
 */
export async function registerPush(userId: string, onOpenOrder: (orderId: string) => void) {
  if (!isNative()) return;
  const { PushNotifications } = await import('@capacitor/push-notifications');
  let perm = await PushNotifications.checkPermissions();
  if (perm.receive === 'prompt') perm = await PushNotifications.requestPermissions();
  if (perm.receive !== 'granted') return;

  await PushNotifications.createChannel({
    id: 'orders',
    name: 'Order updates',
    description: 'Payment confirmations, pickup and delivery updates',
    importance: 4,
  }).catch(() => {});

  await PushNotifications.removeAllListeners();
  PushNotifications.addListener('registration', async ({ value }) => {
    await supabase.from('device_tokens').upsert({ token: value, user_id: userId, platform: 'android', updated_at: new Date().toISOString() });
  });
  PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const orderId = notification.data?.order_id;
    if (orderId) onOpenOrder(orderId);
  });
  await PushNotifications.register();
}
