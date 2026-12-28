/**
 * Puts text on the clipboard. `false` when the browser refuses: no
 * clipboard outside a secure page, or a permission the person did not give.
 * The caller says so rather than pretending it worked.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard) return false
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
