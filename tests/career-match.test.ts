import { describe, expect, it } from 'vitest';
import { hasCareerSignal } from '../src/shared/career-match';

describe('hasCareerSignal', () => {
  it('accepts results that show a role, employer or experience', () => {
    expect(hasCareerSignal('Marcus Robertson - CEO · Location: White Plains')).toBe(true);
    expect(hasCareerSignal('Jane Doe - Data Scientist at Acme Corp')).toBe(true);
    expect(hasCareerSignal('CEO · Experience: North American Tree Care')).toBe(true);
    expect(hasCareerSignal('Jane Doe - Software Engineer @ Google')).toBe(true);
    expect(hasCareerSignal('Jane Doe · @Acme Corp')).toBe(true);
  });

  it('rejects results with no professional information', () => {
    expect(hasCareerSignal('Marcus Robertson - Dallas, Texas')).toBe(false);
    expect(hasCareerSignal('Marcus Robertson - 500+ connections')).toBe(false);
  });
});

describe('career overlap with the job', () => {
  const job = { title: 'Data Analyst', description: 'SQL dashboards and statistics for reporting' };
  it('matches when the career text shares a meaningful word with the job', async () => {
    const { careerOverlapsJob } = await import('../src/shared/career-match');
    expect(
      careerOverlapsJob('Marcus Robertson - Data Scientist at Acme', job, 'Marcus Robertson'),
    ).toBe(true);
  });
  it('does not match an unrelated career', async () => {
    const { careerOverlapsJob } = await import('../src/shared/career-match');
    expect(careerOverlapsJob('Marcus Robertson - CEO, White Plains', job, 'Marcus Robertson')).toBe(
      false,
    );
  });
  it('ignores the person name when comparing', async () => {
    const { careerOverlapsJob } = await import('../src/shared/career-match');
    expect(
      careerOverlapsJob(
        'Robertson Analytics LLC',
        { title: 'Robertson Lead', description: 'x' },
        'Marcus Robertson',
      ),
    ).toBe(false);
  });
});
