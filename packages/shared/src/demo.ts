/**
 * Demo identities. There is no user directory in this project: auth is a
 * documented demo header (`x-user-id`), and the web UI lets you switch between
 * these seeded identities. Real deployments would resolve the user from a
 * session or token instead.
 */
export interface DemoUser {
  id: string
  name: string
}

export const DEMO_WORKSPACE_ID = '00000000-0000-4000-8000-000000000001'

export const DEMO_USERS = Object.freeze([
  { id: '11111111-1111-4111-8111-111111111111', name: 'Alice' },
  { id: '22222222-2222-4222-8222-222222222222', name: 'Bob' },
  { id: '33333333-3333-4333-8333-333333333333', name: 'Carol' },
] as const satisfies readonly DemoUser[])

export const DEMO_USER_IDS = Object.freeze({
  alice: DEMO_USERS[0].id,
  bob: DEMO_USERS[1].id,
  carol: DEMO_USERS[2].id,
})
