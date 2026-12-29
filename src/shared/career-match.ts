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

/** "Title @ Company" is the same as "Title at Company"; \b cannot match a bare @, so test it apart. */
const AT_SIGN_EMPLOYER = /@\s*[A-Za-z]/;

export function hasCareerSignal(text: string): boolean {
  return CAREER_SIGNALS.test(text) || AT_SIGN_EMPLOYER.test(text);
}

const STOP_WORDS = new Set([
  'about',
  'above',
  'across',
  'after',
  'also',
  'and',
  'are',
  'based',
  'been',
  'being',
  'best',
  'build',
  'company',
  'connections',
  'currently',
  'does',
  'each',
  'experience',
  'from',
  'former',
  'have',
  'having',
  'include',
  'including',
  'job',
  'keep',
  'knowledge',
  'location',
  'more',
  'must',
  'need',
  'only',
  'other',
  'over',
  'plus',
  'preferred',
  'profile',
  'required',
  'role',
  'skills',
  'strong',
  'team',
  'that',
  'their',
  'them',
  'they',
  'this',
  'through',
  'united',
  'states',
  'using',
  'view',
  'well',
  'will',
  'with',
  'within',
  'work',
  'working',
  'years',
  'year',
  'linkedin',
  'people',
  'experience',
]);

/** Lowercase words of 4+ letters, without accents, names or common filler words. */
function careerWords(text: string, excludeName = ''): Set<string> {
  const normalize = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const names = new Set(normalize(excludeName).split(/[^\p{L}]+/u));
  const words = normalize(text).split(/[^\p{L}]+/u);
  return new Set(words.filter((w) => w.length >= 4 && !STOP_WORDS.has(w) && !names.has(w)));
}

/**
 * True when the person's captured career text shares at least one meaningful word with the
 * job title or description. The person's own name is excluded, so it cannot create a match.
 */
export function careerOverlapsJob(
  careerText: string,
  job: { title: string; description: string },
  fullName: string,
): boolean {
  const person = careerWords(careerText, fullName);
  const jobWords = careerWords(`${job.title} ${job.description}`);
  for (const word of person) {
    if (jobWords.has(word)) return true;
  }
  return false;
}
