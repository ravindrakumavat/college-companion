import type { MetadataRoute } from 'next'

import { SITE_URL } from '@/lib/site'

/**
 * Sitemap of the public pages only (Phase 5, E4). Signed-in app
 * routes are deliberately absent — they are behind auth and do
 * not belong in a search index.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const routes: {
    path: string
    changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency']
    priority: number
  }[] = [
    { path: '/', changeFrequency: 'weekly', priority: 1 },
    { path: '/pricing', changeFrequency: 'monthly', priority: 0.9 },
    { path: '/security', changeFrequency: 'monthly', priority: 0.8 },
    { path: '/request-access', changeFrequency: 'monthly', priority: 0.8 },
    { path: '/help', changeFrequency: 'monthly', priority: 0.7 },
    { path: '/privacy', changeFrequency: 'monthly', priority: 0.5 },
    { path: '/terms', changeFrequency: 'monthly', priority: 0.5 },
    { path: '/status', changeFrequency: 'daily', priority: 0.4 },
    { path: '/login', changeFrequency: 'monthly', priority: 0.4 },
  ]

  return routes.map((route) => ({
    url: `${SITE_URL}${route.path}`,
    lastModified: new Date(),
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }))
}
