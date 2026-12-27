import { beforeEach, describe, expect, it } from 'vitest';
import { checkLocation } from '../src/shared/location';
import { XrayDatabase } from '../src/core/database';
import { importPeople } from '../src/core/repository';
import { captureText } from '../src/core/capture';
import { RuleBasedAnalyzer } from '../src/shared/analyzers';

describe('checkLocation', () => {
  it('recognizes United States names, abbreviations and US states', () => {
    expect(checkLocation('Chicago, Illinois').status).toBe('us');
    expect(checkLocation('Based in the United States').status).toBe('us');
    expect(checkLocation('Austin, TX, USA').status).toBe('us');
    expect(checkLocation('Greater New York Area').status).toBe('us');
  });

  it('flags a named country other than the United States', () => {
    expect(checkLocation('Lima, Peru')).toEqual({ status: 'other', country: 'Peru' });
    expect(checkLocation('Mexico City, Mexico').country).toBe('Mexico');
    expect(checkLocation('London, United Kingdom').status).toBe('other');
    expect(checkLocation('Toronto, Canada').status).toBe('other');
  });

  it('keeps the result when both a US and another location are named', () => {
    expect(checkLocation('Texas, USA · previously worked in Peru').status).toBe('us');
    // "New Mexico" is a US state, so it must not be read as Mexico.
    expect(checkLocation('Albuquerque, New Mexico').status).toBe('us');
  });

  it('reports unknown when no location is named, and does not confuse first names with countries', () => {
    expect(checkLocation('Marcus Robertson - CEO').status).toBe('unknown');
    expect(checkLocation('Jordan Smith - Analyst').status).toBe('unknown');
  });
});

describe('location check during capture', () => {
  let db: XrayDatabase;
  beforeEach(async () => {
    db = new XrayDatabase(`location-${Math.random()}`);
    await db.open();
    await importPeople(db, [{ fullName: 'Marcus Robertson', userId: 'm1' }]);
  });

  it('rejects a result from Peru and does not store it', async () => {
    const summary = await captureText(
      db,
      'm1',
      'https://www.linkedin.com/in/marcus-peru/\nMarcus Robertson - Engineer - Lima, Peru',
      new RuleBasedAnalyzer(),
      'manual',
    );
    expect(summary.saved).toBe(0);
    expect(summary.rejectedLocation).toEqual([
      { url: 'https://www.linkedin.com/in/marcus-peru/', country: 'Peru' },
    ]);
    expect(await db.profiles.count()).toBe(0);
  });

  it('keeps a US result and marks it as us', async () => {
    await captureText(
      db,
      'm1',
      'https://www.linkedin.com/in/marcus-us/\nMarcus Robertson - CEO - White Plains, New York',
      new RuleBasedAnalyzer(),
      'manual',
    );
    const profile = await db.profiles.where('userId').equals('m1').first();
    expect(profile?.locationStatus).toBe('us');
  });

  it('keeps a result with no location but marks it unknown for review', async () => {
    await captureText(
      db,
      'm1',
      'https://www.linkedin.com/in/marcus-none/\nMarcus Robertson - CEO',
      new RuleBasedAnalyzer(),
      'manual',
    );
    const profile = await db.profiles.where('userId').equals('m1').first();
    expect(profile?.locationStatus).toBe('unknown');
  });
});
