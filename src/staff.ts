export const pitchNames = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']

export function staffPitch(midi: number) {
  const name = pitchNames[midi % 12]
  const octave = Math.floor(midi / 12) - 1
  // E4 is the bottom line. Each diatonic step moves half a line spacing.
  const step = (octave - 4) * 7 + 'CDEFGAB'.indexOf(name[0]) - 2
  return { label: name + octave, accidental: name.slice(1), step }
}

export function ledgerSteps(step: number) {
  const lines: number[] = []
  for (let line = -2; line >= step; line -= 2) lines.push(line)
  for (let line = 10; line <= step; line += 2) lines.push(line)
  return lines
}
