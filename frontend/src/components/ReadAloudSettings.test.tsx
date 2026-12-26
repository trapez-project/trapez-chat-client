// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import ReadAloudSettings from './ReadAloudSettings'
import { WithReadAloud, fakeReadAloud } from '../test/readAloud'
import type { ReadAloud } from '../a11y/readAloud'

const anna = { voiceURI: 'anna', name: 'Anna', lang: 'de-DE', localService: true, default: false } as SpeechSynthesisVoice

function setup(value: ReadAloud) {
  render(
    <WithReadAloud value={value}>
      <ReadAloudSettings />
    </WithReadAloud>,
  )
  return userEvent.setup()
}

describe('ReadAloudSettings', () => {
  it('is not there when reading aloud is not available', () => {
    setup(fakeReadAloud({ available: false }))
    expect(screen.queryByRole('button', { name: 'Read-aloud settings' })).toBeNull()
  })

  it('opens as a named dialog, and Escape gives the focus back', async () => {
    const user = setup(fakeReadAloud())
    const opener = screen.getByRole('button', { name: 'Read-aloud settings' })
    await user.click(opener)
    expect(screen.getByRole('dialog', { name: 'Read-aloud settings' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(opener).toHaveFocus()
  })

  it('turns reading new messages aloud on', async () => {
    const value = fakeReadAloud()
    const user = setup(value)
    await user.click(screen.getByRole('button', { name: 'Read-aloud settings' }))
    await user.click(screen.getByRole('switch', { name: 'Read new messages aloud' }))
    expect(value.update).toHaveBeenCalledWith({ continuous: true })
  })

  it('offers the local voices and the device default', async () => {
    const value = fakeReadAloud({ voices: [anna] })
    const user = setup(value)
    await user.click(screen.getByRole('button', { name: 'Read-aloud settings' }))
    const select = screen.getByLabelText('Voice')
    expect(screen.getByRole('option', { name: "The device's default" })).toBeInTheDocument()
    await user.selectOptions(select, 'anna')
    expect(value.update).toHaveBeenCalledWith({ voiceURI: 'anna' })
  })

  it('reads a sample on request', async () => {
    const value = fakeReadAloud()
    const user = setup(value)
    await user.click(screen.getByRole('button', { name: 'Read-aloud settings' }))
    await user.click(screen.getByRole('button', { name: 'Try it' }))
    expect(value.read).toHaveBeenCalledWith('sample', expect.stringContaining('Trapez'))
  })

  it('offers a way to stop while anything is being read, without opening anything', async () => {
    const value = fakeReadAloud({ speaking: '$e1' })
    const user = setup(value)
    await user.click(screen.getByRole('button', { name: 'Stop reading' }))
    expect(value.stop).toHaveBeenCalled()
  })
})
