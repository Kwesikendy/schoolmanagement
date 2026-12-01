import { describe, expect, it } from 'vitest';
import { computeWeightedScore, evaluateGrade, type GradeBandRule } from '../../packages/shared/src/index';

const CUSTOM_BANDS: GradeBandRule[] = [
  { minScore: 80, maxScore: 100, gradeLetter: 'A1', gradePoint: 4.0, description: 'Excellent' },
  { minScore: 70, maxScore: 79.99, gradeLetter: 'B2', gradePoint: 3.5, description: 'Very Good' },
  { minScore: 50, maxScore: 69.99, gradeLetter: 'C4', gradePoint: 2.5, description: 'Credit' },
  { minScore: 0, maxScore: 49.99, gradeLetter: 'F9', gradePoint: 0.0, description: 'Fail' },
];

describe('Configurable Grading Engine', () => {
  it('computes weighted CA + Exam score accurately', () => {
    expect(computeWeightedScore(80, 90, 30, 70)).toBe(87);
    expect(computeWeightedScore(75.5, 62.5, 40, 60)).toBe(67.7);
  });

  it('rejects weights that do not sum to 100 or out-of-range scores', () => {
    expect(() => computeWeightedScore(80, 80, 40, 50)).toThrow(RangeError);
    expect(() => computeWeightedScore(-1, 80, 30, 70)).toThrow(RangeError);
    expect(() => computeWeightedScore(80, 101, 30, 70)).toThrow(RangeError);
  });

  it('evaluates scores against arbitrary school-configured grade bands', () => {
    const a1 = evaluateGrade(87, CUSTOM_BANDS, 50);
    expect(a1.gradeLetter).toBe('A1');
    expect(a1.passed).toBe(true);

    const fail = evaluateGrade(42.5, CUSTOM_BANDS, 50);
    expect(fail.gradeLetter).toBe('F9');
    expect(fail.passed).toBe(false);
  });
});
