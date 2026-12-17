import { bayesianRating, rankCandidates } from './matching-score';

const base = { roadDistanceMeters: 0, ratingAvg: 4.5, ratingCount: 20, offersReceived: 10, offersAccepted: 8, missionsCompleted: 20, missionsFailed: 0, technicalFit: 0.5 };
const w = { eta: 0.55, rating: 0.2, reliability: 0.15, technical: 0.1 };

describe('Classement des candidats', () => {
  it('privilégie le temps d’arrivée à qualité égale', () => {
    const r = rankCandidates([{ ...base, providerId: 'far', etaSeconds: 1500 }, { ...base, providerId: 'near', etaSeconds: 300 }], w);
    expect(r[0].providerId).toBe('near');
  });

  it('un pro légèrement plus loin mais bien plus fiable peut passer devant', () => {
    const r = rankCandidates([
      { ...base, providerId: 'unreliable', etaSeconds: 600, ratingAvg: 2.5, ratingCount: 50, offersAccepted: 1, missionsFailed: 8 },
      { ...base, providerId: 'reliable', etaSeconds: 720, ratingAvg: 4.9, ratingCount: 80 },
    ], w);
    expect(r[0].providerId).toBe('reliable');
  });

  it('note bayésienne : 1 avis 5★ < 200 avis 4,8★', () => {
    expect(bayesianRating(5, 1)).toBeLessThan(bayesianRating(4.8, 200));
  });
});
