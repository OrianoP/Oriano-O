import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const page = (path: string, priority: number) => {
    const languages = { en: `${SITE_URL}/en${path}`, ar: `${SITE_URL}/ar${path}`, "x-default": `${SITE_URL}/en${path}` };
    return (["en", "ar"] as const).map((l) => ({ url: `${SITE_URL}/${l}${path}`, lastModified: new Date(), changeFrequency: "daily" as const, priority, alternates: { languages } }));
  };
  return [...page("", 1), ...page("/privacy", 0.3)];
}
