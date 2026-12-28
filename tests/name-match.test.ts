import { beforeEach, describe, expect, it } from 'vitest';
import { nameMatches } from '../src/shared/name-match';
import { XrayDatabase } from '../src/core/database';
import { importPeople } from '../src/core/repository';
import { captureText } from '../src/core/capture';
import { RuleBasedAnalyzer } from '../src/shared/analyzers';

describe('nameMatches', () => {
  it('needs both first and last name', () => {
    expect(nameMatches('Marcus Robertson', 'Marcus Robertson - CEO')).toBe(true);
    expect(nameMatches('Marcus Robertson', 'Marcus Johnson - CEO')).toBe(false);
    expect(nameMatches('Marcus Robertson', 'Robertson Marcus, Dallas')).toBe(true);
  });

  it('ignores accents, case, hyphens and punctuation', () => {
    expect(nameMatches('José García', 'Jose-Garcia | Analyst')).toBe(true);
    expect(nameMatches('Mary Smith', 'https://www.linkedin.com/in/mary-smith-123/')).toBe(true);
  });

  it('does not reject names it cannot compare', () => {
    expect(nameMatches('', 'anything')).toBe(true);
  });
});

describe('name check during capture', () => {
  let db: XrayDatabase;
  beforeEach(async () => {
    db = new XrayDatabase(`name-${Math.random()}`);
    await db.open();
    await importPeople(db, [{ fullName: 'Marcus Robertson', userId: 'm1' }]);
  });

  it('rejects a result whose text names someone else', async () => {
    const summary = await captureText(
      db,
      'm1',
      'https://www.linkedin.com/in/john-doe/\nJohn Doe - Accountant - Texas',
      new RuleBasedAnalyzer(),
      'manual',
    );
    expect(summary.saved).toBe(0);
    expect(summary.rejectedName).toEqual([{ url: 'https://www.linkedin.com/in/john-doe/' }]);
  });

  it('keeps a matching result', async () => {
    const summary = await captureText(
      db,
      'm1',
      'https://www.linkedin.com/in/marcus-robertson-69278282/\nMarcus Robertson - CEO - Texas',
      new RuleBasedAnalyzer(),
      'manual',
    );
    expect(summary.saved).toBe(1);
    expect(summary.rejectedName).toHaveLength(0);
  });

  it('does not check a bare link the user chose', async () => {
    const summary = await captureText(
      db,
      'm1',
      'https://www.linkedin.com/in/jdoe/',
      new RuleBasedAnalyzer(),
      'context-menu',
    );
    expect(summary.saved).toBe(1);
  });
});

describe('career check during capture', () => {
  it('rejects a matching name that shows no career', async () => {
    const db = new XrayDatabase(`career-${Math.random()}`);
    await db.open();
    await importPeople(db, [{ fullName: 'Marcus Robertson', userId: 'c1' }]);
    const summary = await captureText(
      db,
      'c1',
      'https://www.linkedin.com/in/marcus-robertson-1/\nMarcus Robertson - Dallas, Texas',
      new RuleBasedAnalyzer(),
      'manual',
    );
    expect(summary.saved).toBe(0);
    expect(summary.rejectedCareer).toHaveLength(1);
  });
});

describe('name check accepts initials', () => {
  it('accepts an initial for the first name or the last name', () => {
    expect(nameMatches('Marcus Robertson', 'M. Robertson - CEO')).toBe(true);
    expect(nameMatches('Marcus Robertson', 'Marcus R. - CEO')).toBe(true);
    expect(nameMatches('Marcus Robertson', 'M. R. - CEO')).toBe(true);
  });

  it('still rejects a different person, even with an initial', () => {
    expect(nameMatches('Marcus Robertson', 'J. Robertson - CEO')).toBe(false); // wrong first initial
    expect(nameMatches('Marcus Robertson', 'J. Smith - CEO')).toBe(false);
    expect(nameMatches('Marcus Robertson', 'Marcus Johnson - CEO')).toBe(false);
  });
});
