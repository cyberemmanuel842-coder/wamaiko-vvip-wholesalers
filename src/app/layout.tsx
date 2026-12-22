import type { Metadata, Viewport } from 'next';
import { withBase } from '@/lib/basePath';
import './globals.css';
import { AuthProvider } from '@/providers/AuthProvider';
import { CartProvider } from '@/providers/CartProvider';
import { StoreProvider } from '@/providers/StoreProvider';
import { ToastProvider } from '@/providers/ToastProvider';
import { Header } from '@/components/Header';
import { BottomNav } from '@/components/BottomNav';
import { NativeBridge } from '@/components/NativeBridge';
import { WhatsAppButton } from '@/components/WhatsAppButton';

export const metadata: Metadata = {
  title: { default: 'Wamaiko VVIP Wholesalers — Bungoma', template: '%s · Wamaiko VVIP Wholesalers' },
  description: 'Shop fashion online in Kenya. Pay with M-Pesa, get doorstep delivery countrywide or pick up in-store at Supreme Centre, Bungoma.',
  manifest: withBase('/manifest.webmanifest'),
  applicationName: 'Wamaiko VVIP',
  appleWebApp: { capable: true, title: 'Wamaiko VVIP', statusBarStyle: 'default' },
  icons: { icon: withBase('/icons/icon-192.png'), apple: withBase('/icons/icon-192.png') },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#18223f',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-KE">
      <head>
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:wght@500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <ToastProvider>
          <AuthProvider>
            <StoreProvider>
              <CartProvider>
                <NativeBridge />
                <Header />
                <main>{children}</main>
                <WhatsAppButton />
                <BottomNav />
              </CartProvider>
            </StoreProvider>
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
