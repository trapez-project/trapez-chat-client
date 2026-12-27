import { defineConfig } from '@lingui/cli'
import { formatter } from '@lingui/format-po'

// The English text in the code is the message id, so a component reads the
// way it renders, and translators work in PO files, the format their tools
// expect. See doc/i18n.md.
export default defineConfig({
  sourceLocale: 'en',
  // `de` says "Sie"; `de-x-informal` says "du" and translates only the
  // sentences that address the reader, taking the rest from `de`.
  locales: ['en', 'de', 'de-x-informal'],
  fallbackLocales: { 'de-x-informal': 'de' },
  // Each message says which file it is from, but not which line: with line
  // numbers, every edit above a sentence moved its reference, and the CI's
  // `lingui check sync` failed on a catalog nobody needed to touch.
  format: formatter({ lineNumbers: false }),
  catalogs: [
    {
      path: '<rootDir>/src/locales/{locale}/messages',
      include: ['src'],
      exclude: ['**/*.test.ts', '**/*.test.tsx', 'src/test/**'],
    },
  ],
})
