// @ts-check
/** Estimated one-rep max, Epley: w × (1 + r/30), defined for 1 ≤ r ≤ 12 only.
 * r = 1 returns w itself (a performed single is the 1RM; Epley would overstate it by 3.3 %).
 * @param {number} weightKg @param {number} reps @returns {number|null} */
export function epley(weightKg, reps) {
  if (!Number.isFinite(weightKg) || !Number.isInteger(reps) || reps < 1 || reps > 12 || weightKg <= 0) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

export const ONE_RM_FORMULA = 'Epley: 1RM = weight × (1 + reps ÷ 30), for 1 to 12 reps. A single (1 rep) is its own 1RM. Above 12 reps: n/a.';
