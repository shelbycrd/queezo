// Port of frontend/js/gwa-input.js plus the GwaView form rules. Calculation stays on the GWA service.

export const MAX_COURSES = 15;
export const SUBJECT_LIMIT = 120;

export interface CourseDraft { id: number; subject: string; units: string; grade: string }
export interface GwaSummary {
  courses: { subject: string | null; units: number; grade: number; weighted_grade: number }[];
  course_count: number; total_units: number; total_weighted_grades: number; gwa: number; gwa_display: string;
  percentage: number; classification: 'First Honor' | 'Second Honor' | 'Third Honor' | 'Passing' | 'Failed';
  performance: 'Excellent' | 'Just passing' | 'Passing' | 'Failed';
  honor: 'First Honor' | 'Second Honor' | 'Third Honor' | null; is_passing: boolean; honor_eligible: boolean;
  failed_course_count: number;
}

/** Only a complete, valid three-digit shorthand ("175" → "1.75") is rewritten while typing. */
export function normalizeGradeInput(value: string) {
  const text = String(value);
  if (/^[1-5]\d{2}$/.test(text) && Number(text) <= 500) return (Number(text) / 100).toFixed(2);
  return text;
}

/** On blur, show two decimals unless the user typed more precision on purpose. */
export function formatGradeDisplay(value: string) {
  const text = normalizeGradeInput(value);
  if (!text.trim()) return text;
  const number = Number(text);
  if (!Number.isFinite(number) || number < 1 || number > 5) return text;
  return /^\d+(?:\.\d{0,2})?$/.test(text) ? number.toFixed(2) : text;
}

export function gradeError(grade: string): string | null {
  if (!grade.trim()) return 'Enter a grade.';
  return /^\d+(?:\.\d{0,6})?$/.test(grade) && Number(grade) >= 1 && Number(grade) <= 5 ? null : 'Enter a grade from 1.00 to 5.00.';
}

/** Mirrors the website's number input: min 0.0001, max 99999999.9999, step 0.0001. */
export function unitsError(units: string): string | null {
  if (!units.trim()) return 'Enter units.';
  if (!/^\d+(?:\.\d{1,4})?$/.test(units.trim())) return 'Use a number with up to four decimal places.';
  const value = Number(units);
  return value >= 0.0001 && value <= 99999999.9999 ? null : 'Enter units from 0.0001 to 99999999.9999.';
}

export function courseErrors(course: CourseDraft) {
  return { units: unitsError(course.units), grade: gradeError(course.grade), subject: course.subject.length > SUBJECT_LIMIT ? `Use ${SUBJECT_LIMIT} characters or fewer.` : null };
}

export const requestBody = (courses: CourseDraft[]) => ({
  courses: courses.map((course) => ({ subject: course.subject.trim() || null, units: Number(course.units), grade: Number(course.grade) })),
});

export const shareText = (summary: GwaSummary) =>
  `GWA: ${summary.gwa_display} · ${summary.classification} · ${summary.total_units} units`;
