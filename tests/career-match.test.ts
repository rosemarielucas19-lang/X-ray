import { describe, expect, it } from 'vitest';
import { hasCareerSignal } from '../src/shared/career-match';

describe('hasCareerSignal', () => {
  it('accepts results that show a role, employer or experience', () => {
    expect(hasCareerSignal('Marcus Robertson - CEO · Location: White Plains')).toBe(true);
    expect(hasCareerSignal('Jane Doe - Data Scientist at Acme Corp')).toBe(true);
    expect(hasCareerSignal('CEO · Experience: North American Tree Care')).toBe(true);
  });

  it('rejects results with no professional information', () => {
    expect(hasCareerSignal('Marcus Robertson - Dallas, Texas')).toBe(false);
    expect(hasCareerSignal('Marcus Robertson - 500+ connections')).toBe(false);
  });
});
