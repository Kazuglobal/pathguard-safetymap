import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { YearEndMap } from '@/components/accidents/year-end-map'

it('updates the map, region, daily chart and ranking together across the new year', () => {
  render(<YearEndMap />)
  const map = within(screen.getByRole('group', { name: '都道府県を選択' }))
  const details = within(screen.getByRole('complementary'))
  const region = details.getByRole('combobox')
  expect(map.getAllByRole('button')).toHaveLength(47)
  expect(details.getByText('-11.9%')).toBeVisible()
  fireEvent.click(map.getByRole('button', { name: '青森県 +15.6%' }))
  expect(region).toHaveValue('02')
  expect(details.getByText(/649件（84日間）/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: /^年始/ }))
  expect(map.getByRole('button', { name: '青森県 +0.1%' })).toHaveAttribute('aria-pressed', 'true')
  expect(details.getByText(/281件（42日間）/)).toBeVisible()
  expect(details.getAllByRole('button', { name: /^1\// })).toHaveLength(7)
  fireEvent.change(region, { target: { value: '00' } })
  expect(details.getByText('-26.8%')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: /^年末\s*12/ }))
  expect(details.getByText('+3.1%')).toBeVisible()
  fireEvent.click(details.getByRole('button', { name: /秋田県/ }))
  expect(region).toHaveValue('05')
  expect(map.getByRole('button', { name: '秋田県 +34.2%' })).toHaveAttribute('aria-pressed', 'true')
})
