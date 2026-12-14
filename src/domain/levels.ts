export const MIN_LEVEL = 1;
export const MAX_LEVEL = 50;

export interface LevelProgressResult {
  level: number;
  totalStars: number;
  currentLevelThreshold: number;
  nextLevelThreshold: number | null;
  starsToNextLevel: number;
}

/**
 * Түвшний босго: 5 × L × (L − 1)
 * L=1 -> 0, L=2 -> 10, L=3 -> 30, L=4 -> 60, ...
 */
export function getLevelThreshold(level: number): number {
  if (!Number.isInteger(level) || level < MIN_LEVEL || level > MAX_LEVEL) {
    throw new Error(`level must be an integer between ${MIN_LEVEL} and ${MAX_LEVEL}`);
  }
  return 5 * level * (level - 1);
}

/**
 * Нийт одоор одоогийн түвшинг тооцно.
 * previousLevel өгөгдвөл түвшин буурахгүй (non-decreasing).
 */
export function calculateLevelFromStars(
  totalStars: number,
  previousLevel = MIN_LEVEL,
): number {
  if (!Number.isInteger(totalStars) || totalStars < 0) {
    throw new Error('totalStars must be a non-negative integer');
  }
  if (
    !Number.isInteger(previousLevel) ||
    previousLevel < MIN_LEVEL ||
    previousLevel > MAX_LEVEL
  ) {
    throw new Error(
      `previousLevel must be an integer between ${MIN_LEVEL} and ${MAX_LEVEL}`,
    );
  }

  let computed = MIN_LEVEL;
  for (let l = MIN_LEVEL; l <= MAX_LEVEL; l++) {
    if (totalStars >= getLevelThreshold(l)) {
      computed = l;
    } else {
      break;
    }
  }

  return Math.max(previousLevel, computed);
}

export function getLevelProgress(
  totalStars: number,
  previousLevel = MIN_LEVEL,
): LevelProgressResult {
  const level = calculateLevelFromStars(totalStars, previousLevel);
  const currentLevelThreshold = getLevelThreshold(level);
  const nextLevelThreshold =
    level < MAX_LEVEL ? getLevelThreshold(level + 1) : null;
  const starsToNextLevel =
    nextLevelThreshold === null
      ? 0
      : Math.max(0, nextLevelThreshold - totalStars);

  return {
    level,
    totalStars,
    currentLevelThreshold,
    nextLevelThreshold,
    starsToNextLevel,
  };
}
