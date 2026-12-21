import { useContext } from 'react'
import { Ctx } from '../context/matrixContextValue'
import type { MatrixContextValue } from '../context/matrixContextValue'

export function useMatrix(): MatrixContextValue {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useMatrix must be used within MatrixProvider')
  return ctx
}
