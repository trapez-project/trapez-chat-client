import { defineConfig, devices } from '@playwright/test'

// Inside the e2e compose network the services reach each other by name. The
// browser runs in the Playwright container, so `localhost` there is that
// container — never the host and never Synapse. Every URL a test uses has to
// be a service name for this reason.
const FRONTEND = process.env.TRAPEZ_E2E_FRONTEND ?? 'http://frontend-e2e:5173'

export default defineConfig({
  testDir: './specs',
  outputDir: './test-results',

  // A test that needs more than half a minute is either waiting for something
  // it should assert on, or has found a real performance problem. Both are
  // worth seeing as a failure.
  timeout: 30_000,
  expect: { timeout: 10_000 },

  // Tests register their own users and create their own rooms, so they do not
  // collide. Full parallelism is safe and keeps the suite quick.
  fullyParallel: true,

  // Two, not the default half-the-cores.
  //
  // A test here may open three browsers at once — two people talking, or
  // three in a group conversation — so four workers can mean a dozen Chromium
  // instances beside Synapse and the frontend container. On eight cores that
  // starved the three-browser test badly enough that a client stopped syncing
  // and the test failed about one run in three, with no error anywhere: it
  // simply waited out its timeout. Capping the workers made the suite steady,
  // and costs a few seconds.
  workers: 2,

  // In CI a `.only` left in a spec would silently skip everything else.
  forbidOnly: !!process.env.CI,

  // Locally a flake is a signal worth seeing; in CI one retry keeps a shared
  // Synapse under load from failing the build for no reason.
  retries: process.env.CI ? 1 : 0,

  reporter: process.env.CI
    ? [['github'], ['html', { outputFolder: './playwright-report', open: 'never' }]]
    : [['list'], ['html', { outputFolder: './playwright-report', open: 'never' }]],

  use: {
    baseURL: FRONTEND,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',

    // Calls need a microphone and a camera that do not exist in a container.
    // Chromium's fake devices produce a test tone and a moving pattern, which
    // is enough to prove a track was negotiated and is flowing.
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
      ],
    },
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
