// ISO 3166-1 alpha-2 codes, validated against Intl's region data instead of a
// hand-maintained list.
const regionNames = new Intl.DisplayNames(['en'], {
  type: 'region',
  fallback: 'none',
});

// Codes Intl knows that are not countries: unknown, groupings, user-assigned ranges.
const NOT_A_COUNTRY = /^(ZZ|EU|EZ|UN|AA|Q[M-Z]|X[A-Z])$/;

export function isCountryCode(code: string): boolean {
  return (
    /^[A-Z]{2}$/.test(code) &&
    !NOT_A_COUNTRY.test(code) &&
    regionNames.of(code) !== undefined
  );
}
