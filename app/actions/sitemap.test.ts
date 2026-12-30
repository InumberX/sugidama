import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'

import { byLang, drinkFixture, drinksFixture, mockKuroco } from '../../test/kuroco.ts'
import { SITE_URL } from '../env.ts'
import { router } from '../router.ts'
import { toSitemapXml } from './sitemap.ts'

const get = () => router.fetch(new Request('http://localhost/sitemap.xml'))

describe('sitemap.xml', () => {
  it('lists both languages of the home page and the list, and every drink in each language it has', async (t) => {
    const fetch = mockKuroco(t, {
      // Drink 7 has no English version yet, so the English list leaves it out.
      '/drinks': byLang({
        ja: drinksFixture([drinkFixture(), drinkFixture({ topics_id: 7, slug: '' })]),
        en: drinksFixture([drinkFixture()]),
      }),
    })
    const response = await get()
    const xml = await response.text()
    const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, loc]) =>
      loc!.slice(SITE_URL.length)
    )

    assert.equal(response.status, 200)
    assert.match(response.headers.get('Content-Type') ?? '', /^application\/xml/)
    assert.deepEqual(locs, [
      '/',
      '/drinks',
      '/en',
      '/en/drinks',
      '/drinks/kubota',
      '/drinks/7',
      '/en/drinks/kubota',
    ])
    const queries = fetch.mock.calls.map((call) => new URL(String(call.arguments[0])).searchParams)
    assert.deepEqual(
      queries.map((query) => [query.get('_lang'), query.get('cnt')]),
      [
        ['ja', '0'],
        ['en', '0'],
      ]
    )
  })

  it('names both languages of a page that has them, and none for a drink in one', async (t) => {
    mockKuroco(t, {
      '/drinks': byLang({
        ja: drinksFixture([drinkFixture(), drinkFixture({ topics_id: 7, slug: '' })]),
        // The same drink under another slug: the topics_id pairs them.
        en: drinksFixture([drinkFixture({ slug: 'kubota-en' })]),
      }),
    })
    const xml = await (await get()).text()
    const alternatesOf = (path: string) => {
      const url = xml.split('<url>').find((part) => part.includes(`<loc>${SITE_URL}${path}</loc>`))
      return [
        ...url!.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]*)" href="([^"]*)"\/>/g),
      ].map(([, lang, href]) => `${lang} ${href!.slice(SITE_URL.length)}`)
    }

    assert.match(xml, /xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml"/)
    for (const [ja, en] of [
      ['/', '/en'],
      ['/drinks', '/en/drinks'],
      ['/drinks/kubota', '/en/drinks/kubota-en'],
    ] as const) {
      const expected = [`ja ${ja}`, `x-default ${ja}`, `en ${en}`]
      assert.deepEqual(alternatesOf(ja), expected)
      assert.deepEqual(alternatesOf(en), expected)
    }
    assert.deepEqual(alternatesOf('/drinks/7'), [])
  })

  it("dates a drink by its last edit, and leaves out a date it doesn't have", async (t) => {
    mockKuroco(t, {
      '/drinks': drinksFixture([
        drinkFixture({ update_ymdhi: '2026-12-29T09:43:26+09:00' }),
        drinkFixture({ topics_id: 7, slug: '', update_ymdhi: '' }),
      ]),
    })
    const urls = (await (await get()).text()).split('<url>')
    const urlOf = (path: string) => urls.find((url) => url.includes(`${path}</loc>`))!

    assert.match(urlOf('/drinks/kubota'), /<lastmod>2026-12-29T09:43:26\+09:00<\/lastmod>/)
    assert.doesNotMatch(urlOf('/drinks/7'), /lastmod/)
  })

  it("escapes each URL, and keeps the schema's order", () => {
    const xml = toSitemapXml([
      {
        path: '/drinks/a&b',
        priority: 0.5,
        changefreq: 'weekly',
        lastmod: '2026-10-20T00:00:00Z',
        langPaths: { ja: '/drinks/a&b', en: '/en/drinks/a&b' },
      },
    ])

    assert.match(xml, /<loc>[^<]*\/drinks\/a&amp;b<\/loc>/)
    assert.match(xml, /hreflang="en" href="[^"]*\/en\/drinks\/a&amp;b"/)
    // The schema's sequence: loc, lastmod, changefreq, priority, then other namespaces.
    const order = [...xml.matchAll(/<(loc|lastmod|changefreq|priority|xhtml:link)[ >]/g)]
    assert.deepEqual(
      order.map(([, name]) => name),
      ['loc', 'lastmod', 'changefreq', 'priority', 'xhtml:link', 'xhtml:link', 'xhtml:link']
    )
  })

  it('keeps the XML type on failure, without a page around it', async (t) => {
    t.mock.method(console, 'error', () => {})
    mockKuroco(t, { '/drinks': new Response(null, { status: 503 }) })
    const response = await get()

    assert.equal(response.status, 503)
    assert.match(response.headers.get('Content-Type') ?? '', /^application\/xml/)
  })
})
