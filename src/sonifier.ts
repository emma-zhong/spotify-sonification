import type { ListeningTrack, SonificationSettings } from './types'

const scale = [0, 2, 3, 5, 7, 9, 10]
const waveByContext: Record<ListeningTrack['context'], OscillatorType> = {
  playlist: 'sine', album: 'triangle', artist: 'sawtooth', collection: 'square', unknown: 'sine',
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
    oscillator.type = settings.timbre === 'context' ? waveByContext[track.context] : settings.timbre === 'triangle' ? 'triangle' : 'sine'
    oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12)
    filter.type = 'lowpass'
    filter.frequency.value = oscillator.type === 'sawtooth' || oscillator.type === 'square' ? 1200 : 3200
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

function getStarts(tracks: ListeningTrack[], settings: SonificationSettings, beat: number) {
  if (settings.rhythm === 'even') return tracks.map((_, index) => index * beat * 0.42)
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
    const durations = tracks.map((item) => item.durationMs)
    normalized = (track.durationMs - Math.min(...durations)) / Math.max(1, Math.max(...durations) - Math.min(...durations))
  } else if (settings.pitch === 'artist') {
    const names = [...new Set(tracks.map((item) => item.artists[0]))].sort()
    normalized = names.indexOf(track.artists[0]) / Math.max(1, names.length - 1)
  } else {
    normalized = 1 - index / Math.max(1, tracks.length - 1)
  }
  const degree = Math.min(20, Math.round(normalized * 20))
  return settings.octave * 12 + 12 + settings.key + scale[degree % scale.length] + 12 * Math.floor(degree / scale.length)
}
