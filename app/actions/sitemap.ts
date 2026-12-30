// Ported from develop: app/routes/sitemap[.]xml._index and app/utils/sitemap.server.ts
//
// The `sitemap` action's body: the home page and the list in both languages,
// then every drink in each language it has: a drink without an English
// version is a 404 under /en, so each language's drinks come from a list
// asked for in that language. A page in both languages names them as
// alternates (hreflang) here rather than in its `<head>`: this file has both
// lists already, where a drink's page would have to ask Kuroco for the other
// language. A drink's `<lastmod>` is its last edit in the CMS; the other pages
// take the deploy time (`DEPLOYED_AT`), which stands in for develop's Vite
// build time. Either is left out where unknown rather than invented.
import { toVisitorStatus } from '../data/api-client.ts'
import { type Drink, getDrinks } from '../data/drinks.ts'
import { DEPLOYED_AT, SITE_URL } from '../env.ts'
import { routes } from '../routes.ts'
import { toDrinkHref } from '../utils/drink-card.ts'
import { DEFAULT_LANG, type Lang, LANGS, toLangParam } from '../utils/i18n.ts'

type Changefreq = 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never'

/** One page's path in each language it has. */
type LangPaths = Partial<Record<Lang, string>>

export type SitemapEntry = {
  path: string
  priority: number
  changefreq: Changefreq
  lastmod?: string
  /** The page in every language, its own included. */
  langPaths?: LangPaths
}

const XML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
}
const escapeXml = (value: string): string => value.replace(/[&<>"']/g, (c) => XML_ESCAPES[c]!)

const toLoc = (path: string): string => escapeXml(`${SITE_URL}${path}`)

/**
 * The `hreflang` links of a page in every language, the default one doubling
 * as `x-default`. A page missing a language has no counterpart to name.
 */
const toAlternates = (langPaths: LangPaths = {}): string[] => {
  const links = LANGS.flatMap((lang) => {
    const path = langPaths[lang]
    if (path === undefined) return []
    return [lang, ...(lang === DEFAULT_LANG ? ['x-default'] : [])].map(
      (hreflang) => `    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${toLoc(path)}"/>`
    )
  })
  return LANGS.every((lang) => langPaths[lang] !== undefined) ? links : []
}

export const toSitemapXml = (entries: SitemapEntry[]): string =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...entries.map(({ path, priority, changefreq, lastmod, langPaths }) =>
      [
        '  <url>',
        `    <loc>${toLoc(path)}</loc>`,
        // The schema's order (a sequence: loc, lastmod, changefreq,
        // priority, then other namespaces); develop wrote priority second,
        // which validators reject.
        ...(lastmod ? [`    <lastmod>${escapeXml(lastmod)}</lastmod>`] : []),
        `    <changefreq>${changefreq}</changefreq>`,
        `    <priority>${priority}</priority>`,
        ...toAlternates(langPaths),
        '  </url>',
      ].join('\n')
    ),
    '</urlset>',
    '',
  ].join('\n')

const toLangPaths = (toPath: (lang: Lang) => string): Record<Lang, string> => ({
  ja: toPath('ja'),
  en: toPath('en'),
})

const XML_HEADERS = { 'Content-Type': 'application/xml; charset=UTF-8' }

/**
 * The whole sitemap, or the API's failure. A failure keeps the XML content
 * type: the error page is for people, and a crawler reading a sitemap should
 * get its status, not an HTML page.
 */
export const sitemapResponse = async (): Promise<Response> => {
  // Every drink in one request, once per language. Kuroco returns all of them
  // for 0; develop's -1 falls back to its default page of 20.
  const results = await Promise.all(LANGS.map((lang) => getDrinks({ lang, page: 1, pageSize: 0 })))
  const drinkLists: Drink[][] = []
  for (const result of results) {
    if (!result.success) {
      return new Response(null, { status: toVisitorStatus(result), headers: XML_HEADERS })
    }
    drinkLists.push(result.data.list)
  }

  const homePaths = toLangPaths((lang) => routes.home.href({ lang: toLangParam(lang) }))
  const listPaths = toLangPaths((lang) => routes.drinks.index.href({ lang: toLangParam(lang) }))
  const pages = LANGS.flatMap((lang): SitemapEntry[] => [
    {
      path: homePaths[lang],
      priority: 1,
      changefreq: 'weekly',
      lastmod: DEPLOYED_AT,
      langPaths: homePaths,
    },
    {
      path: listPaths[lang],
      priority: 0.5,
      changefreq: 'weekly',
      lastmod: DEPLOYED_AT,
      langPaths: listPaths,
    },
  ])

  // Kuroco keeps a drink's languages as versions of one record, so its
  // topics_id pairs them; the slug may differ.
  const drinkPaths = new Map<number, LangPaths>()
  LANGS.forEach((lang, i) => {
    for (const drink of drinkLists[i]!) {
      drinkPaths.set(drink.topics_id, {
        ...drinkPaths.get(drink.topics_id),
        [lang]: toDrinkHref(drink, lang),
      })
    }
  })
  const drinkPages = LANGS.flatMap((lang, i) =>
    drinkLists[i]!.map((drink): SitemapEntry => ({
      path: toDrinkHref(drink, lang),
      priority: 0.5,
      changefreq: 'weekly',
      lastmod: drink.update_ymdhi || undefined,
      langPaths: drinkPaths.get(drink.topics_id),
    }))
  )
  const entries = [...pages, ...drinkPages]

  return new Response(toSitemapXml(entries), {
    headers: {
      ...XML_HEADERS,
      'Cache-Control': 'public, max-age=3600, s-maxage=7200, stale-while-revalidate=86400',
    },
  })
}
