/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    // Merchant/CDN images are hot-linked from the source. We never re-host or
    // modify merchant imagery; `next/image` is intentionally not used so that
    // images are served directly by the merchant per their usage terms.
    unoptimized: true,
  },
  experimental: {
    // Product search fans out to many upstreams; allow generous body parsing.
    serverActions: { bodySizeLimit: '2mb' },
  },
};

export default nextConfig;
