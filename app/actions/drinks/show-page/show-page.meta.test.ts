import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'

import { drinkEnFixture, drinkFixture } from '../../../../test/kuroco.ts'
import { toMetaDescription } from './show-page.meta.ts'

const sake = { id: 2, label: '日本酒' }

describe('toMetaDescription', () => {
  it("uses the CMS's description when it has one", () => {
    const drink = drinkFixture({ description: ' 新潟の酒。 ' })

    assert.equal(toMetaDescription({ drink, category: sake, lang: 'ja' }), '新潟の酒。')
  })

  it('builds one from the facts, in each language', () => {
    assert.equal(
      toMetaDescription({ drink: drinkFixture(), category: sake, lang: 'ja' }),
      '「久保田」（日本酒）の紹介です。製造元は朝日酒造、アルコール度数は15%です。'
    )
    assert.equal(
      toMetaDescription({
        drink: drinkEnFixture(),
        category: { ...sake, label: 'Sake' },
        lang: 'en',
      }),
      'About Kubota (Sake): 15% ABV, made by Asahi Shuzo'
    )
  })

  it('leaves out each missing fact', () => {
    const bare = { description: ' ', manufacturer: '', abv: null }

    assert.equal(
      toMetaDescription({
        drink: drinkFixture({ manufacturer: '' }),
        category: undefined,
        lang: 'ja',
      }),
      '「久保田」の紹介です。アルコール度数は15%です。'
    )
    assert.equal(
      toMetaDescription({ drink: drinkFixture(bare), category: undefined, lang: 'ja' }),
      '「久保田」の紹介です。'
    )
    assert.equal(
      toMetaDescription({ drink: drinkEnFixture(bare), category: undefined, lang: 'en' }),
      'About Kubota'
    )
  })
})
