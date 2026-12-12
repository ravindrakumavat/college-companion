'use client'

import * as React from 'react'
import { Search } from 'lucide-react'

import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { searchHelpGuides } from '@/lib/help-content'

export function HelpSearch() {
  const [query, setQuery] = React.useState('')
  const guides = searchHelpGuides(query)
  const roles = ['Faculty', 'College admin', 'Student'] as const

  return (
    <div className="mt-8">
      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search help — try “attendance” or “import”"
          aria-label="Search help guides"
          className="pl-9"
        />
      </div>

      {guides.length === 0 ? (
        <p className="text-muted-foreground mt-8 text-sm">
          No guide matches “{query}”. Try fewer words, or email us from the link below.
        </p>
      ) : (
        roles.map((role) => {
          const roleGuides = guides.filter((g) => g.role === role)
          if (roleGuides.length === 0) return null
          return (
            <section key={role} className="mt-10">
              <h2 className="text-lg font-semibold">{role}</h2>
              <div className="mt-4 space-y-4">
                {roleGuides.map((guide) => (
                  <article key={guide.id} className="bg-card rounded-2xl border p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">{guide.title}</h3>
                      <Badge variant="outline">{guide.role}</Badge>
                    </div>
                    <p className="text-muted-foreground mt-1 text-sm">{guide.summary}</p>
                    <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed">
                      {guide.steps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ol>
                  </article>
                ))}
              </div>
            </section>
          )
        })
      )}
    </div>
  )
}
