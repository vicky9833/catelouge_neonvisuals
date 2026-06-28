// robots.txt (Req 10.7) - allows crawling of the public catalog while
// disallowing all /admin routes. Points crawlers at the generated sitemap.
import type { MetadataRoute } from "next";

import { siteBaseUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  const base = siteBaseUrl();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Req 10.7: keep the admin panel out of search indexes.
      disallow: "/admin",
    },
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
