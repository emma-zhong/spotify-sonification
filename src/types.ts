export type ListeningTrack = {
  id: string
  name: string
  artists: string[]
  album: string
  image?: string
  durationMs: number
  playedAt: string
  context: 'playlist' | 'album' | 'artist' | 'collection' | 'unknown'
}

export type PitchMapping = 'time' | 'duration' | 'artist'
export type RhythmMapping = 'gaps' | 'even'
export type TimbreMapping = 'context' | 'single'

export type SonificationSettings = {
  pitch: PitchMapping
  rhythm: RhythmMapping
  timbre: TimbreMapping
  tempo: number
  octave: number
}
