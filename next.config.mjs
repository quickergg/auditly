/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    instrumentationHook: true,
    serverComponentsExternalPackages: ["pdf-parse", "@google/generative-ai"],
  },
  transpilePackages: ["@react-pdf/renderer"],
};
export default nextConfig;
