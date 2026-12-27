// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import DisplaySettings from './DisplaySettings'
import { renderWithMatrix } from '../test/matrix'

async function open(overrides = {}) {
  const rendered = renderWithMatrix(<DisplaySettings />, overrides)
  await rendered.user.click(screen.getByRole('button', { name: 'Display settings' }))
  return rendered
}

describe('DisplaySettings', () => {
  it('opens as a named dialog, and Escape gives the focus back', async () => {
    const { user } = await open()
    expect(screen.getByRole('dialog', { name: 'Display settings' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Display settings' })).toHaveFocus()
  })

  it('offers presets named for the look, and says which one is in use', async () => {
    await open()
    const standard = screen.getByRole('button', { name: 'Standard' })
    expect(standard).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'High contrast, large text' })).toHaveAttribute('aria-pressed', 'false')
    // What a preset sets is said, not left to be found out by trying it.
    expect(screen.getByRole('button', { name: 'High contrast, large text' })).toHaveAccessibleDescription(
      'High contrast, large controls and text at 150%.',
    )
  })

  it('sets all three values from a preset', async () => {
    const { user, matrix } = await open()
    await user.click(screen.getByRole('button', { name: 'High contrast, large text' }))
    expect(matrix.setDisplay).toHaveBeenCalledWith({ highContrast: true, largeControls: true, textScale: 150 })
  })

  it('presses no preset for a mix tuned by hand', async () => {
    await open({ display: { highContrast: true, largeControls: false, textScale: 200 } })
    for (const preset of within(screen.getByRole('group', { name: 'Presets' })).getAllByRole('button')) {
      expect(preset).toHaveAttribute('aria-pressed', 'false')
    }
  })

  it('changes contrast and controls one at a time', async () => {
    const { user, matrix } = await open({ display: { highContrast: false, largeControls: true, textScale: 100 } })
    const contrast = screen.getByRole('switch', { name: 'High contrast' })
    expect(contrast).toHaveAttribute('aria-checked', 'false')
    expect(contrast).toHaveAccessibleDescription(/Black on white/)
    expect(screen.getByRole('switch', { name: 'Large controls' })).toHaveAttribute('aria-checked', 'true')
    await user.click(contrast)
    expect(matrix.setDisplay).toHaveBeenCalledWith({ highContrast: true })
    await user.click(screen.getByRole('switch', { name: 'Large controls' }))
    expect(matrix.setDisplay).toHaveBeenCalledWith({ largeControls: false })
  })

  it('offers the text sizes, and changes the size', async () => {
    const { user, matrix } = await open({ display: { highContrast: false, largeControls: false, textScale: 125 } })
    const size = screen.getByRole('combobox', { name: 'Text size' })
    expect(size).toHaveValue('125')
    expect(within(size).getAllByRole('option').map((o) => o.textContent)).toEqual([
      '100% (standard)',
      '125%',
      '150%',
      '175%',
      '200%',
    ])
    await user.selectOptions(size, '200')
    expect(matrix.setDisplay).toHaveBeenCalledWith({ textScale: 200 })
  })
})
