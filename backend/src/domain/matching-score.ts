/** Classement des candidats (CLI-004) — ne repose jamais uniquement sur la distance à vol d'oiseau. */
export interface Candidate {
  providerId: string;
  etaSeconds: number;
  roadDistanceMeters: number;
  ratingAvg: number;
  ratingCount: number;
  offersReceived: number;
  offersAccepted: number;
  missionsCompleted: number;
  missionsFailed: number;
  /** 0..1 : adéquation technique (équipements au-delà du minimum requis, capacité) */
  technicalFit: number;
}

export interface Weights {
  eta: number;
  rating: number;
  reliability: number;
  technical: number;
}

/** Note bayésienne : évite qu'un pro avec 1 avis 5★ écrase un pro avec 200 avis 4,8★. */
export function bayesianRating(avg: number, count: number, prior = 4.2, priorWeight = 5): number {
  return (prior * priorWeight + avg * count) / (priorWeight + count);
}

export function reliability(c: Pick<Candidate, 'offersReceived' | 'offersAccepted' | 'missionsCompleted' | 'missionsFailed'>): number {
  const acceptance = (c.offersAccepted + 3) / (c.offersReceived + 4);
  const completion = (c.missionsCompleted + 3) / (c.missionsCompleted + c.missionsFailed + 3);
  return Math.max(0, Math.min(1, 0.4 * acceptance + 0.6 * completion));
}

export function scoreCandidate(c: Candidate, w: Weights, maxEtaSeconds: number): number {
  const etaScore = 1 - Math.min(c.etaSeconds / Math.max(maxEtaSeconds, 1), 1);
  const ratingScore = bayesianRating(c.ratingAvg, c.ratingCount) / 5;
  return w.eta * etaScore + w.rating * ratingScore + w.reliability * reliability(c) + w.technical * c.technicalFit;
}

export function rankCandidates<T extends Candidate>(cands: T[], w: Weights): Array<T & { score: number }> {
  const maxEta = Math.max(...cands.map((c) => c.etaSeconds), 1800);
  return cands
    .map((c) => ({ ...c, score: Number(scoreCandidate(c, w, maxEta).toFixed(4)) }))
    .sort((a, b) => b.score - a.score || a.etaSeconds - b.etaSeconds);
}
