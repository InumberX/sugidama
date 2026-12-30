// The drink page's meta description: the CMS's own, or one built from the
// drink's facts. No published drink has a description yet, so without the
// built one every drink would share the site's.
import type { Drink } from '../../../data/drinks.types.ts'
import type { Term } from '../../../data/terms.types.ts'
import { defineMessages, type Lang } from '../../../utils/i18n.ts'

type Facts = { name: string; category?: string; manufacturer?: string; abv?: number }

const MESSAGES = defineMessages({
  ja: {
    build: ({ name, category, manufacturer, abv }: Facts): string => {
      const facts = [
        ...(manufacturer ? [`製造元は${manufacturer}`] : []),
        ...(abv ? [`アルコール度数は${abv}%`] : []),
      ].join('、')
      return `「${name}」${category ? `（${category}）` : ''}の紹介です。${facts && `${facts}です。`}`
    },
  },
  en: {
    // No closing period: a manufacturer often ends in one ("Co., Ltd.").
    build: ({ name, category, manufacturer, abv }: Facts): string => {
      const facts = [
        ...(abv ? [`${abv}% ABV`] : []),
        ...(manufacturer ? [`made by ${manufacturer}`] : []),
      ].join(', ')
      return `About ${name}${category ? ` (${category})` : ''}${facts && `: ${facts}`}`
    },
  },
})

/** Each fact the CMS lacks is left out, a 0% strength included, as on the page itself. */
export const toMetaDescription = ({
  drink,
  category,
  lang,
}: {
  drink: Drink
  category: Term | undefined
  lang: Lang
}): string =>
  drink.description?.trim() ||
  MESSAGES[lang].build({
    name: drink.subject,
    category: category?.label,
    manufacturer: drink.manufacturer,
    abv: drink.abv ?? undefined,
  })
