import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdfkit"],
  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "framer-motion",
      "@radix-ui/react-dialog",
      "@radix-ui/react-dropdown-menu",
      "@radix-ui/react-select",
      "@radix-ui/react-avatar",
      "@radix-ui/react-label",
      "@radix-ui/react-separator",
      "@radix-ui/react-slot",
      "@radix-ui/react-popover",
      "@radix-ui/react-tabs",
      "@radix-ui/react-tooltip",
      "@hookform/resolvers",
      "react-hook-form",
      "sonner",
      "date-fns",
      "zod",
    ],
    serverActions: {
      // Localhost + prod + tunnels: avoid CSRF abort when APP_URL drifts.
      allowedOrigins: [
        "localhost:3000",
        "127.0.0.1:3000",
        "www.pragmapms.com",
        "pragmapms.com",
      ],
      // Default is 1mb; web-builder uploads allow 15mb images and 50mb ZIP.
      // Leave headroom for multipart/form-data overhead.
      bodySizeLimit: "50mb",
    },
  },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "a0.muscache.com" },
      { protocol: "https", hostname: "**.muscache.com" },
      { protocol: "https", hostname: "img.clerk.com" },
      { protocol: "https", hostname: "placehold.co" },
    ],
  },
  // Dev uses webpack (--webpack in scripts/dev.mjs); production build must match.
  turbopack: {},
  webpack: (config, { dev }) => {
    if (dev) {
      // Do not spread Next's default ignored — it may include RegExp/empty values
      // that fail webpack schema validation and crash the dev server on first compile.
      config.watchOptions = {
        ...config.watchOptions,
        ignored: [
          "**/node_modules/**",
          "**/.git/**",
          "**/.next/**",
          "**/hiberfil.sys",
          "**/pagefile.sys",
          "**/swapfile.sys",
          "**/DumpStack.log.tmp",
          "**/System Volume Information/**",
        ],
      };
    }
    return config;
  },
  async rewrites() {
    return [
      {
        source: "/api/ical/:propertyId.ics",
        destination: "/api/ical/:propertyId",
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/reservations",
        destination: "/calendar",
        permanent: false,
      },
      {
        source: "/reservations/:path*",
        destination: "/calendar",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/favicon.ico",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, must-revalidate" }],
      },
      {
        source: "/apple-touch-icon.png",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, must-revalidate" }],
      },
      {
        source: "/apple-touch-icon-precomposed.png",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, must-revalidate" }],
      },
      {
        source: "/icon-192.png",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, must-revalidate" }],
      },
      {
        source: "/icon-512.png",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
