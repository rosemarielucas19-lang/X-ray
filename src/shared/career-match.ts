/**
 * Professional career check for captured results. A result must show a professional role:
 * a job title, an employer, or work experience. Results with none of these are rejected,
 * for example students or profiles that only show a name and location.
 */

const CAREER_SIGNALS = new RegExp(
  String.raw`\b(` +
    [
      'engineer',
      'developer',
      'analyst',
      'scientist',
      'manager',
      'director',
      'executive',
      'officer',
      'president',
      'founder',
      'co-?founder',
      'ceo',
      'cto',
      'cfo',
      'coo',
      'vp',
      'vice president',
      'chief',
      'consultant',
      'specialist',
      'professor',
      'lecturer',
      'researcher',
      'physician',
      'doctor',
      'nurse',
      'attorney',
      'lawyer',
      'accountant',
      'architect',
      'designer',
      'administrator',
      'partner',
      'owner',
      'head of',
      'supervisor',
      'coordinator',
      'representative',
      'advisor',
      'adviser',
      'teacher',
      'technician',
      'pharmacist',
      'therapist',
      'employee',
      'experience',
      'works? at',
      'at [A-Z][\\w&.-]+',
    ].join('|') +
    String.raw`)\b`,
  'i',
);

export function hasCareerSignal(text: string): boolean {
  return CAREER_SIGNALS.test(text);
}
