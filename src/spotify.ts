import type { ListeningTrack } from './types'

const TOKEN_KEY = 'listening-rendered-token'
const VERIFIER_KEY = 'listening-rendered-verifier'
const STATE_KEY = 'listening-rendered-state'

type StoredToken = { accessToken: string; refreshToken?: string; expiresAt: number }

const randomString = (length: number) => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'
  const values = crypto.getRandomValues(new Uint8Array(length))
  return Array.from(values, (value) => chars[value % chars.length]).join('')
}

const base64Url = (buffer: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')

const hash = async (value: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))

export const getRedirectUri = () => `${window.location.origin}${window.location.pathname}`

export async function beginSpotifyLogin(clientId: string) {
  const verifier = randomString(64)
  const state = randomString(24)
  localStorage.setItem(VERIFIER_KEY, verifier)
  sessionStorage.setItem(STATE_KEY, state)
  const challenge = base64Url(await hash(verifier))
  const url = new URL('https://accounts.spotify.com/authorize')
  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: getRedirectUri(),
    scope: 'user-read-recently-played',
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
  }).toString()
  window.location.assign(url)
}

export async function finishSpotifyLogin(clientId: string): Promise<boolean> {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('code')
  if (!code) return false
  const returnedState = params.get('state')
  const expectedState = sessionStorage.getItem(STATE_KEY)
  const verifier = localStorage.getItem(VERIFIER_KEY)
  if (!verifier || !expectedState || returnedState !== expectedState) throw new Error('Spotify login state could not be verified.')
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: getRedirectUri(),
      code_verifier: verifier,
    }),
  })
  if (!response.ok) throw new Error('Spotify could not complete the login.')
  const body = await response.json()
  const token: StoredToken = { accessToken: body.access_token, refreshToken: body.refresh_token, expiresAt: Date.now() + body.expires_in * 1000 }
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token))
  localStorage.removeItem(VERIFIER_KEY)
  sessionStorage.removeItem(STATE_KEY)
  window.history.replaceState({}, '', getRedirectUri())
  return true
}

async function refresh(clientId: string, token: StoredToken): Promise<StoredToken> {
  if (!token.refreshToken) throw new Error('Your Spotify session has expired. Please connect again.')
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, grant_type: 'refresh_token', refresh_token: token.refreshToken }),
  })
  if (!response.ok) throw new Error('Your Spotify session could not be refreshed.')
  const body = await response.json()
  const next = { accessToken: body.access_token, refreshToken: body.refresh_token ?? token.refreshToken, expiresAt: Date.now() + body.expires_in * 1000 }
  localStorage.setItem(TOKEN_KEY, JSON.stringify(next))
  return next
}

export function hasSpotifySession() { return Boolean(localStorage.getItem(TOKEN_KEY)) }

export function disconnectSpotify() { localStorage.removeItem(TOKEN_KEY) }

export async function fetchRecentlyPlayed(clientId: string): Promise<ListeningTrack[]> {
  const raw = localStorage.getItem(TOKEN_KEY)
  if (!raw) throw new Error('Connect Spotify first.')
  let token: StoredToken = JSON.parse(raw)
  if (Date.now() > token.expiresAt - 30_000) token = await refresh(clientId, token)
  const response = await fetch('https://api.spotify.com/v1/me/player/recently-played?limit=50', {
    headers: { Authorization: `Bearer ${token.accessToken}` },
  })
  if (!response.ok) throw new Error(response.status === 403 ? 'Spotify did not allow access. Check your app user list and Premium eligibility.' : 'Could not load recent Spotify activity.')
  const body = await response.json()
  return body.items.map((item: any): ListeningTrack => ({
    id: `${item.track.id}-${item.played_at}`,
    name: item.track.name,
    artists: item.track.artists.map((artist: any) => artist.name),
    album: item.track.album.name,
    image: item.track.album.images?.[2]?.url ?? item.track.album.images?.[0]?.url,
    durationMs: item.track.duration_ms,
    playedAt: item.played_at,
    context: parseContext(item.context?.type),
  }))
}

function parseContext(type?: string): ListeningTrack['context'] {
  if (type === 'playlist' || type === 'album' || type === 'artist' || type === 'collection') return type
  return 'unknown'
}
