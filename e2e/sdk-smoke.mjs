// Integration smoke test: every matrix-js-sdk call this client depends on,
// exercised against the development Synapse.
//
// Unit tests cannot catch an SDK that changed its behaviour rather than its
// types — this can. It was written for the jump from matrix-js-sdk 34 to 45,
// where the type checker found one issue and this found none, which is exactly
// the reassurance a type checker cannot give on its own.
//
// Run it with `just smoke` while the stack is up. It registers throwaway users
// named probe_a_<timestamp>; wipe them with `just wipe-db`.
//
// Playwright will cover the same ground through the UI in M0. This stays
// because it answers a different question: is the SDK still compatible, with
// the browser taken out of the picture.
import { createClient, EventType, Preset, Visibility, ClientEvent, SyncState } from 'matrix-js-sdk'

const HS = 'http://matrix-backend:8008'
const stamp = Date.now()
const ok = (m) => console.log('  ok   ', m)
const fail = (m, e) => { console.error('  FAIL ', m, '—', e?.message ?? e); process.exitCode = 1 }

async function makeUser(name) {
  const tmp = createClient({ baseUrl: HS })
  let res
  try {
    res = await tmp.register(name, 'probe-pw-12345', null, { type: 'm.login.dummy' })
  } catch (err) {
    const session = err?.data?.session
    if (!session) throw err
    res = await tmp.register(name, 'probe-pw-12345', session, { type: 'm.login.dummy', session })
  }
  return res
}

async function synced(client) {
  await client.startClient({ initialSyncLimit: 30 })
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('sync timed out')), 30000)
    client.on(ClientEvent.Sync, (state) => {
      if (state === SyncState.Prepared || state === SyncState.Syncing) { clearTimeout(t); resolve() }
    })
  })
}

try {
  console.log('register + login')
  const a = await makeUser(`probe_a_${stamp}`)
  const b = await makeUser(`probe_b_${stamp}`)
  ok(`two users: ${a.user_id}, ${b.user_id}`)

  const ca = createClient({ baseUrl: HS, userId: a.user_id, accessToken: a.access_token, deviceId: a.device_id })
  const cb = createClient({ baseUrl: HS, userId: b.user_id, accessToken: b.access_token, deviceId: b.device_id })
  await synced(ca); await synced(cb)
  ok('both clients synced')

  console.log('createRoom + invite + join')
  const { room_id } = await ca.createRoom({
    name: 'probe room', topic: 'checking the sdk',
    preset: Preset.PublicChat, visibility: Visibility.Public,
  })
  await ca.invite(room_id, b.user_id)
  await cb.joinRoom(room_id)
  ok(`room ${room_id}`)

  console.log('sendMessage')
  const sent = await ca.sendMessage(room_id, { msgtype: 'm.text', body: 'hello from the probe' })
  ok(`event ${sent.event_id}`)

  await new Promise((r) => setTimeout(r, 2500))
  const room = cb.getRoom(room_id)
  const events = room.getLiveTimeline().getEvents()
  const seen = events.find((e) => e.getId() === sent.event_id)
  seen ? ok('B received it through the live timeline') : fail('B did not receive the message')

  console.log('room introspection used by mapRoom()')
  ok(`name=${room.name} members=${room.getJoinedMemberCount()} space=${room.isSpaceRoom()} membership=${room.getMyMembership()}`)
  const jr = room.currentState.getStateEvents('m.room.join_rules', '')?.getContent()?.join_rule
  ok(`join_rule=${jr}`)

  console.log('m.direct account data')
  await ca.setAccountData(EventType.Direct, { [b.user_id]: [room_id] })
  await new Promise((r) => setTimeout(r, 1200))
  const direct = ca.getAccountData(EventType.Direct)?.getContent() ?? {}
  direct[b.user_id]?.includes(room_id) ? ok('m.direct round-trips') : fail('m.direct did not round-trip', JSON.stringify(direct))

  console.log('edit (m.replace)')
  await ca.sendMessage(room_id, {
    msgtype: 'm.text', body: '* edited',
    'm.new_content': { msgtype: 'm.text', body: 'edited' },
    'm.relates_to': { rel_type: 'm.replace', event_id: sent.event_id },
  })
  ok('edit accepted')

  console.log('thread reply')
  await cb.sendMessage(room_id, {
    msgtype: 'm.text', body: 'in a thread',
    'm.relates_to': { rel_type: 'm.thread', event_id: sent.event_id },
  })
  ok('thread reply accepted')

  console.log('room tags')
  await ca.setRoomTag(room_id, 'chat.trapez.archived', {})
  await new Promise((r) => setTimeout(r, 1000))
  ok(`tags=${JSON.stringify(Object.keys(ca.getRoom(room_id).tags ?? {}))}`)
  await ca.deleteRoomTag(room_id, 'chat.trapez.archived')

  console.log('profile')
  await ca.setDisplayName('Probe A')
  const prof = await ca.getProfileInfo(a.user_id)
  prof.displayname === 'Probe A' ? ok('profile round-trips') : fail('profile', JSON.stringify(prof))

  console.log('presence')
  await ca.setPresence({ presence: 'online' })
  ok('setPresence accepted')

  console.log('public room directory')
  const dir = await ca.publicRooms({ limit: 10 })
  ok(`publicRooms returned ${dir.chunk.length}`)

  console.log('leave')
  await cb.leave(room_id)
  ok('leave accepted')

  ca.stopClient(); cb.stopClient()
} catch (e) {
  fail('probe aborted', e)
}
process.exit(process.exitCode ?? 0)
