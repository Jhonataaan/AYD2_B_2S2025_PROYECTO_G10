const GUATEMALA_DATE_FORMAT = new Intl.DateTimeFormat('es-GT', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Guatemala',
});

export function formatOutboxDate(value: string | null): string {
  return value ? GUATEMALA_DATE_FORMAT.format(new Date(value)) : '—';
}

export function formatOutboxAge(
  createdAt: string | null,
  asOf: string,
): string {
  if (!createdAt) return 'Sin trabajos activos';

  const totalSeconds = Math.max(
    0,
    Math.floor((Date.parse(asOf) - Date.parse(createdAt)) / 1000),
  );
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);

  if (days > 0) return `${days} d ${hours} h`;
  if (hours > 0) return `${hours} h ${minutes} min`;
  if (minutes > 0) return `${minutes} min`;
  return `${totalSeconds} s`;
}

export function toOutboxCreatedAtRange(
  fromDate: string,
  throughDate: string,
): { createdFrom?: string; createdBefore?: string } {
  return {
    ...(fromDate
      ? { createdFrom: localDateStart(fromDate).toISOString() }
      : {}),
    ...(throughDate
      ? { createdBefore: localDateStart(throughDate, 1).toISOString() }
      : {}),
  };
}

function localDateStart(value: string, dayOffset = 0): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match)
    throw new RangeError('Expected a calendar date in YYYY-MM-DD format.');

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(0, 0, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    throw new RangeError('Expected a valid calendar date.');
  }
  date.setDate(date.getDate() + dayOffset);
  return date;
}
