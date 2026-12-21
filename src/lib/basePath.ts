/** Sub-folder the site is served from ('' normally, '/wamaiko-vvip-wholesalers' on GitHub Pages). */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';

/** Prefix a public-folder path (e.g. '/placeholder.svg') with the base path. Links via next/link need no prefix. */
export const withBase = (path: string) => `${BASE_PATH}${path}`;
