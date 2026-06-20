import { useContext } from 'react'
import { Ctx } from '../context/MatrixContext'
import type { MatrixContextValue } from '../context/MatrixContext'

export function useMatrix(): MatrixContextValue {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useMatrix must be used within MatrixProvider')
  return ctx
}
