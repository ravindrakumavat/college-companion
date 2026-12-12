import type { MetadataRoute } from 'next'

import { SITE_URL } from '@/lib/site'

// Public pages are crawlable; the signed-in app and API are not
// (Phase 5, E4). Auth still protects everything regardless — this
// only keeps private routes out of search indexes.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/',
        '/admin/',
        '/faculty/',
        '/platform/',
        '/dashboard',
        '/attendance',
        '/assignments',
        '/notes',
        '/complaints',
        '/timetable',
        '/notifications',
        '/companion',
        '/profile',
        '/settings',
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
