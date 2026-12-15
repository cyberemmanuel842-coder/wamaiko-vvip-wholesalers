'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Camera QR scanner (rear camera). Works in mobile browsers and inside the
 * Capacitor Android WebView (camera permission declared in AndroidManifest).
 */
export function QrScanner({ onResult, paused }: { onResult: (text: string) => void; paused: boolean }) {
  const regionId = useRef(`qr-${Math.random().toString(36).slice(2)}`).current;
  const cb = useRef(onResult);
  cb.current = onResult;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (paused) return;
    let scanner: import('html5-qrcode').Html5Qrcode | null = null;
    let stopped = false;
    (async () => {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');
      if (stopped) return;
      scanner = new Html5Qrcode(regionId, { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
      try {
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: (w, h) => ({ width: Math.min(w, h) * 0.7, height: Math.min(w, h) * 0.7 }) },
          (text) => cb.current(text),
          () => {},
        );
      } catch {
        setError('Camera unavailable. Allow camera access, or enter the PIN below.');
      }
    })();
    return () => {
      stopped = true;
      if (scanner?.isScanning) scanner.stop().then(() => scanner?.clear()).catch(() => {});
    };
  }, [paused, regionId]);

  return (
    <div>
      <div id={regionId} className="aspect-square w-full overflow-hidden rounded-3xl bg-black [&_video]:h-full [&_video]:object-cover" />
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
