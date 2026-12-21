'use client';

import { useEffect } from 'react';
import { withBase } from '@/lib/basePath';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/providers/AuthProvider';
import { initNativeShell, registerPush } from '@/lib/native';

/** Wires Capacitor (status bar, back button, push) once the app mounts. */
export function NativeBridge() {
  const router = useRouter();
  const { user } = useAuth();

  useEffect(() => {
    initNativeShell(() => router.back());
  }, [router]);

  useEffect(() => {
    if (user) registerPush(user.id, (id) => router.push(`/orders/detail/?id=${id}`)).catch(console.error);
  }, [user, router]);

  // Register the PWA service worker on the web build.
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production' && location.protocol === 'https:') {
      navigator.serviceWorker.register(withBase('/sw.js')).catch(() => {});
    }
  }, []);

  return null;
}
