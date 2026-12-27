import { defineConfig, devices } from '@playwright/test'

// The client, as the browser sees it.
//
// `localhost`, and not the service name, because a browser hands out a
// microphone and a working `crypto.subtle` only to a *secure context*: HTTPS,
// or `localhost`. MatrixRTC needs both — the microphone to be heard, and
// `crypto.subtle` to work out the identity each participant has on the media
// server. Served from `http://frontend-e2e:5173` the calls simply do not
// work, and they fail quietly: the call connects and the participant list
// stays empty.
//
// The Playwright container therefore shares the frontend container's network
// namespace (see docker-compose.e2e.yml), which makes the client answer on
// `localhost` there. Chromium's
// `--unsafely-treat-insecure-origin-as-secure` was tried first and does
// nothing here.
//
// Everything else is still addressed by service name: `localhost` in this
// container is the frontend, never Synapse and never the host.
const FRONTEND = process.env.TRAPEZ_E2E_FRONTEND ?? 'http://localhost:5173'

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

    // Trapez speaks the browser's language, and every test finds its buttons
    // by their English words. Pinned, so that a machine set up in German does
    // not fail the whole suite; specs/languages.spec.ts asks for German itself.
    locale: 'en-US',

    // Calls need a microphone and a camera that do not exist in a container.
    // Chromium's fake devices produce a test tone and a moving pattern, which
    // is enough to prove a track was negotiated and is flowing.
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        // Sharing a screen opens a picker that a test cannot click. This
        // answers it with the current tab, which is the only thing a
        // container has to show anyway.
        '--auto-accept-this-tab-capture',
        '--auto-select-desktop-capture-source=Entire screen',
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
