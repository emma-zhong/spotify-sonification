import type { ListeningTrack, TrackRange } from './types'

export const spotifyClientId = import.meta.env.VITE_SPOTIFY_CLIENT_ID?.trim() ?? ''
const TOKEN_KEY = `listening-rendered-token:${spotifyClientId}`
const CALLBACK_MESSAGE = 'listening-rendered:spotify-callback'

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

export async function beginSpotifyLogin() {
  if (!spotifyClientId) throw new Error('Spotify sign-in is unavailable. You can still use the demo.')
  if (!globalThis.crypto?.subtle || window.location.origin === 'null') {
    throw new Error('Open the app over HTTPS or at the local dev server URL to sign in.')
  }
  const redirectUri = new URL('/', window.location.origin).href

  // Open synchronously during the click, before hashing the PKCE verifier.
  const popup = window.open('about:blank', '_blank', 'popup,width=480,height=720')
  if (!popup) throw new Error('Allow popups for this site and try Connect Spotify again.')
  try {
    const verifier = randomString(64)
    const state = randomString(24)
    const challenge = base64Url(await hash(verifier))
    const code = await requestAuthorization(popup, state, redirectUri, challenge)
    await exchangeCode(code, redirectUri, verifier)
  } finally {
    popup.close()
  }
}

function requestAuthorization(popup: Window, state: string, redirectUri: string, challenge: string) {
  const url = new URL('https://accounts.spotify.com/authorize')
  url.search = new URLSearchParams({
    client_id: spotifyClientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: 'user-read-recently-played user-top-read',
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
  }).toString()
  return new Promise<string>((resolve, reject) => {
    const cleanup = () => {
      window.removeEventListener('message', receive)
      window.clearInterval(checkClosed)
      window.clearTimeout(timeout)
    }
    function receive(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== popup) return
      const data = event.data
      if (data?.type !== CALLBACK_MESSAGE || data.state !== state) return
      cleanup()
      if (data.error === 'access_denied') reject(new Error('Spotify sign-in was declined.'))
      else if (typeof data.code === 'string' && data.code && !data.error) resolve(data.code)
      else reject(new Error('Spotify could not complete sign-in. Please try again.'))
    }
    const checkClosed = window.setInterval(() => {
      if (!popup.closed) return
      cleanup()
      reject(new Error('The Spotify sign-in window closed. Please try again.'))
    }, 400)
    const timeout = window.setTimeout(() => {
      cleanup()
      reject(new Error('Spotify sign-in timed out. Please try again.'))
    }, 300_000)
    window.addEventListener('message', receive)
    try {
      popup.location.replace(url.href)
    } catch (error) {
      cleanup()
      reject(error)
    }
  })
}

export function relaySpotifyCallback(): string | null {
  const params = new URLSearchParams(window.location.search)
  if (!params.has('state') || (!params.has('code') && !params.has('error'))) return null
  window.history.replaceState(null, '', window.location.pathname)
  if (!window.opener) return 'Return to the original tab and select Connect Spotify again.'
  window.opener.postMessage({
    type: CALLBACK_MESSAGE,
    state: params.get('state'),
    code: params.get('code'),
    error: params.get('error'),
  }, window.location.origin)
  return 'Returning to Listening, Rendered…'
}

async function exchangeCode(code: string, redirectUri: string, verifier: string) {
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: spotifyClientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }),
  })
  if (!response.ok) throw new Error('Spotify could not complete the login.')
  const body = await response.json()
  const token: StoredToken = { accessToken: body.access_token, refreshToken: body.refresh_token, expiresAt: Date.now() + body.expires_in * 1000 }
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token))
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

type SpotifyTrack = {
  id: string
  name: string
  artists: { id?: string; name: string }[]
  album: { name: string; images?: { url: string }[]; release_date?: string }
  duration_ms: number
}

type SpotifyPlay = {
  track: SpotifyTrack | null
  played_at: string
  context?: { type: string } | null
}

async function getAccessToken() {
  const raw = localStorage.getItem(TOKEN_KEY)
  if (!raw) throw new Error('Connect Spotify first.')
  let token: StoredToken = JSON.parse(raw)
  if (Date.now() > token.expiresAt - 30_000) token = await refresh(spotifyClientId, token)
  return token.accessToken
}

export async function fetchSpotifyTracks(range: TrackRange): Promise<ListeningTrack[]> {
  const accessToken = await getAccessToken()
  const path = range === 'recent'
    ? 'player/recently-played?limit=50'
    : `top/tracks?limit=50&time_range=${range}`
  const response = await fetch(`https://api.spotify.com/v1/me/${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) {
    if (response.status === 403) throw new Error('Spotify denied access. Check the app allowlist and reconnect to grant both listening permissions.')
    throw new Error('Could not load this Spotify listening view.')
  }
  if (range !== 'recent') {
    const { items }: { items: SpotifyTrack[] } = await response.json()
    return items.map((track) => toListeningTrack(track))
  }
  const { items }: { items: SpotifyPlay[] } = await response.json()
  return items.flatMap(({ track, played_at, context }, index) => {
    if (!track) return []
    return [{
      ...toListeningTrack(track),
      id: `${track.id}-${played_at}-${index}`,
      playedAt: played_at,
      context: parseContext(context?.type),
    }]
  })
}

function toListeningTrack(track: SpotifyTrack): ListeningTrack {
  const releaseYear = Number(track.album.release_date?.match(/^\d{4}(?=-|$)/)?.[0])
  return {
    id: track.id,
    name: track.name,
    artists: track.artists.map((artist) => artist.name),
    primaryArtistId: track.artists[0]?.id,
    album: track.album.name,
    releaseYear: releaseYear > 0 ? releaseYear : undefined,
    image: track.album.images?.[2]?.url ?? track.album.images?.[0]?.url,
    durationMs: track.duration_ms,
    context: 'unknown',
  }
}

// Store catalog labels for this browser session, including artists with no assigned genre.
const artistGenres = new Map<string, string | undefined>()

export async function loadArtistGenres(tracks: ListeningTrack[]): Promise<ListeningTrack[]> {
  const ids = [...new Set(tracks.flatMap(({ primaryArtistId }) => primaryArtistId ? [primaryArtistId] : []))]
  const pending = ids.filter((id) => !artistGenres.has(id))
  if (pending.length) {
    const accessToken = await getAccessToken()
    let stop = false

    // Development Mode requires individual artist lookups. Keep each batch small.
    for (let start = 0; start < pending.length && !stop; start += 4) {
      await Promise.all(pending.slice(start, start + 4).map(async (id) => {
        try {
          const response = await fetch(`https://api.spotify.com/v1/artists/${encodeURIComponent(id)}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: AbortSignal.timeout(5_000),
          })
          if (response.status === 401 || response.status === 403 || response.status === 429) stop = true
          if (!response.ok) return
          const { genres }: { genres?: string[] } = await response.json()
          artistGenres.set(id, genres?.map((genre) => genre.trim()).find(Boolean))
        } catch {
          stop = true
        }
      }))
    }
  }

  return tracks.map((track) => track.primaryArtistId
    ? { ...track, artistGenre: artistGenres.get(track.primaryArtistId) }
    : track)
}

function parseContext(type?: string): ListeningTrack['context'] {
  if (type === 'playlist' || type === 'album' || type === 'artist' || type === 'collection') return type
  return 'unknown'
}
