/** Colours for the tennis score screens (court scoreboard, scorer, score desk). */
export const COURT = {
  /** Optic yellow, the tennis-ball colour: point scores and games won. */
  ball: '#e4ff3a',
  /** Page chrome around the court: deep navy. */
  chrome: '#061a36',
  chromeBorder: 'rgba(148,163,184,0.18)',
  green: {
    base: 'linear-gradient(180deg, #1b5e35 0%, #124226 100%)',
    serving: 'linear-gradient(180deg, #24804a 0%, #145230 100%)'
  },
  blue: {
    base: 'linear-gradient(180deg, #1c3d78 0%, #11264d 100%)',
    serving: 'linear-gradient(180deg, #2754a3 0%, #163168 100%)'
  },
  /** Scorer "+" buttons, matching each half. */
  plus1: '#1f8a4c',
  plus2: '#2a5bb8'
} as const;
