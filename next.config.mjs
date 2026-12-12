/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["@prisma/client", "bcryptjs", "bullmq", "ioredis"],
};
export default nextConfig;
