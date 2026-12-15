import { describe, it, expect } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EntityIcon from '../src/components/EntityIcon'
import IconStudioPicker from '../src/components/IconStudioPicker'
import { EXPENSE_CATEGORIES } from '../src/lib/i18n'
import {
  deriveMonogram,
  ICON_CATALOG,
  ICON_COLOR_SWATCHES,
  parseIconValue,
  searchIconItems,
  sortCategoriesByUsage,
} from '../src/lib/iconRegistry'
import { makeTx } from './helpers/testFixtures'

describe('Vector Icon Registry, Icon Studio & Smart QuickLog Ordering', () => {
  it('provides 60+ curated vector icons and 12 Nusantara-Calm color swatches', () => {
    expect(ICON_CATALOG.length).toBeGreaterThanOrEqual(60)
    expect(ICON_COLOR_SWATCHES.length).toBe(12)
  })

  it('parses vector keys, monograms, legacy emojis, and custom emojis cleanly', () => {
    const vec = parseIconValue('icon:coffee')
    expect(vec.kind).toBe('vector')
    if (vec.kind === 'vector') expect(vec.iconId).toBe('coffee')

    const mono = parseIconValue('mono:ko')
    expect(mono).toEqual({ kind: 'mono', letters: 'KO' })

    const legacy = parseIconValue('🍽️')
    expect(legacy.kind).toBe('vector')
    if (legacy.kind === 'vector') expect(legacy.iconId).toBe('utensils')

    const customEmoji = parseIconValue('🍣')
    expect(customEmoji).toEqual({ kind: 'emoji', emoji: '🍣' })
  })

  it('derives clean 1-2 letter monograms from labels', () => {
    expect(deriveMonogram('Kopi Susu')).toBe('KS')
    expect(deriveMonogram('Gym')).toBe('GY')
    expect(deriveMonogram('')).toBe('EK')
  })

  it('supports bilingual ID/EN search and group filtering', () => {
    expect(searchIconItems('kopi').some((i) => i.id === 'coffee')).toBe(true)
    expect(searchIconItems('bensin').some((i) => i.id === 'fuel')).toBe(true)
    expect(searchIconItems('', 'health').every((i) => i.group === 'health')).toBe(true)
  })

  it('bubbles frequently used categories to the front for Smart QuickLog ordering', () => {
    const txs = [
      makeTx({ id: 't1', categoryId: 'hiburan' }),
      makeTx({ id: 't2', categoryId: 'hiburan' }),
      makeTx({ id: 't3', categoryId: 'hiburan' }),
      makeTx({ id: 't4', categoryId: 'transport' }),
    ]
    const sorted = sortCategoriesByUsage(EXPENSE_CATEGORIES, txs)
    expect(sorted[0].id).toBe('hiburan')
    expect(sorted[1].id).toBe('transport')
  })

  it('renders EntityIcon and IconStudioPicker cleanly across all modes', () => {
    const vecHtml = renderToStaticMarkup(
      React.createElement(EntityIcon, { value: 'icon:coffee', color: '#0F766E', size: 'md' }),
    )
    expect(vecHtml).toContain('<svg')

    const monoHtml = renderToStaticMarkup(
      React.createElement(EntityIcon, { value: 'mono:KO', color: '#0F766E', size: 'md' }),
    )
    expect(monoHtml).toContain('KO')

    const studioHtml = renderToStaticMarkup(
      React.createElement(IconStudioPicker, {
        value: 'icon:coffee',
        color: '#0F766E',
        onChangeValue: () => undefined,
        onChangeColor: () => undefined,
        previewLabel: 'Kopi Pagi',
        locale: 'id',
      }),
    )
    expect(studioHtml).toContain('Kopi Pagi')
    expect(studioHtml).toContain('Monogram')
  })
})
