import type { NextConfig } from "next";

// Derive the Supabase Storage hostname from the public env var when available,
// and always include the known project host as a fallback so product images
// from the public bucket load reliably (locally and on Vercel) even if the
// env var is not present at build time.
const supabaseHost = (() => {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL
      ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
      : undefined;
  } catch {
    return undefined;
  }
})();

const hosts = new Set<string>(["pysstjogqtkmrpumyouf.supabase.co"]);
if (supabaseHost) {
  hosts.add(supabaseHost);
}

const nextConfig: NextConfig = {
  images: {
    // Supabase Storage public bucket serves images from the project host at
    // /storage/v1/object/public/**.
    remotePatterns: [...hosts].map((hostname) => ({
      protocol: "https" as const,
      hostname,
      pathname: "/storage/v1/object/public/**",
    })),
  },
};

export default nextConfig;
