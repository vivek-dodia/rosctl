/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: false,
  },
  devIndicators: false,
  compress: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  serverExternalPackages: [],
  experimental: {
    proxyTimeout: 120000, // 2 min for long-running API calls (RoMON discover)
  },
  async rewrites() {
    // Proxy API requests to backend when running standalone (Docker Compose).
    // In production behind a reverse proxy (nginx/caddy), the proxy handles
    // routing so these rewrites are never hit.
    const backendUrl = process.env.BACKEND_URL || "http://backend:8000";
    return [
      {
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
}

export default nextConfig
