/**
 * The one place the deployed origin is written down.
 *
 * `build-sitemap.mjs` writes it into public/sitemap.xml and public/robots.txt; `render-check.mjs`
 * asserts those files still agree with it. Kept in its own module so importing the constant does
 * not also run the generator.
 *
 * This is the host that actually serves the site. Earlier revisions pointed at a Cloudflare host
 * that never resolved, so every URL in the sitemap was dead.
 */
export const SITE_URL = "https://frontline-reference.vercel.app";
