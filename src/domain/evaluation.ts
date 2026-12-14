export type EvaluationRating =
  | 'excellent'
  | 'good'
  | 'average'
  | 'redo'
  | 'rejected';

export interface StarBonusEvaluationResult {
  rating: EvaluationRating;
  awardedMnt: number;
  stars: number;
  points: number;
}

export interface PointRateEvaluationResult {
  rating: EvaluationRating;
  awardedPoints: number;
  pointValueMntSnapshot: number;
  awardedMnt: number;
  bonusMnt: number;
  totalMnt: number;
  stars: number;
}

export const RATING_STARS_AND_POINTS: Record<
  EvaluationRating,
  { stars: number; points: number }
> = {
  excellent: { stars: 3, points: 3 },
  good: { stars: 2, points: 2 },
  average: { stars: 1, points: 1 },
  redo: { stars: 0, points: 0 },
  rejected: { stars: 0, points: 0 },
};

export const MAX_SUBMISSION_BONUS_MNT = 2000;

function assertNonNegativeInteger(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer`);
  }
}

/**
 * Үнэлгээний оноо ба хөлс (p суурь дүнгээр):
 * - Маш сайн (⭐⭐⭐): ceil(p * 3 / 2), 3 од
 * - Сайн (⭐⭐): p, 2 од
 * - Дунд (⭐): ceil(p / 2), 1 од
 * - Дахин хийх / Татгалзсан: 0₮, 0 од
 */
export function calculateRatingReward(
  basePriceMnt: number,
  rating: EvaluationRating,
): StarBonusEvaluationResult {
  assertNonNegativeInteger(basePriceMnt, 'basePriceMnt');
  const { stars, points } = RATING_STARS_AND_POINTS[rating];

  let awardedMnt = 0;
  if (rating === 'excellent') {
    awardedMnt = Math.ceil((basePriceMnt * 3) / 2);
  } else if (rating === 'good') {
    awardedMnt = basePriceMnt;
  } else if (rating === 'average') {
    awardedMnt = Math.ceil(basePriceMnt / 2);
  }

  return {
    rating,
    awardedMnt,
    stars,
    points,
  };
}

/**
 * Гэр бүлийн 1 онооны ханшаар бодох үнэлгээний тооцоо:
 * awarded_mnt = awarded_points * point_value_mnt_snapshot
 * bonus_mnt: 0..2,000₮
 */
export function calculatePointEvaluation(
  rating: EvaluationRating,
  pointValueMntSnapshot: number,
  bonusMnt = 0,
): PointRateEvaluationResult {
  if (!Number.isInteger(pointValueMntSnapshot) || pointValueMntSnapshot < 1) {
    throw new Error('pointValueMntSnapshot must be an integer >= 1');
  }
  if (
    !Number.isInteger(bonusMnt) ||
    bonusMnt < 0 ||
    bonusMnt > MAX_SUBMISSION_BONUS_MNT
  ) {
    throw new Error(
      `bonusMnt must be an integer between 0 and ${MAX_SUBMISSION_BONUS_MNT}`,
    );
  }

  const { stars, points } = RATING_STARS_AND_POINTS[rating];
  const isApproved = points > 0;
  const effectiveBonus = isApproved ? bonusMnt : 0;
  const awardedMnt = points * pointValueMntSnapshot;

  return {
    rating,
    awardedPoints: points,
    pointValueMntSnapshot,
    awardedMnt,
    bonusMnt: effectiveBonus,
    totalMnt: awardedMnt + effectiveBonus,
    stars,
  };
}

/**
 * Даалгаврын оноо (1–100, анхдагч 2) болон гэр бүлийн 1 онооны ханш дээр үндэслэн
 * үнэлгээний оноо, төгрөг, од, урамшууллыг тооцоолно.
 */
export function calculateTaskSubmissionEvaluation(
  rating: EvaluationRating,
  pointValueMntSnapshot: number,
  taskPoints = 2,
  bonusMnt = 0,
): PointRateEvaluationResult {
  if (!Number.isInteger(pointValueMntSnapshot) || pointValueMntSnapshot < 1) {
    throw new Error('pointValueMntSnapshot must be an integer >= 1');
  }
  if (!Number.isInteger(taskPoints) || taskPoints < 1 || taskPoints > 100) {
    throw new Error('taskPoints must be an integer between 1 and 100');
  }
  if (
    !Number.isInteger(bonusMnt) ||
    bonusMnt < 0 ||
    bonusMnt > MAX_SUBMISSION_BONUS_MNT
  ) {
    throw new Error(
      `bonusMnt must be an integer between 0 and ${MAX_SUBMISSION_BONUS_MNT}`,
    );
  }

  if (taskPoints === 2) {
    return calculatePointEvaluation(rating, pointValueMntSnapshot, bonusMnt);
  }

  const baseMnt = taskPoints * pointValueMntSnapshot;
  const reward = calculateRatingReward(baseMnt, rating);
  const isApproved = reward.stars > 0;
  const effectiveBonus = isApproved ? bonusMnt : 0;

  let awardedPoints = 0;
  if (rating === 'excellent') {
    awardedPoints = Math.ceil((taskPoints * 3) / 2);
  } else if (rating === 'good') {
    awardedPoints = taskPoints;
  } else if (rating === 'average') {
    awardedPoints = Math.ceil(taskPoints / 2);
  }

  return {
    rating,
    awardedPoints,
    pointValueMntSnapshot,
    awardedMnt: reward.awardedMnt,
    bonusMnt: effectiveBonus,
    totalMnt: reward.awardedMnt + effectiveBonus,
    stars: reward.stars,
  };
}
