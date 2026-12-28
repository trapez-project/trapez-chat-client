import { useId, useState } from 'react'
import { Plural, Trans } from '@lingui/react/macro'
import { t as tNow } from '@lingui/core/macro'
import { useMatrix } from '../hooks/useMatrix'
import { plainError } from '../utils/plainError'
import type { PollRecord } from '../types/matrix'

/**
 * A poll in the timeline: the question, the answers to choose from, and how
 * the voting stands.
 *
 * The answers are buttons that say whether they are pressed, not radio
 * buttons. A radio group moves its choice with the arrow keys, and here a
 * choice is a vote that is sent: walking through the answers would vote for
 * each of them in turn. Pressing your own answer again takes the vote back.
 *
 * What it does not hide is that a vote is signed by whoever cast it. The
 * line under every poll says so, because "not anonymous" is the first thing
 * anybody asks about a poll at work, and the answer is the same whatever
 * the poll is set to show.
 */
export default function PollCard({ pollId, poll }: { pollId: string; poll: PollRecord }) {
  const { votePoll, endPoll } = useMatrix()
  const ids = useId()
  // The vote just sent, shown until the server's copy of it comes back and
  // `poll.mine` says the same. Kept with what it was sent against, so that a
  // vote changed elsewhere in the meantime is not covered up.
  const [sent, setSent] = useState<{ over: string; answers: string[] } | null>(null)
  const [confirmingEnd, setConfirmingEnd] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const mineKey = poll.mine.join('\n')
  const chosen = sent && sent.over === mineKey ? sent.answers : poll.mine
  const showResults = poll.disclosed || poll.ended
  const most = Math.max(0, ...poll.answers.map((answer) => answer.votes))
  const voters = poll.voters
  const unreadable = poll.unreadableVotes
  const allowed = poll.maxSelections
  // A poll you have just started is on screen before the server has it, under
  // an id the SDK made up. A vote or an end sent now would point at that id,
  // which the server has never heard of, and nobody would ever count it.
  const onServer = !pollId.startsWith('~')

  const choose = (answerId: string): void => {
    if (!onServer) return
    let next: string[]
    if (chosen.includes(answerId)) next = chosen.filter((id) => id !== answerId)
    else if (allowed === 1) next = [answerId]
    else if (chosen.length < allowed) next = [...chosen, answerId]
    else return
    setSent({ over: mineKey, answers: next })
    setProblem(null)
    votePoll(pollId, next).catch((error: unknown) => {
      setSent(null)
      setProblem(plainError(error, tNow`Your vote could not be sent. Try again.`))
    })
  }

  const end = (): void => {
    setConfirmingEnd(false)
    setProblem(null)
    const top = poll.answers.filter((answer) => most > 0 && answer.votes === most).map((answer) => answer.text)
    const result = top.join(', ')
    const text = top.length === 0
      ? tNow`The poll has ended. Nobody voted.`
      : tNow`The poll has ended. Top answer: ${result}`
    endPoll(pollId, text).catch((error: unknown) => {
      setProblem(plainError(error, tNow`The poll could not be ended. Try again.`))
    })
  }

  const share = (votes: number): number => (voters === 0 ? 0 : Math.round((votes / voters) * 100))

  return (
    <div className="mt-1 max-w-md rounded-lg border border-gray-200 bg-white p-3">
      <p id={`${ids}-question`} className="font-medium text-gray-900">
        <span aria-hidden="true" className="mr-1">📊</span>
        {poll.question}
      </p>
      {allowed > 1 && !poll.ended && (
        <p className="text-xs text-gray-600">
          <Plural value={allowed} one="Choose # answer." other="Choose up to # answers." />
        </p>
      )}

      {poll.ended ? (
        <ul aria-labelledby={`${ids}-question`} className="mt-2 space-y-1.5">
          {poll.answers.map((answer) => (
            <li key={answer.id} className="text-sm">
              <AnswerLine
                text={answer.text}
                votes={answer.votes}
                share={share(answer.votes)}
                top={most > 0 && answer.votes === most}
                mine={chosen.includes(answer.id)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <div role="group" aria-labelledby={`${ids}-question`} className="mt-2 space-y-1.5">
          {poll.answers.map((answer, index) => {
            // Named, so that a translator sees `{votes}` rather than `{0}`.
            const votes = answer.votes
            return (
            <button
              key={answer.id}
              type="button"
              aria-pressed={chosen.includes(answer.id)}
              aria-disabled={onServer ? undefined : true}
              aria-describedby={showResults ? `${ids}-result-${index}` : undefined}
              onClick={() => choose(answer.id)}
              className={`block w-full rounded-md border px-3 py-1.5 text-left text-sm transition-colors ${
                chosen.includes(answer.id)
                  ? 'border-purple-600 bg-purple-50 text-gray-900'
                  : 'border-gray-300 text-gray-800 hover:bg-gray-50'
              }`}
            >
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className="w-4 text-purple-700">{chosen.includes(answer.id) ? '✓' : ''}</span>
                <span className="flex-1">{answer.text}</span>
                {showResults && (
                  <span id={`${ids}-result-${index}`} className="text-xs text-gray-600">
                    <Plural value={votes} one="# vote" other="# votes" />, {share(votes)}%
                  </span>
                )}
              </span>
              {showResults && <Bar share={share(votes)} />}
            </button>
            )
          })}
        </div>
      )}

      <p className="mt-2 text-xs text-gray-600">
        {poll.ended ? (
          <Plural value={voters} one="Ended. # vote." other="Ended. # votes." />
        ) : poll.disclosed ? (
          <Plural value={voters} one="# vote so far." other="# votes so far." />
        ) : (
          <Plural
            value={voters}
            one="# vote so far. The results are shown when the poll ends."
            other="# votes so far. The results are shown when the poll ends."
          />
        )}{' '}
        <Trans>Not anonymous: everyone in this conversation can see who chose what.</Trans>
      </p>
      {unreadable > 0 && (
        <p className="mt-1 text-xs text-gray-600">
          <Plural
            value={unreadable}
            one="# vote could not be read on this device and is not counted."
            other="# votes could not be read on this device and are not counted."
          />
        </p>
      )}

      {poll.canEnd && onServer && !confirmingEnd && (
        <button
          type="button"
          onClick={() => setConfirmingEnd(true)}
          className="mt-2 rounded-md px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
        >
          <Trans>End poll</Trans>
        </button>
      )}
      {poll.canEnd && onServer && confirmingEnd && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-gray-700"><Trans>End the poll now? Nobody can vote after that.</Trans></span>
          <button
            type="button"
            onClick={end}
            className="rounded-md bg-red-600 px-2 py-1 font-semibold text-white hover:bg-red-500"
          >
            <Trans>End poll</Trans>
          </button>
          <button
            type="button"
            onClick={() => setConfirmingEnd(false)}
            className="rounded-md px-2 py-1 font-medium text-gray-700 hover:bg-gray-100"
          >
            <Trans>Keep it open</Trans>
          </button>
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-xs text-red-700">{problem}</p>
      )}
    </div>
  )
}

function Bar({ share }: { share: number }) {
  return (
    <span aria-hidden="true" className="mt-1 block h-1.5 w-full rounded-full bg-gray-200">
      <span className="block h-1.5 rounded-full bg-purple-600" style={{ width: `${share}%` }} />
    </span>
  )
}

function AnswerLine({ text, votes, share, top, mine }: { text: string; votes: number; share: number; top: boolean; mine: boolean }) {
  return (
    <>
      <span className="flex items-center gap-2">
        <span className={`flex-1 ${top ? 'font-semibold text-gray-900' : 'text-gray-800'}`}>
          {text}
          {top && <span className="ml-1 text-xs font-normal text-purple-700"><Trans>(most votes)</Trans></span>}
          {mine && <span className="ml-1 text-xs font-normal text-gray-600"><Trans>(your vote)</Trans></span>}
        </span>
        <span className="text-xs text-gray-600">
          <Plural value={votes} one="# vote" other="# votes" />, {share}%
        </span>
      </span>
      <Bar share={share} />
    </>
  )
}
