import { useCallback } from 'react'
import type { RefObject } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import { searchMessages as runSearch } from '@trapez-project/matrix-core'
import type { SearchOutcome, SearchQuery } from '@trapez-project/matrix-core'

/**
 * Searching, from React's side.
 *
 * All of the thinking is in `@trapez-project/matrix-core`; what is left here
 * is the client reference and a promise. The search panel keeps its own state
 * — what was typed, what came back — because nothing else in the application
 * needs to know about either.
 */
export function useSearch(clientRef: RefObject<MatrixClient | null>) {
  const searchMessages = useCallback(
    async (query: SearchQuery): Promise<SearchOutcome> => {
      const client = clientRef.current
      if (!client) {
        return { hits: [], count: 0, source: 'server', unsearchableRoomIds: [] }
      }
      return runSearch(client, query)
    },
    [clientRef],
  )

  return { searchMessages }
}
