/**
 * Complaint Priority Calculation Engine
 * 
 * Formula:
 * B = 20 * (0.40 * S + 0.30 * I + 0.30 * U)
 * 
 * Where:
 * - S: Severity (1 to 5)  - 40% weight
 * - I: Impact (1 to 5)    - 30% weight
 * - U: Urgency (1 to 5)   - 30% weight
 * 
 * Base score B ranges from 20 to 100:
 * Min: 20 * (0.40(1) + 0.30(1) + 0.30(1)) = 20 * 1.0 = 20
 * Max: 20 * (0.40(5) + 0.30(5) + 0.30(5)) = 20 * 5.0 = 100
 * 
 * Aging Adjustment (OS Priority Aging Concept):
 * P(t) = B + 2.5 * t
 * Where t is complaint age in hours.
 */

/**
 * Calculates base priority score B.
 * @param {number} severity - 1 to 5
 * @param {number} impact - 1 to 5
 * @param {number} urgency - 1 to 5
 * @returns {number} Base score B rounded to 2 decimal places [20.00, 100.00]
 */
export function calculateBasePriority(severity = 3, impact = 3, urgency = 3) {
  // Clamp values between 1 and 5
  const S = Math.min(5, Math.max(1, Number(severity) || 3));
  const I = Math.min(5, Math.max(1, Number(impact) || 3));
  const U = Math.min(5, Math.max(1, Number(urgency) || 3));

  const weightedSum = (0.40 * S) + (0.30 * I) + (0.30 * U);
  const baseScore = 20 * weightedSum;

  return Number(baseScore.toFixed(2));
}

/**
 * Calculates aged priority score P(t) = B + 2.5 * t.
 * @param {number} baseScore - Base priority B (20 to 100)
 * @param {Date|number|string} createdAtOrHours - Creation timestamp or age in hours
 * @param {number} [agingFactor=2.5] - Priority boost per elapsed hour
 * @param {number} [maxCap=150] - Maximum aged score cap
 * @returns {{ agedScore: number, baseScore: number, ageInHours: number }}
 */
export function calculateAgedPriority(baseScore, createdAtOrHours, agingFactor = 2.5, maxCap = 150) {
  let ageInHours = 0;

  if (typeof createdAtOrHours === "number") {
    ageInHours = Math.max(0, createdAtOrHours);
  } else {
    const createdTime = new Date(createdAtOrHours).getTime();
    const now = Date.now();
    ageInHours = Math.max(0, (now - createdTime) / (1000 * 60 * 60));
  }

  const rawAged = baseScore + (agingFactor * ageInHours);
  const agedScore = Number(Math.min(maxCap, rawAged).toFixed(2));

  return {
    baseScore: Number(Number(baseScore).toFixed(2)),
    agedScore,
    ageInHours: Number(ageInHours.toFixed(2))
  };
}

/**
 * Returns a priority level category (LOW, MEDIUM, HIGH, CRITICAL) for a given score.
 * @param {number} score
 * @returns {'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'}
 */
export function getPriorityTier(score) {
  if (score >= 85) return "CRITICAL";
  if (score >= 65) return "HIGH";
  if (score >= 45) return "MEDIUM";
  return "LOW";
}
