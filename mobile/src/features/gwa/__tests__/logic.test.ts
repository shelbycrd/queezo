// Mirrors frontend/tests/gwa-input.test.mjs plus the form's units and grade rules.
import { courseErrors, formatGradeDisplay, gradeError, normalizeGradeInput, requestBody, shareText, unitsError, type GwaSummary } from '../logic';

test('three-digit grade shorthand converts as soon as complete', () => {
  for (const [raw, result] of [['175', '1.75'], ['225', '2.25'], ['100', '1.00'], ['500', '5.00']]) expect(normalizeGradeInput(raw)).toBe(result);
});

test('partial grades, decimals and invalid shorthand are not silently rewritten', () => {
  for (const raw of ['', '1', '17', '1.75', '1.250001', '999', '501', '099', '-175']) expect(normalizeGradeInput(raw)).toBe(raw);
});

test('blur pads ordinary grades and preserves deliberate precision', () => {
  expect(formatGradeDisplay('1')).toBe('1.00');
  expect(formatGradeDisplay('2.5')).toBe('2.50');
  expect(formatGradeDisplay('175')).toBe('1.75');
  expect(formatGradeDisplay('1.250001')).toBe('1.250001');
  expect(formatGradeDisplay('6')).toBe('6');
});

test('grades must be 1.00–5.00 and units 0.0001–99999999.9999', () => {
  expect(gradeError('1.75')).toBeNull();
  for (const grade of ['0.99', '5.01', 'abc', '1.0000001']) expect(gradeError(grade)).toMatch(/1.00 to 5.00/);
  expect(unitsError('3')).toBeNull();
  expect(unitsError('0.0001')).toBeNull();
  expect(unitsError('0')).toMatch(/0.0001/);
  expect(unitsError('1.23456')).toMatch(/four decimal places/);
  expect(courseErrors({ id: 1, subject: 'x'.repeat(121), units: '3', grade: '2' }).subject).toMatch(/120/);
});

test('the request body sends trimmed subjects, or null, and numbers', () => {
  expect(requestBody([{ id: 1, subject: '  Math ', units: '3', grade: '1.25' }, { id: 2, subject: ' ', units: '1.5', grade: '2' }]))
    .toEqual({ courses: [{ subject: 'Math', units: 3, grade: 1.25 }, { subject: null, units: 1.5, grade: 2 }] });
  expect(shareText({ gwa_display: '1.38', classification: 'Second Honor', total_units: 6 } as GwaSummary)).toBe('GWA: 1.38 · Second Honor · 6 units');
});
