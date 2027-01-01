import { MetadataRoute } from "next";
import { workStudies } from "@/lib/ycn-work-studies";
import { isStaging } from "@/lib/env/staging";
import { isProductionBlogIndexable, publishedArticles } from "@/lib/ycn-growth-content";

export default function sitemap(): MetadataRoute.Sitemap {
  if (isStaging()) {
    return [];
  }

  const baseUrl = "https://ycnlabs.com";
  const routes = [
    "",
    "/what-we-solve",
    "/work",
    ...workStudies.map(({ slug }) => `/work/${slug}`),
    "/how-we-work",
    "/engineering",
    "/about",
    "/contact",
    "/start",
    "/credits",
    "/privacy",
    "/terms",
  ];

  if (isProductionBlogIndexable()) {
    const approved = publishedArticles();
    if (approved.length > 0) {
      routes.push("/blog", ...approved.map((post) => `/blog/${post.slug}`));
    }
  }

  return routes.map((route) => ({
    url: `${baseUrl}${route}`,
    changeFrequency: route === "" ? "weekly" : "monthly",
    priority: route === "" ? 1.0 : route === "/contact" ? 0.9 : 0.8,
  }));
}
