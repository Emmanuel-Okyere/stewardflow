import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: { serverActions: { bodySizeLimit: "12mb" } },
  serverExternalPackages: ["@azure/storage-blob", "nodemailer", "cloudinary"],
};

export default nextConfig;
