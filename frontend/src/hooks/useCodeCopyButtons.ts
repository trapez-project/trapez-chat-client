import { useEffect, type RefObject } from 'react'
import { useLingui } from '@lingui/react/macro'
import { copyText } from '../utils/clipboard'

/**
 * A Copy button on every code block in a message.
 *
 * The message's HTML arrives as a string, sanitised, and is set as it is, so
 * the buttons cannot be part of it: the sanitiser rightly keeps buttons out
 * of what other people send. They are added to the rendered blocks instead,
 * after each render of new HTML, and taken away before the next.
 *
 * The text copied is the code as it was written, read before the button
 * goes in, so the button's own word never ends up on the clipboard.
 */
export function useCodeCopyButtons(ref: RefObject<HTMLElement | null>, html: string) {
  const { t } = useLingui()
  const word = t`Copy`
  const name = t`Copy code`
  const done = t`Copied`
  const refused = t`Could not copy`

  useEffect(() => {
    const root = ref.current
    if (!root) return
    const buttons: HTMLButtonElement[] = []
    const timers: number[] = []

    for (const pre of Array.from(root.querySelectorAll('pre'))) {
      const code = (pre.querySelector('code') ?? pre).textContent ?? ''
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'copy-code'
      const show = (text: string, label: string) => {
        button.textContent = text
        button.setAttribute('aria-label', label)
      }
      show(word, name)
      button.addEventListener('click', (event) => {
        // Not a click on the message: that would tick a task-list box.
        event.stopPropagation()
        void copyText(code).then((ok) => {
          show(ok ? done : refused, ok ? done : refused)
          timers.push(window.setTimeout(() => show(word, name), 2000))
        })
      })
      const host = pre.parentElement?.classList.contains('hljs-wrapper') ? pre.parentElement : pre
      host.classList.add('has-copy')
      host.appendChild(button)
      buttons.push(button)
    }

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer))
      buttons.forEach((button) => button.remove())
    }
  }, [ref, html, word, name, done, refused])
}
