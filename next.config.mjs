import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  agentRules: false,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  turbopack: {
    root: __dirname,
  },
  async headers() {
    const isCompiledBuild = process.env.NODE_ENV === "production";
    const isProduction =
      isCompiledBuild ||
      process.env.NEXT_PUBLIC_SITE_ENV === "production";
    const reportOnlyCsp = [
      "default-src 'self'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "frame-src 'none'",
      "object-src 'none'",
      "form-action 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self'",
      "font-src 'self'",
      "connect-src 'self'",
      "media-src 'none'",
      "worker-src 'none'",
      "manifest-src 'self'",
    ].join("; ") + ";";

    const securityHeaders = [
      {
        key: "X-Content-Type-Options",
        value: "nosniff",
      },
      {
        key: "Referrer-Policy",
        value: "strict-origin-when-cross-origin",
      },
      {
        key: "X-Frame-Options",
        value: "DENY",
      },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=(), payment=()",
      },
      {
        key: "Content-Security-Policy",
        value: "frame-ancestors 'none';",
      },
    ];

    if (isCompiledBuild && process.env.NEXT_PUBLIC_SITE_ENV !== "production") {
      securityHeaders.push({
        key: "Content-Security-Policy-Report-Only",
        value: reportOnlyCsp,
      });
    }

    if (isProduction) {
      securityHeaders.push({
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains",
      });
    }

    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/what-we-build",
        destination: "/what-we-solve",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
