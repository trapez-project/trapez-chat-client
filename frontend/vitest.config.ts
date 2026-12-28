import { defineConfig } from 'vitest/config'
import { lingui } from '@lingui/vite-plugin'

// Deliberately separate from vite.config.ts.
//
// The dev server needs the React plugin and the Node polyfills that matrix-js-sdk
// expects in a browser. The unit tests need neither: they exercise pure functions,
// and pulling the polyfills in would slow every run down for no benefit. Component
// tests that do need a DOM opt in per file with the `@vitest-environment jsdom`
// pragma at the top.
export default defineConfig({
  // The one plugin the tests do need: without it, a component that says
  // `<Trans>` would render the macro, not the words, and a `.po` import would
  // not load. See doc/i18n.md.
  plugins: [lingui({ macroTransform: true })],
  // The background blur's model, read whole by its checksum test.
  assetsInclude: ['**/*.tflite'],
  test: {
    setupFiles: ['src/test/i18n.ts'],
    // Pure functions first. A test that needs a DOM says so in its own file.
    environment: 'node',
    globals: true,
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      // Only the code we have decided to hold to a standard. Raising this list is
      // the point of M0; see ROADMAP.md.
      // appConfig.ts is here because an administrator edits the file it reads,
      // by hand, on a production machine — the same reason its tests exist.
      include: ['src/utils/**', 'src/matrix/**', 'src/appConfig.ts'],
      // callMedia.ts is the one file in src/matrix that is not ours to test
      // here. It is a thin wrapper around LiveKit's `Room`: it builds one,
      // subscribes to its events, and re-reads its participants. A unit test
      // of that would be a test of a fake LiveKit written from our own
      // assumptions about how LiveKit behaves — which is exactly the thing a
      // test is supposed to check rather than restate. It is covered where it
      // can actually fail, by `e2e/specs/calls.spec.ts`, where two people join
      // one call and each hears the other. The parts of the file that are ours
      // — `statusOf` and `IDLE_STATE` — have unit tests in callMedia.test.ts.
      exclude: ['src/matrix/callMedia.ts'],
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 85,
        statements: 90,
      },
    },
  },
})
