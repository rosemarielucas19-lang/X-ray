/**
 * Rule-based qualification extraction. A "requirement" is a degree, certification, skill,
 * field of study or years-of-experience figure that appears in the job description.
 * A requirement is "matched" when the same qualification is evidenced in the profile text.
 */

export interface Requirement {
  label: string;
  test: (evidence: string) => boolean;
}

interface PatternRule {
  label: string;
  pattern: RegExp;
}

// Patterns carry no `g` flag so .test() is stateless.
export const QUALIFICATION_RULES: readonly PatternRule[] = [
  { label: 'PhD / doctorate', pattern: /\b(ph\.?\s?d\.?|doctorate|doctoral degree)/i },
  {
    label: "Master's degree",
    pattern:
      /\b(master'?s(\s+degree)?|master of (science|arts|engineering|business|laws|public)|mba|msc|m\.s\.|m\.sc\.)/i,
  },
  {
    label: "Bachelor's degree",
    pattern:
      /\b(bachelor'?s(\s+degree)?|bachelor of (science|arts|engineering)|bsc|b\.s\.|b\.sc\.|undergraduate degree)/i,
  },
  { label: 'Medical degree (M.D.)', pattern: /\b(m\.d\.|medical degree)/i },
  { label: 'Juris Doctor (J.D.)', pattern: /\b(j\.d\.|juris doctor)/i },
  { label: 'CPA license', pattern: /\bCPA\b/ },
  { label: 'CFA charter', pattern: /\bCFA\b/ },
  { label: 'PMP certification', pattern: /\bPMP\b/ },
  { label: 'CISSP certification', pattern: /\bCISSP\b/ },
  { label: 'AWS certification', pattern: /\baws certified\b/i },
  { label: 'Registered Nurse (RN)', pattern: /\bRN\b|registered nurse/i },
  { label: 'Professional Engineer (PE) license', pattern: /professional engineer|\bP\.E\./i },
  { label: 'Board certified', pattern: /board[- ]certified/i },
  {
    label: 'Licensed attorney / bar admission',
    pattern: /licensed attorney|bar admission|admitted to the bar/i,
  },
  { label: 'Python', pattern: /\bpython\b/i },
  { label: 'Java', pattern: /\bjava\b/i },
  { label: 'JavaScript', pattern: /\bjavascript\b/i },
  { label: 'TypeScript', pattern: /\btypescript\b/i },
  { label: 'C++', pattern: /c\+\+/i },
  { label: 'SQL', pattern: /\bsql\b/i },
  { label: 'Machine learning', pattern: /machine learning/i },
  { label: 'Deep learning', pattern: /deep learning/i },
  { label: 'Statistics', pattern: /\bstatistic(s|al)\b/i },
  { label: 'Computer science', pattern: /computer science/i },
  { label: 'Physics', pattern: /\bphysics\b/i },
  { label: 'Chemistry', pattern: /\bchemistry\b/i },
  { label: 'Biology', pattern: /\bbiology\b/i },
  { label: 'Mathematics', pattern: /\bmathematics\b|\bmath\b/i },
  { label: 'Economics', pattern: /\beconomics\b/i },
  { label: 'Accounting', pattern: /\baccounting\b/i },
];

const YEARS_IN_TEXT = /(\d{1,2})\s*\+?\s*(?:years|yrs)\b/gi;

/** Largest "N years" figure in a text, or 0 when none is present. */
function maxYears(text: string): number {
  let max = 0;
  for (const match of text.matchAll(YEARS_IN_TEXT)) {
    max = Math.max(max, Number(match[1]));
  }
  return max;
}

export function extractRequirements(jobDescription: string): Requirement[] {
  const requirements: Requirement[] = QUALIFICATION_RULES.filter((rule) =>
    rule.pattern.test(jobDescription),
  ).map((rule) => ({ label: rule.label, test: (evidence) => rule.pattern.test(evidence) }));

  const years = [...jobDescription.matchAll(YEARS_IN_TEXT)].map((m) => Number(m[1]));
  if (years.length > 0) {
    const required = Math.max(...years);
    requirements.push({
      label: `${required}+ years of experience`,
      test: (evidence) => maxYears(evidence) >= required,
    });
  }
  return requirements;
}
