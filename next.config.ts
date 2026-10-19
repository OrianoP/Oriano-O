import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    // Product photos uploaded in the POS can be hosted anywhere over https.
    remotePatterns: [{ protocol: "https", hostname: "**" }, { protocol: "http", hostname: "localhost" }],
    // Bundled photos carry a "?v=" version; other local images have no query.
    // 85 for the big dish photos (the default 75 looked soft on the large story and hero photos).
    qualities: [75, 85],
    localPatterns: [{ pathname: "/photos/**" }, { pathname: "/**", search: "" }],
    // AVIF first (smaller), WebP for older browsers.
    formats: ["image/avif", "image/webp"],
    // Optimised photos are kept a day: dish photos change URL ("?v=") when replaced; a day is safe for the rest.
    minimumCacheTTL: 86400,
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
