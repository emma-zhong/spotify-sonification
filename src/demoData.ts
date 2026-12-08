import sampleData from './sampleData.json'
import type { ListeningTrack, TopTrackRange } from './types'

const personalSample = sampleData as unknown as Record<TopTrackRange | 'recent', ListeningTrack[]>

export const demoTracks = personalSample.recent

export function demoTopTracks(range: TopTrackRange): ListeningTrack[] {
  return personalSample[range]
}
