import { defineConfig } from 'vitest/config'

// Deliberately separate from vite.config.ts.
//
// The dev server needs the React plugin and the Node polyfills that matrix-js-sdk
// expects in a browser. The unit tests need neither: they exercise pure functions,
// and pulling the polyfills in would slow every run down for no benefit. Component
// tests that do need a DOM opt in per file with the `@vitest-environment jsdom`
// pragma at the top.
export default defineConfig({
  test: {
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
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 85,
        statements: 90,
      },
    },
  },
})
