import Dexie, { type Table } from 'dexie';
import type {
  EvaluationRecord,
  EvidenceRecord,
  JobRecord,
  MatchRecord,
  PersonRecord,
  ProfileRecord,
  SearchRecord,
} from '../shared/types';

/**
 * IndexedDB via Dexie. Every collection that must not contain duplicates has a unique
 * primary key: people by User ID, jobs by Job ID, profiles and matches by pair key.
 */
export class XrayDatabase extends Dexie {
  people!: Table<PersonRecord, string>;
  jobs!: Table<JobRecord, string>;
  searches!: Table<SearchRecord, string>;
  profiles!: Table<ProfileRecord, string>;
  evidence!: Table<EvidenceRecord, number>;
  evaluations!: Table<EvaluationRecord, string>;
  matches!: Table<MatchRecord, string>;

  constructor(name = 'afterquery-xray-finder') {
    super(name);
    this.version(1).stores({
      people: 'userId, order',
      jobs: 'id',
      searches: 'userId, status, order',
      profiles: 'key, userId',
      evidence: '++id, userId',
      evaluations: 'key, userId',
      matches: 'key, userId, jobId',
    });
  }
}
