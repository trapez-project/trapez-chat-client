import { useMemo, useState, type ReactNode } from 'react'
import { PaletteActionsCtx, PaletteRegistrarCtx, type PaletteAction, type PaletteRegistrar } from './paletteContext'

/** Holds what the components offer to the quick-access list. */
export default function PaletteProvider({ children }: { children: ReactNode }) {
  const [actions, setActions] = useState<readonly PaletteAction[]>([])

  const registrar = useMemo<PaletteRegistrar>(() => ({
    register(action) {
      setActions((current) => [...current.filter((a) => a.id !== action.id), action])
      return () => setActions((current) => current.filter((a) => a !== action))
    },
  }), [])

  return (
    <PaletteRegistrarCtx.Provider value={registrar}>
      <PaletteActionsCtx.Provider value={actions}>{children}</PaletteActionsCtx.Provider>
    </PaletteRegistrarCtx.Provider>
  )
}
