import { getCountries, getCountryCallingCode } from 'libphonenumber-js/min';

/* Country lists for phone and nationality fields – kept out of the login page's bundle (only registration and profile use them). */
const regionNames = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;

/** All countries with dialling codes, sorted by name, for the mobile number country select. */
export const DIAL_CODES = getCountries()
  .map((iso) => ({ iso, name: regionNames?.of(iso) ?? iso, code: getCountryCallingCode(iso) }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** Nationalities as uppercase country names (INDIA first). */
export const NATIONALITIES = ['INDIA', ...DIAL_CODES.map((c) => c.name.toUpperCase()).filter((n) => n !== 'INDIA')];
