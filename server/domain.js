import { dateRanges, readingStats } from '../docs/reports.js';

export const slots = Object.freeze({
  fasting: 'Morning (fasting)', breakfast: 'After breakfast',
  lunch: 'After lunch', dinner: 'After dinner',
});

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function isoToday(timeZone = 'Asia/Kolkata', now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' }).format(now);
}

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01')
    return false;
  const d = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === value;
}

export function parseReading(body, today = isoToday()) {
  const { date, slot, value } = body ?? {};
  if (!validDate(date)) throw new InputError('Choose a valid date.');
  if (date > today) throw new InputError('Date cannot be in the future.');
  if (typeof slot !== 'string' || !Object.hasOwn(slots, slot)) throw new InputError('Choose a time slot.');
  if (value == null || (typeof value === 'string' && !value.trim()))
    throw new InputError('Please enter a glucose value.');
  const parsed = typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim()))
    ? Number(value) : NaN;
  if (!Number.isInteger(parsed) || parsed < 40 || parsed > 600)
    throw new InputError('Value must be a whole number between 40 and 600 mg/dL.');
  return { date, slot, value: parsed };
}

export function reportRanges(date) {
  if (!validDate(date)) throw new InputError('Choose a valid date.');
  return dateRanges(date);
}

export const summarize = values => readingStats(values, true);
