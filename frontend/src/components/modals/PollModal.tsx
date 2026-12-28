import { useRef, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import type { FormEvent } from 'react'
import Dialog from '../../a11y/Dialog'
import { plainError } from '../../utils/plainError'
import { MAX_ANSWERS } from '../../matrix/polls'

/**
 * Starting a poll: a question, two answers or more, and whether the results
 * show while it runs.
 *
 * One answer per person, as Element offers it: a poll started here is voted
 * on there and the other way round, and a choice of several answers would
 * be the one thing that did not travel. That a vote is not anonymous is said
 * here, before the poll exists, and again under it.
 */
export default function PollModal({ onClose, onStart, initialQuestion = '' }: {
  onClose: () => void
  onStart: (question: string, answers: string[], disclosed: boolean) => Promise<void>
  /** The question, already filled in: what `/poll` was given. */
  initialQuestion?: string
}) {
  const { t } = useLingui()
  const [question, setQuestion] = useState(initialQuestion)
  const [answers, setAnswers] = useState<string[]>(['', ''])
  const [disclosed, setDisclosed] = useState(true)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const answerRefs = useRef<(HTMLInputElement | null)[]>([])
  // Where the focus goes once the list of answers has changed.
  const focusNext = useRef<number | null>(null)

  const setAnswer = (index: number, value: string): void => {
    setAnswers((before) => before.map((answer, i) => (i === index ? value : answer)))
  }
  const addAnswer = (): void => {
    focusNext.current = answers.length
    setAnswers((before) => [...before, ''])
  }
  const removeAnswer = (index: number): void => {
    focusNext.current = Math.min(index, answers.length - 2)
    setAnswers((before) => before.filter((_, i) => i !== index))
  }
  const attach = (index: number) => (element: HTMLInputElement | null): void => {
    answerRefs.current[index] = element
    if (element && focusNext.current === index) {
      focusNext.current = null
      element.focus()
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const asked = question.trim()
    const given = answers.map((answer) => answer.trim()).filter((answer) => answer !== '')
    if (asked === '' || given.length < 2) {
      setProblem(t`Write a question and at least two answers.`)
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      await onStart(asked, given, disclosed)
      onClose()
    } catch (err: unknown) {
      setProblem(plainError(err, t`The poll could not be started. Try again.`, {
        words: { M_FORBIDDEN: t`You are not allowed to send messages here.` },
      }))
      setBusy(false)
    }
  }

  return (
    <Dialog
      onClose={onClose}
      labelledBy="poll-title"
      panelClassName="w-[28rem] max-w-[92vw] max-h-[90dvh] overflow-y-auto rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700"
    >
      <h2 id="poll-title" className="mb-3 text-sm font-semibold text-white">
        <Trans>Start a poll</Trans>
      </h2>
      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        <div>
          <label htmlFor="poll-question" className="mb-1 block text-xs font-medium text-gray-300">
            <Trans>Question</Trans>
          </label>
          <input
            id="poll-question"
            autoFocus
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={busy}
            className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white outline-hidden ring-1 ring-gray-600 focus:ring-purple-500 disabled:opacity-50"
          />
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-medium text-gray-300"><Trans>Answers</Trans></legend>
          {answers.map((answer, index) => {
            // Named, so that a translator sees `{number}` rather than `{0}`.
            const number = index + 1
            return (
              <div key={index} className="flex items-center gap-2">
                <input
                  ref={attach(index)}
                  value={answer}
                  onChange={(e) => setAnswer(index, e.target.value)}
                  aria-label={t`Answer ${number}`}
                  disabled={busy}
                  className="min-w-0 flex-1 rounded-md bg-gray-700 px-3 py-1.5 text-sm text-white outline-hidden ring-1 ring-gray-600 focus:ring-purple-500 disabled:opacity-50"
                />
                {answers.length > 2 && (
                  <button
                    type="button"
                    onClick={() => removeAnswer(index)}
                    aria-label={t`Remove answer ${number}`}
                    disabled={busy}
                    className="min-h-6 min-w-6 rounded-md px-2 py-1 text-gray-300 hover:bg-gray-700 hover:text-white"
                  >
                    <span aria-hidden="true">✕</span>
                  </button>
                )}
              </div>
            )
          })}
          {answers.length < MAX_ANSWERS && (
            <button
              type="button"
              onClick={addAnswer}
              disabled={busy}
              className="rounded-md px-2 py-1 text-xs font-medium text-purple-300 hover:bg-gray-700 hover:text-purple-200"
            >
              <Trans>Add an answer</Trans>
            </button>
          )}
        </fieldset>

        <label className="flex cursor-pointer items-start gap-2 text-xs text-gray-200">
          <input
            type="checkbox"
            checked={disclosed}
            onChange={(e) => setDisclosed(e.target.checked)}
            disabled={busy}
            aria-describedby="poll-disclosed-note"
            className="mt-0.5 accent-purple-500"
          />
          <span>
            <span className="block font-medium"><Trans>Show the results while the poll is open</Trans></span>
            <span id="poll-disclosed-note" className="block text-gray-400">
              <Trans>Otherwise they are shown once you end it.</Trans>
            </span>
          </span>
        </label>

        <p className="rounded-md bg-gray-700/50 px-3 py-2 text-xs text-gray-300">
          <Trans>Not anonymous: everyone in this conversation will see who chose what.</Trans>
        </p>

        {problem && <p role="alert" className="text-xs text-red-300">{problem}</p>}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-gray-300 transition-colors hover:bg-gray-700 hover:text-gray-100">
            <Trans>Cancel</Trans>
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-purple-600 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-purple-500 disabled:opacity-40"
          >
            {busy ? <Trans>Starting…</Trans> : <Trans>Start poll</Trans>}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
