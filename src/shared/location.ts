/**
 * Location check for captured results. Every person in the list is in the United States,
 * so a result that names another country is rejected. Results that name no location are
 * kept but marked "unknown" so you can review them.
 */

export type LocationStatus = 'us' | 'other' | 'unknown';

export interface LocationCheck {
  status: LocationStatus;
  /** The other country named in the text, when status is "other". */
  country?: string;
}

const US_STATES = [
  'Alabama',
  'Alaska',
  'Arizona',
  'Arkansas',
  'California',
  'Colorado',
  'Connecticut',
  'Delaware',
  'Florida',
  'Georgia',
  'Hawaii',
  'Idaho',
  'Illinois',
  'Indiana',
  'Iowa',
  'Kansas',
  'Kentucky',
  'Louisiana',
  'Maine',
  'Maryland',
  'Massachusetts',
  'Michigan',
  'Minnesota',
  'Mississippi',
  'Missouri',
  'Montana',
  'Nebraska',
  'Nevada',
  'New Hampshire',
  'New Jersey',
  'New Mexico',
  'New York',
  'North Carolina',
  'North Dakota',
  'Ohio',
  'Oklahoma',
  'Oregon',
  'Pennsylvania',
  'Rhode Island',
  'South Carolina',
  'South Dakota',
  'Tennessee',
  'Texas',
  'Utah',
  'Vermont',
  'Virginia',
  'Washington',
  'West Virginia',
  'Wisconsin',
  'Wyoming',
];

const US_PATTERN = new RegExp(
  [
    String.raw`\bUnited States\b`,
    String.raw`\bUSA\b`,
    String.raw`\bU\.S\.(A\.)?`,
    String.raw`\b(${US_STATES.join('|')})\b`,
  ].join('|'),
  'i',
);

/**
 * Countries that appear in the list's search results. Names that double as common first
 * names or US states (Jordan, Chad, Georgia) are left out to avoid false rejections.
 */
const OTHER_COUNTRIES = [
  'Afghanistan',
  'Argentina',
  'Australia',
  'Austria',
  'Bangladesh',
  'Belgium',
  'Bolivia',
  'Brazil',
  'Bulgaria',
  'Cambodia',
  'Canada',
  'Chile',
  'China',
  'Colombia',
  'Croatia',
  'Cuba',
  'Czech Republic',
  'Denmark',
  'Dominican Republic',
  'Ecuador',
  'Egypt',
  'England',
  'Estonia',
  'Ethiopia',
  'Finland',
  'France',
  'Germany',
  'Ghana',
  'Greece',
  'Guatemala',
  'Haiti',
  'Honduras',
  'Hungary',
  'Iceland',
  'India',
  'Indonesia',
  'Iran',
  'Iraq',
  'Ireland',
  'Israel',
  'Italy',
  'Jamaica',
  'Japan',
  'Kenya',
  'Korea',
  'Kuwait',
  'Lebanon',
  'Libya',
  'Malaysia',
  'Mexico',
  'Morocco',
  'Nepal',
  'Netherlands',
  'New Zealand',
  'Nicaragua',
  'Nigeria',
  'Norway',
  'Pakistan',
  'Panama',
  'Paraguay',
  'Peru',
  'Philippines',
  'Poland',
  'Portugal',
  'Qatar',
  'Romania',
  'Russia',
  'Saudi Arabia',
  'Scotland',
  'Serbia',
  'Singapore',
  'South Africa',
  'Spain',
  'Sri Lanka',
  'Sweden',
  'Switzerland',
  'Syria',
  'Taiwan',
  'Thailand',
  'Tunisia',
  'Turkey',
  'Ukraine',
  'United Kingdom',
  'Uruguay',
  'Venezuela',
  'Vietnam',
  'Wales',
  'Zimbabwe',
];

const OTHER_PATTERN = new RegExp(
  [
    ...OTHER_COUNTRIES.map((c) => String.raw`\b${c.replace(/ /g, String.raw`\s+`)}\b`),
    String.raw`\bU\.K\.`,
    String.raw`\bUK\b`,
  ].join('|'),
  'i',
);

/**
 * US wins when both are named, because a person can work abroad while living in the US and
 * a snippet often mentions both. "Other" is reported only when no US location is named.
 */
export function checkLocation(text: string): LocationCheck {
  if (US_PATTERN.test(text)) return { status: 'us' };
  const other = OTHER_PATTERN.exec(text);
  if (other) return { status: 'other', country: other[0] };
  return { status: 'unknown' };
}
