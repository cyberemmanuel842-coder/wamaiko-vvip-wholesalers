/**
 * Static export: the whole storefront + admin compiles to plain HTML/JS in `out/`,
 * which is (a) deployable to any static host / CDN and (b) bundled by Capacitor
 * into the Android app. All privileged logic lives in Supabase Edge Functions,
 * so no Node server is required.
 *
 * @type {import('next').NextConfig}
 */
const nextConfig = {
  output: 'export',
  trailingSlash: true, // /shop -> /shop/index.html, required for Capacitor's file server
  images: { unoptimized: true }, // next/image optimisation needs a server
  reactStrictMode: true,
};

export default nextConfig;
