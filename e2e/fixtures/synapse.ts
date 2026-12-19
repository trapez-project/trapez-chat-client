/**
 * Talking to the throwaway Synapse directly.
 *
 * Creating a user through the login form is itself worth testing, and
 * `auth.spec.ts` does exactly that. Every other spec needs a user to exist
 * without caring how, and driving the form each time would make those tests
 * slow and make them fail for reasons that have nothing to do with what they
 * are checking. So they come here instead.
 */

// The browser reaches Synapse by service name: `localhost` inside the
// Playwright container is that container, not the homeserver.
export const SYNAPSE = process.env.TRAPEZ_E2E_SYNAPSE ?? 'http://synapse-e2e:8008'

export interface TestUser {
  username: string
  password: string
  userId: string
  accessToken: string
}

/**
 * A name no other test will pick.
 *
 * The suite runs fully parallel against one Synapse, so two tests registering
 * `alice` at the same moment would make one of them fail for a reason that has
 * nothing to do with the code. The prefix says which test the user belongs to
 * when you are looking at a database full of them.
 */
export function uniqueName(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 8)
  return `${prefix}_${Date.now().toString(36)}_${random}`.toLowerCase()
}

/** Registers a user and returns it, logged in. */
export async function registerUser(prefix: string): Promise<TestUser> {
  const username = uniqueName(prefix)
  const password = `pw-${username}`

  const response = await fetch(`${SYNAPSE}/_matrix/client/v3/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username,
      password,
      // Registration is open on the test homeserver, so the dummy stage is the
      // whole of the interactive-auth flow.
      auth: { type: 'm.login.dummy' },
      inhibit_login: false,
    }),
  })

  if (!response.ok) {
    throw new Error(
      `Could not register ${username}: ${response.status} ${await response.text()}`,
    )
  }

  const body = (await response.json()) as { user_id: string; access_token: string }
  return {
    username,
    password,
    userId: body.user_id,
    accessToken: body.access_token,
  }
}
