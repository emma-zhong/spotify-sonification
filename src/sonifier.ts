import type { ListeningTrack, SonificationSettings } from './types'

const scales = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
}
const artistDegreeOffsets = [-3, -2, -1, 1, 2, 3, 4]

function normalize(value: number | undefined, values: number[]) {
  if (value === undefined) return 0.5
  const min = Math.min(...values)
  return (value - min) / Math.max(1, Math.max(...values) - min)
}

export type SonificationRun = {
  stop: () => void
  setVolume: (volume: number) => void
  duration: number
}

const DEFAULT_MASTER_GAIN = 0.24

function volumeGain(volume: number) {
  return DEFAULT_MASTER_GAIN * (volume / 100) ** 2
}

function setMasterVolume(context: AudioContext, master: GainNode, volume: number) {
  master.gain.setTargetAtTime(volumeGain(volume), context.currentTime, 0.015)
}

function createOutput(context: AudioContext, volume: number) {
  const master = context.createGain()
  const compressor = context.createDynamicsCompressor()
  compressor.threshold.value = -10
  compressor.knee.value = 20
  compressor.ratio.value = 6
  compressor.attack.value = 0.003
  compressor.release.value = 0.2
  master.gain.value = volumeGain(volume)
  master.connect(compressor).connect(context.destination)
  return master
}

type SafariAudioWindow = Window & typeof globalThis & {
  webkitAudioContext?: typeof AudioContext
}

async function createRunningAudioContext() {
  const AudioContextClass = window.AudioContext || (window as SafariAudioWindow).webkitAudioContext
  if (!AudioContextClass) throw new Error('Web Audio is not supported in this browser.')

  const context = new AudioContextClass()
  try {
    if (context.state !== 'running') await context.resume()
  } catch (error) {
    await context.close()
    throw error
  }
  if (context.state !== 'running') {
    await context.close()
    throw new Error('Audio playback was blocked by the browser.')
  }
  return context
}

export async function playSonification(
  tracksInPlaybackOrder: ListeningTrack[],
  settings: SonificationSettings,
  volume: number,
  onNote: (index: number) => void,
  onEnd: () => void,
): Promise<SonificationRun> {
  const tracks = tracksInPlaybackOrder
  const context = await createRunningAudioContext()
  const master = createOutput(context, volume)
  const secondsPerBeat = 60 / settings.tempo
  const starts = getStarts(tracks, settings, secondsPerBeat)
  const finalSlot = getPhraseSlot(starts, tracks.length - 1, secondsPerBeat)
  const totalDuration = (starts.at(-1) ?? 0) + finalSlot + 0.35
  const timers: number[] = []
  const firstStart = context.currentTime + 0.08

  tracks.forEach((_, index) => {
    const start = firstStart + starts[index]
    const phrase = getPhrase(index, tracks, settings)
    const phraseSlot = getPhraseSlot(starts, index, secondsPerBeat)
    const grainSlot = phraseSlot / phrase.length
    const noteLength = grainSlot * 0.88
    phrase.forEach((midi, noteIndex) => {
      scheduleTone(context, master, midi, start + noteIndex * grainSlot, noteLength, 'sine', 6000, noteIndex === 0 ? 0.18 : 0.13)
    })
    scheduleTone(context, master, phrase[0] - 12, start, phraseSlot * 0.88, 'sine', 900, 0.055)
    timers.push(window.setTimeout(() => onNote(index), Math.max(0, (start - context.currentTime) * 1000)))
  })
  timers.push(window.setTimeout(() => { onEnd(); void context.close() }, totalDuration * 1000))
  return {
    duration: totalDuration,
    setVolume: (nextVolume) => setMasterVolume(context, master, nextVolume),
    stop: () => { timers.forEach(clearTimeout); void context.close(); onEnd() },
  }
}

export async function playTrackPhrase(
  trackIndex: number,
  tracks: ListeningTrack[],
  settings: SonificationSettings,
  volume: number,
  onEnd: () => void,
): Promise<SonificationRun> {
  const context = await createRunningAudioContext()
  const master = createOutput(context, volume)
  const beat = 60 / settings.tempo
  const phrase = getPhrase(trackIndex, tracks, settings)
  const starts = getStarts(tracks, settings, beat)
  const phraseSlot = getPhraseSlot(starts, trackIndex, beat)
  const grainSlot = phraseSlot / phrase.length
  phrase.forEach((midi, noteIndex) => {
    scheduleTone(context, master, midi, context.currentTime + 0.06 + noteIndex * grainSlot, grainSlot * 0.88, 'sine', 6000, noteIndex === 0 ? 0.18 : 0.13)
  })
  scheduleTone(context, master, phrase[0] - 12, context.currentTime + 0.06, phraseSlot * 0.88, 'sine', 900, 0.055)
  const totalDuration = phraseSlot + 0.2
  const timer = window.setTimeout(() => { onEnd(); void context.close() }, totalDuration * 1000)
  return {
    duration: totalDuration,
    setVolume: (nextVolume) => setMasterVolume(context, master, nextVolume),
    stop: () => { window.clearTimeout(timer); void context.close(); onEnd() },
  }
}

function scheduleTone(
  context: AudioContext,
  destination: AudioNode,
  midi: number,
  start: number,
  noteLength: number,
  wave: OscillatorType,
  cutoff: number,
  volume: number,
) {
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  const filter = context.createBiquadFilter()
  oscillator.type = wave
  oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12)
  filter.type = 'lowpass'
  filter.frequency.value = cutoff
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.025)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + noteLength)
  oscillator.connect(filter).connect(gain).connect(destination)
  oscillator.start(start)
  oscillator.stop(start + noteLength + 0.03)
}

function getPhrase(index: number, tracks: ListeningTrack[], settings: SonificationSettings) {
  const root = getMidi(index, tracks, settings)
  const track = tracks[index]
  const offsets = [
    0,
    durationDegreeOffset(track.durationMs),
    releaseYearDegreeOffset(track.releaseYear, tracks),
    artistDegreeOffset(track.artists[0]),
  ]
  return offsets.slice(0, settings.noteCount).map((offset) => addScaleDegrees(root, offset, settings))
}

function durationDegreeOffset(durationMs: number) {
  if (durationMs < 150_000) return -2
  if (durationMs < 210_000) return -1
  if (durationMs < 270_000) return 1
  return 2
}

function releaseYearDegreeOffset(releaseYear: number | undefined, tracks: ListeningTrack[]) {
  if (releaseYear === undefined) return 0
  const years = tracks.flatMap((track) => track.releaseYear === undefined ? [] : [track.releaseYear])
  const newestYear = Math.max(...years)
  return Math.max(-3, Math.min(3, releaseYear - newestYear + 3))
}

function artistDegreeOffset(artist?: string) {
  if (!artist) return 0
  const bucket = [...artist].reduce((value, char) => (value * 31 + char.codePointAt(0)!) % artistDegreeOffsets.length, 0)
  return artistDegreeOffsets[bucket]
}

function addScaleDegrees(root: number, offset: number, settings: SonificationSettings) {
  const scale = scales[settings.keyMode]
  const relativePitchClass = ((root - settings.key) % 12 + 12) % 12
  const rootDegree = Math.max(0, scale.indexOf(relativePitchClass))
  const targetDegree = rootDegree + offset
  const octaveShift = Math.floor(targetDegree / scale.length)
  const scaleIndex = ((targetDegree % scale.length) + scale.length) % scale.length
  return root - scale[rootDegree] + scale[scaleIndex] + 12 * octaveShift
}

export function getStarts(tracks: ListeningTrack[], settings: SonificationSettings, beat: number) {
  if (settings.rhythm === 'even') return tracks.map((_, index) => index * beat * 2.2)
  if (settings.rhythm === 'duration') {
    const durations = tracks.map((track) => track.durationMs)
    let elapsed = 0
    return durations.map((_, index) => {
      if (index > 0) elapsed += beat * (1.7 + 2 * normalize(durations[index - 1], durations))
      return elapsed
    })
  }
  const dates = tracks.map((track) => Date.parse(track.playedAt ?? ''))
  if (dates.some((date) => !Number.isFinite(date))) return tracks.map((_, index) => index * beat * 2.2)
  const gaps = dates.map((date, index) => index === 0 ? 0 : Math.abs(date - dates[index - 1]))
  const maxGap = Math.max(...gaps, 1)
  let elapsed = 0
  return gaps.map((gap, index) => {
    if (index > 0) elapsed += beat * (1.6 + 2.6 * Math.sqrt(gap / maxGap))
    return elapsed
  })
}

function getPhraseSlot(starts: number[], index: number, beat: number) {
  if (index < starts.length - 1) return starts[index + 1] - starts[index]
  if (index > 0) return starts[index] - starts[index - 1]
  return beat * 2.2
}

export function getMidi(index: number, tracks: ListeningTrack[], settings: SonificationSettings) {
  const track = tracks[index]
  let normalized = 0
  if (settings.pitch === 'time') {
    const date = new Date(track.playedAt ?? '')
    if (Number.isFinite(date.getTime())) normalized = (date.getHours() * 60 + date.getMinutes()) / 1440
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
    normalized = 1 - ((track.rank ?? index + 1) - 1) / Math.max(1, tracks.length - 1)
  }
  const degree = Math.min(24, Math.round(normalized * 24))
  const scale = scales[settings.keyMode]
  return settings.octave * 12 + 12 + settings.key + scale[degree % scale.length] + 12 * Math.floor(degree / scale.length)
}
