import type { MetadataRoute } from 'next'

import { SITE_URL } from '@/lib/site'

/**
 * Sitemap of the real routes. The app pages are listed here for
 * completeness; they are behind sign-in once real auth lands (Phase 1),
 * at which point this list should shrink to the public pages only.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const routes: {
    path: string
    changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency']
    priority: number
  }[] = [
    { path: '/', changeFrequency: 'weekly', priority: 1 },
    { path: '/login', changeFrequency: 'monthly', priority: 0.5 },
    { path: '/register', changeFrequency: 'monthly', priority: 0.5 },
    { path: '/dashboard', changeFrequency: 'weekly', priority: 0.8 },
    { path: '/attendance', changeFrequency: 'weekly', priority: 0.8 },
    { path: '/assignments', changeFrequency: 'weekly', priority: 0.8 },
    { path: '/notes', changeFrequency: 'weekly', priority: 0.7 },
    { path: '/complaints', changeFrequency: 'weekly', priority: 0.7 },
    { path: '/timetable', changeFrequency: 'weekly', priority: 0.8 },
    { path: '/notifications', changeFrequency: 'weekly', priority: 0.6 },
    { path: '/profile', changeFrequency: 'monthly', priority: 0.5 },
    { path: '/settings', changeFrequency: 'monthly', priority: 0.5 },
  ]

  return routes.map((route) => ({
    url: `${SITE_URL}${route.path}`,
    lastModified: new Date(),
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }))
}
