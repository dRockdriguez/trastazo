import type { Score } from './score-reader';

export interface TrackSelection {
  readonly enabledTracks: readonly boolean[];
  /** Índice de la pista elegida para tocar, o null si no hay ninguna. */
  readonly playedTrack: number | null;
}

export function createSelection(score: Score): TrackSelection {
  return { enabledTracks: score.tracks.map(() => true), playedTrack: null };
}

export function setTrackEnabled(selection: TrackSelection, trackIndex: number, enabled: boolean): TrackSelection {
  return {
    ...selection,
    enabledTracks: selection.enabledTracks.map((current, index) => (index === trackIndex ? enabled : current)),
  };
}

/** Si la pista no se puede tocar, la selección no cambia. */
export function selectTrack(selection: TrackSelection, score: Score, trackIndex: number): TrackSelection {
  const track = score.tracks[trackIndex];
  if (!track || track.kind === 'other') return selection;
  return { ...selection, playedTrack: trackIndex };
}
