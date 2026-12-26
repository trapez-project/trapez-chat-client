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

/**
 * The room the server has listed as the conversation with somebody.
 *
 * Asked of the server rather than read off the screen, because the point of
 * the tests that use it is to compare what the interface says with what the
 * homeserver actually holds.
 */
export async function directRoomWith(user: TestUser, otherUserId: string): Promise<string> {
  const response = await fetch(
    `${SYNAPSE}/_matrix/client/v3/user/${encodeURIComponent(user.userId)}/account_data/m.direct`,
    { headers: { Authorization: `Bearer ${user.accessToken}` } },
  )
  if (!response.ok) {
    throw new Error(`No m.direct for ${user.userId}: ${response.status}`)
  }
  const direct = (await response.json()) as Record<string, string[]>
  const rooms = direct[otherUserId]
  if (!rooms?.length) throw new Error(`No conversation with ${otherUserId} in m.direct`)
  return rooms[rooms.length - 1]
}

/** What a room looks like to the homeserver: the events as it stores them. */
export async function rawEvents(
  user: TestUser,
  roomId: string,
): Promise<Array<{ type: string; content: Record<string, unknown> }>> {
  const response = await fetch(
    `${SYNAPSE}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=50`,
    { headers: { Authorization: `Bearer ${user.accessToken}` } },
  )
  if (!response.ok) {
    throw new Error(`Could not read ${roomId}: ${response.status} ${await response.text()}`)
  }
  const body = (await response.json()) as {
    chunk: Array<{ type: string; content: Record<string, unknown> }>
  }
  return body.chunk
}

/**
 * The devices the homeserver still has for this account.
 *
 * Asked with the account's own registration token, which is a device of its
 * own and therefore survives whatever the browser does. What it is for:
 * checking that signing out in the browser revoked the session on the server,
 * and not merely in the browser.
 */
export async function devicesOf(user: TestUser): Promise<string[]> {
  const response = await fetch(`${SYNAPSE}/_matrix/client/v3/devices`, {
    headers: { Authorization: `Bearer ${user.accessToken}` },
  })
  if (!response.ok) {
    throw new Error(`Could not list devices: ${response.status} ${await response.text()}`)
  }
  const body = (await response.json()) as { devices: Array<{ device_id: string }> }
  return body.devices.map((device) => device.device_id)
}
