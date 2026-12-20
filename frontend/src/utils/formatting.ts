/**
 * Turning a selection in the message box into Markdown.
 *
 * Pure on purpose. The hard part of a formatting toolbar is not inserting the
 * characters, it is where the cursor ends up afterwards: wrap a selection and
 * it should stay selected inside its new markers; press the button with
 * nothing selected and the placeholder word should be selected, so that typing
 * replaces it. Both are arithmetic, and arithmetic is worth testing without a
 * browser in the way.
 */

export type FormatAction =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'codeblock'
  | 'quote'
  | 'ul'
  | 'ol'

export interface Formatted {
  /** The text that replaces the selection. */
  text: string
  /** Where the new selection starts, counted from the start of `text`. */
  selStart: number
  /** Where it ends. */
  selEnd: number
}

function wrap(
  text: string,
  before: string,
  after: string,
  placeholder: string,
): Formatted {
  return text.length
    ? {
        text: before + text + after,
        selStart: before.length,
        selEnd: before.length + text.length,
      }
    : {
        text: before + placeholder + after,
        selStart: before.length,
        selEnd: before.length + placeholder.length,
      }
}

/** The Markdown for one toolbar action, applied to the current selection. */
export function applyInline(selected: string, action: FormatAction): Formatted {
  switch (action) {
    case 'bold':      return wrap(selected, '**', '**', 'bold text')
    case 'italic':    return wrap(selected, '*', '*', 'italic text')
    case 'strike':    return wrap(selected, '~~', '~~', 'strikethrough')
    case 'code':      return wrap(selected, '`', '`', 'code')
    case 'codeblock': return wrap(selected, '```\n', '\n```', 'code block')
    case 'quote':     return wrap(selected, '> ', '', 'quoted text')
    case 'ul':        return wrap(selected, '- ', '', 'list item')
    case 'ol':        return wrap(selected, '1. ', '', 'list item')
  }
}
