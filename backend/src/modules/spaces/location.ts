// Keep imported spellings searchable without rewriting host-owned records.
const names = [
  ['Bengaluru', 'Bangalore', 'Banglore', 'Bengalore', 'BLR'],
  ['Mumbai', 'Bombay'],
  ['Gurugram', 'Gurgaon'],
  ['Chennai', 'Madras'],
  ['Kolkata', 'Calcutta'],
  ['Delhi', 'New Delhi'],
];

function aliases(input: string) {
  const key = input.trim().toLowerCase();
  return names.find((group) =>
    group.some((name) => name.toLowerCase() === key),
  );
}

export function cityLabel(input: string) {
  const cleaned = input.trim();
  return cleaned.toLowerCase() === 'new delhi'
    ? 'New Delhi'
    : (aliases(cleaned)?.[0] ?? cleaned);
}

export function cityTerms(input = '') {
  const cleaned = input.trim().toLowerCase();
  if (!cleaned) return [];
  return (aliases(cleaned) ?? [cleaned]).map((name) => name.toLowerCase());
}
