// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
    expect(matrix.setDisplay).toHaveBeenCalledWith({ contrast: 'high', largeControls: true, textScale: 150 })
  })

  it('presses no preset for a mix tuned by hand', async () => {
    await open({ display: { contrast: 'high', largeControls: false, textScale: 200 } })
    for (const preset of within(screen.getByRole('group', { name: 'Presets' })).getAllByRole('button')) {
      expect(preset).toHaveAttribute('aria-pressed', 'false')
    }
  })

  it('changes contrast and controls one at a time', async () => {
    const { user, matrix } = await open({ display: { contrast: 'standard', largeControls: true, textScale: 100 } })
    const contrast = screen.getByRole('combobox', { name: 'Contrast' })
    expect(contrast).toHaveValue('standard')
    expect(within(contrast).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Same as this device',
      'Standard',
      'High',
    ])
    expect(contrast).toHaveAccessibleDescription(/black on white/)
    expect(screen.getByRole('switch', { name: 'Large controls' })).toHaveAttribute('aria-checked', 'true')
    await user.selectOptions(contrast, 'high')
    expect(matrix.setDisplay).toHaveBeenCalledWith({ contrast: 'high' })
    await user.click(screen.getByRole('switch', { name: 'Large controls' }))
    expect(matrix.setDisplay).toHaveBeenCalledWith({ largeControls: false })
  })

  it("says what the device asks for while contrast follows it", async () => {
    await open({ deviceMoreContrast: true })
    const contrast = screen.getByRole('combobox', { name: 'Contrast' })
    expect(contrast).toHaveValue('device')
    expect(contrast).toHaveAccessibleDescription(/This device asks for more contrast, so it is on\./)
  })

  it("says nothing about the device once contrast is chosen here", async () => {
    await open({ deviceMoreContrast: true, display: { contrast: 'standard', largeControls: false, textScale: 100 } })
    expect(screen.getByRole('combobox', { name: 'Contrast' })).not.toHaveAccessibleDescription(/This device/)
  })

  it('offers the text sizes, and changes the size', async () => {
    const { user, matrix } = await open({ display: { contrast: 'device', largeControls: false, textScale: 125 } })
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

  describe('language', () => {
    afterEach(() => vi.restoreAllMocks())

    it('offers the device, and every language by its own name and in it', async () => {
      vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE'])
      await open({ languageChoice: 'device' })

      const language = screen.getByLabelText('Language')
      expect(language).toHaveValue('device')
      const options = within(language).getAllByRole('option')
      expect(options.map((o) => o.textContent)).toEqual([
        'Same as this device (Deutsch)',
        'English',
        'Deutsch',
        'Deutsch (Du)',
      ])
      // Marked as their language, so a screen reader says "Deutsch" in German
      // to somebody who cannot read the English around it.
      expect(options[1]).toHaveAttribute('lang', 'en')
      expect(options[2]).toHaveAttribute('lang', 'de')
      expect(options[3]).toHaveAttribute('lang', 'de')
    })

    it('chooses a language', async () => {
      const { user, matrix } = await open()
      await user.selectOptions(screen.getByLabelText('Language'), 'de')
      expect(matrix.setLanguage).toHaveBeenCalledWith('de')
    })
  })
})
