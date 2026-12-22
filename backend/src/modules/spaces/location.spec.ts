import { cityLabel, cityTerms } from './location.js';

describe('location search', () => {
  it.each([' bEngaluru ', 'Bangalore', 'banglore', 'BLR'])(
    'unifies %s with existing listings',
    (term) => {
      expect(cityTerms(term)).toContain('banglore');
      expect(cityLabel(term)).toBe('Bengaluru');
    },
  );
  it('keeps neighbourhoods and unknown cities intact', () => {
    expect(cityLabel('  Mysuru ')).toBe('Mysuru');
    expect(cityLabel('New Delhi')).toBe('New Delhi');
    expect(cityTerms('Indiranagar')).toEqual(['indiranagar']);
    expect(cityTerms('  ')).toEqual([]);
  });
});
