export interface GradeBandRule {
  minScore: number;
  maxScore: number;
  gradeLetter: string;
  gradePoint?: number | null;
  description: string;
}

export interface GradeEvaluationResult {
  totalScore: number;
  gradeLetter: string;
  gradePoint: number | null;
  description: string;
  passed: boolean;
}

/**
 * Computes weighted total score (rounded to 2 decimal places) from CA and Exam
 * percentages (each 0-100) using configurable school weights that sum to 100.
 */
export function computeWeightedScore(
  caScore: number,
  examScore: number,
  caWeight: number,
  examWeight: number,
): number {
  if (!Number.isFinite(caScore) || caScore < 0 || caScore > 100) {
    throw new RangeError('caScore must be between 0 and 100');
  }
  if (!Number.isFinite(examScore) || examScore < 0 || examScore > 100) {
    throw new RangeError('examScore must be between 0 and 100');
  }
  if (Math.abs(caWeight + examWeight - 100) > 0.001) {
    throw new RangeError('caWeight and examWeight must sum to 100');
  }
  const raw = (caScore * caWeight + examScore * examWeight) / 100;
  return Math.round(raw * 100) / 100;
}

/**
 * Evaluates a total score (0-100) against a school's configured grade bands.
 * Never hardcodes a single national grading scale.
 */
export function evaluateGrade(
  totalScore: number,
  bands: readonly GradeBandRule[],
  passMark = 50,
): GradeEvaluationResult {
  const sorted = [...bands].sort((a, b) => b.minScore - a.minScore);
  const match = sorted.find((b) => totalScore >= b.minScore && totalScore <= b.maxScore);
  if (!match) {
    return {
      totalScore,
      gradeLetter: 'N/A',
      gradePoint: null,
      description: 'Unmatched score range',
      passed: totalScore >= passMark,
    };
  }
  return {
    totalScore,
    gradeLetter: match.gradeLetter,
    gradePoint: match.gradePoint ?? null,
    description: match.description,
    passed: totalScore >= passMark,
  };
}
