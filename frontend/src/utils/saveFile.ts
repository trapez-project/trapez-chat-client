/**
 * Hands a file to the browser to save, the way a download link would.
 *
 * Nothing leaves the device: the content is made here and saved here. The
 * object URL is let go a moment later rather than at once, because some
 * browsers start reading it only after the click has returned.
 */
export function saveFile(name: string, content: string, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.style.display = 'none'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
