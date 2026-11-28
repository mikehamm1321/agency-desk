import type { NextConfig } from "next";

// Security headers on every response. The public calculator page (/q) and embed are the only pages meant to be
// framed by the agency's own website; that allowance is added per route when AD-030 lands.
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@agency/core", "@agency/extract", "@agency/crosslink", "@agency/db"],
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // The public calculator (AD-030) is framed by agencies' own sites; later rules win for the same key.
      { source: "/q/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self' https:; base-uri 'self'; object-src 'none'; form-action 'self'" }] },
      // Client upload pages (AD-040): never send the page address to another site.
      { source: "/u/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
};

export default nextConfig;
