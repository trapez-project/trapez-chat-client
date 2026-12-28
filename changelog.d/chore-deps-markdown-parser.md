### Security

- **A crafted message can no longer stall the browsers that show it.** The
  Markdown parser (marked 18.4.4) took quadratic time over long runs of `*` or
  `_` with a closing delimiter somewhere after them, so one message built that
  way could hold up the tab of everybody who opened the channel. The same update reads
  a task list item with spaces inside its brackets as a task, and lets
  strikethrough start right after `*` or `_`.
- DOMPurify 3.5.2. Its fixes concern options Trapez does not use
  (`SAFE_FOR_TEMPLATES`, `FORCE_BODY`, `WHOLE_DOCUMENT`); updated anyway, as the
  sanitizer is where the line against script in messages is drawn.
