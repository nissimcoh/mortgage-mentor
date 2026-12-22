import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Don't advertise the framework in every response.
  poweredByHeader: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        // Calculator inputs are encoded in URLs. Never forward those URLs
        // as Referer headers, including to external authentication services.
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        // Nothing on the site is meant to be embedded: refuse framing so
        // signed-in pages (save, delete, report upload) can't be clickjacked.
        // A full script CSP is left out on purpose: Next.js inline scripts
        // would need nonces, which forces every page to render dynamically.
        { key: "X-Frame-Options", value: "DENY" },
        {
          key: "Content-Security-Policy",
          value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
        },
        // Pages opened from here, or opening us, get no handle on this window.
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        // The site uses none of these browser features.
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
        },
        // HTTPS only, including on the vercel.app subdomain (two years).
        { key: "Strict-Transport-Security", value: "max-age=63072000" },
      ],
    }];
  },
};

export default nextConfig;
