import type { ListeningTrack, SonificationSettings } from './types'

const scales = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
}
const waveByContext: Record<ListeningTrack['context'], OscillatorType> = {
  playlist: 'sine', album: 'triangle', artist: 'sawtooth', collection: 'square', unknown: 'sine',
}
const genreWaves: OscillatorType[] = ['triangle', 'sawtooth', 'square', 'sine']

function normalize(value: number | undefined, values: number[]) {
  if (value === undefined) return 0.5
  const min = Math.min(...values)
  return (value - min) / Math.max(1, Math.max(...values) - min)
}

export function getVoice(track: ListeningTrack, durations: number[], timbre: SonificationSettings['timbre']) {
  if (timbre === 'duration') {
    return { wave: 'triangle' as const, cutoff: 600 + 4400 * normalize(track.durationMs, durations) }
  }
  let wave: OscillatorType = 'sine'
  if (timbre === 'context') wave = waveByContext[track.context]
  if (timbre === 'triangle') wave = 'triangle'
  if (timbre === 'genre' && track.artistGenre) {
    const bucket = [...track.artistGenre].reduce((index, char) => (index * 31 + char.codePointAt(0)!) % genreWaves.length, 0)
    wave = genreWaves[bucket]
  }
  return { wave, cutoff: wave === 'sawtooth' || wave === 'square' ? 1200 : 3200 }
}

export type SonificationRun = { stop: () => void; duration: number }

export function playSonification(
  tracksInPlaybackOrder: ListeningTrack[],
  settings: SonificationSettings,
  onNote: (index: number) => void,
  onEnd: () => void,
): SonificationRun {
  const tracks = tracksInPlaybackOrder
  const context = new AudioContext()
  const master = context.createGain()
  const compressor = context.createDynamicsCompressor()
  master.gain.value = 0.24
  master.connect(compressor).connect(context.destination)
  const secondsPerBeat = 60 / settings.tempo
  const starts = getStarts(tracks, settings, secondsPerBeat)
  const durations = tracks.map((track) => track.durationMs)
  const totalDuration = (starts.at(-1) ?? 0) + 1.4
  const timers: number[] = []
  const firstStart = context.currentTime + 0.08

  tracks.forEach((track, index) => {
    const start = firstStart + starts[index]
    const noteLength = Math.min(0.72, 0.18 + (track.durationMs / 600_000)) * secondsPerBeat * 1.7
    const midi = getMidi(index, tracks, settings)
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const filter = context.createBiquadFilter()
    const { wave, cutoff } = getVoice(track, durations, settings.timbre)
    oscillator.type = wave
    oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12)
    filter.type = 'lowpass'
    filter.frequency.value = cutoff
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.22, start + 0.025)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + noteLength)
    oscillator.connect(filter).connect(gain).connect(master)
    oscillator.start(start)
    oscillator.stop(start + noteLength + 0.03)
    timers.push(window.setTimeout(() => onNote(index), Math.max(0, (start - context.currentTime) * 1000)))
  })
  timers.push(window.setTimeout(() => { onEnd(); void context.close() }, totalDuration * 1000))
  return {
    duration: totalDuration,
    stop: () => { timers.forEach(clearTimeout); void context.close(); onEnd() },
  }
}

export function getStarts(tracks: ListeningTrack[], settings: SonificationSettings, beat: number) {
  if (settings.rhythm === 'even') return tracks.map((_, index) => index * beat * 0.42)
  if (settings.rhythm === 'duration') {
    const durations = tracks.map((track) => track.durationMs)
    let elapsed = 0
    return durations.map((_, index) => {
      if (index > 0) elapsed += beat * (0.28 + 0.8 * normalize(durations[index - 1], durations))
      return elapsed
    })
  }
  const dates = tracks.map((track) => Date.parse(track.playedAt ?? ''))
  if (dates.some((date) => !Number.isFinite(date))) return tracks.map((_, index) => index * beat * 0.42)
  const gaps = dates.map((date, index) => index === 0 ? 0 : Math.max(0, date - dates[index - 1]))
  const maxGap = Math.max(...gaps, 1)
  let elapsed = 0
  return gaps.map((gap, index) => {
    if (index > 0) elapsed += beat * (0.22 + 1.5 * Math.sqrt(gap / maxGap))
    return elapsed
  })
}

export function getMidi(index: number, tracks: ListeningTrack[], settings: SonificationSettings) {
  const track = tracks[index]
  let normalized = 0
  if (settings.pitch === 'time') {
    const date = new Date(track.playedAt ?? '')
    if (Number.isFinite(date.getTime())) normalized = (date.getHours() * 60 + date.getMinutes()) / 1440
  } else if (settings.pitch === 'duration') {
    normalized = normalize(track.durationMs, tracks.map((item) => item.durationMs))
  } else if (settings.pitch === 'releaseYear') {
    const years = tracks.flatMap(({ releaseYear }) => releaseYear === undefined ? [] : [releaseYear])
    normalized = normalize(track.releaseYear, years)
  } else if (settings.pitch === 'genre') {
    const genres = [...new Set(tracks.flatMap(({ artistGenre }) => artistGenre ? [artistGenre] : []))].sort()
    normalized = track.artistGenre ? genres.indexOf(track.artistGenre) / Math.max(1, genres.length - 1) : 0.5
  } else if (settings.pitch === 'artist') {
    const names = [...new Set(tracks.map((item) => item.artists[0]))].sort()
    normalized = names.indexOf(track.artists[0]) / Math.max(1, names.length - 1)
  } else {
    normalized = 1 - index / Math.max(1, tracks.length - 1)
  }
  const degree = Math.min(20, Math.round(normalized * 20))
  const scale = scales[settings.keyMode]
  return settings.octave * 12 + 12 + settings.key + scale[degree % scale.length] + 12 * Math.floor(degree / scale.length)
}
