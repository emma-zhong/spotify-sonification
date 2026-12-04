export type ListeningTrack = {
  id: string
  name: string
  artists: string[]
  album: string
  image?: string
  durationMs: number
  playedAt?: string
  context: 'playlist' | 'album' | 'artist' | 'collection' | 'unknown'
}

export type TopTrackRange = 'short_term' | 'medium_term' | 'long_term'
export type TrackRange = 'recent' | TopTrackRange

export type PitchMapping = 'time' | 'duration' | 'artist' | 'rank'
export type RhythmMapping = 'gaps' | 'even'
export type TimbreMapping = 'context' | 'single' | 'triangle'

export type SonificationSettings = {
  pitch: PitchMapping
  rhythm: RhythmMapping
  timbre: TimbreMapping
  tempo: number
  octave: number
  key: number
}
