import { createContext, useContext, useEffect, useLayoutEffect, useRef } from 'react'

/**
 * Actions for the quick-access list (Ctrl+K), offered by the components
 * that can carry them out.
 *
 * The list knows nothing about dialogs and panels. A component that opens
 * one registers an action while it is on screen, and takes it back when it
 * goes; the list shows whatever is registered. So the invitation is offered
 * only while there is a channel to invite to, because the component that
 * owns that dialog is only there then — and a new panel joins the list by
 * registering, not by being taught to it.
 */
export interface PaletteAction {
  /** Stable, so that registering again replaces rather than adds. */
  id: string
  /** As the list shows it, already translated. */
  label: string
  /**
   * For an action that uses what was typed, such as search: its label once
   * something has been. Such an action is offered whatever was typed.
   */
  labelFor?: (query: string) => string
  /** Other words it is found by, already translated. Not shown. */
  keywords?: string
  /** About the conversation that is open, or about the whole workspace. */
  scope: 'conversation' | 'workspace'
  /**
   * Offered first while nothing is typed: something that has just happened,
   * so that Ctrl+K and Enter is enough to get to it.
   */
  prominent?: boolean
  /** Called once the list has closed, with what had been typed. */
  run: (query: string) => void
}

/** The half every component needs: stable, so registering re-renders nothing. */
export interface PaletteRegistrar {
  register: (action: PaletteAction) => () => void
}

export const PaletteRegistrarCtx = createContext<PaletteRegistrar | null>(null)
export const PaletteActionsCtx = createContext<readonly PaletteAction[]>([])

/**
 * Offers an action in the quick-access list while the calling component is
 * mounted. `null` offers nothing, for a component that only sometimes can.
 * Without a provider, as in a test that renders one component, it does
 * nothing.
 */
export function usePaletteAction(action: PaletteAction | null): void {
  const registrar = useContext(PaletteRegistrarCtx)
  // The latest `run` and `labelFor`, without registering anew on every render:
  // they are usually written inline and so are new each time. A ref rather
  // than `useEffectEvent`, because the list calls `labelFor` while it renders,
  // which an effect event refuses.
  const latest = useRef(action)
  useLayoutEffect(() => {
    latest.current = action
  })

  const id = action?.id
  const label = action?.label
  const keywords = action?.keywords
  const scope = action?.scope
  const prominent = action?.prominent ?? false
  const takesQuery = action?.labelFor !== undefined

  useEffect(() => {
    if (!registrar || id === undefined || label === undefined || scope === undefined) return
    return registrar.register({
      id,
      label,
      keywords,
      scope,
      prominent,
      labelFor: takesQuery ? (query) => latest.current?.labelFor?.(query) ?? label : undefined,
      run: (query) => latest.current?.run(query),
    })
  }, [registrar, id, label, keywords, scope, prominent, takesQuery])
}

/** What is on offer now, for the list itself. */
export function usePaletteActions(): readonly PaletteAction[] {
  return useContext(PaletteActionsCtx)
}
