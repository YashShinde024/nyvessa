import { DateRange, FinancePeriodType } from '../types';
import { parseLocalDate } from '../../utils/dates';

/**
 * Formats a Date object to YYYY-MM-DD string in local timezone.
 */
export function formatDateISO(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns start and end dates for a given standard financial period.
 */
export function getPeriodDateRange(
  period: FinancePeriodType,
  customRange?: { startDate: string; endDate: string },
  referenceDate = new Date()
): DateRange {
  const ref = new Date(referenceDate);
  const year = ref.getFullYear();
  const month = ref.getMonth(); // 0-indexed
  const date = ref.getDate();
  const dayOfWeek = ref.getDay(); // 0 is Sunday, 1 is Monday

  switch (period) {
    case 'today': {
      const dStr = formatDateISO(ref);
      return {
        startDate: dStr,
        endDate: dStr,
        label: 'Today',
      };
    }

    case 'yesterday': {
      const yest = new Date(year, month, date - 1);
      const dStr = formatDateISO(yest);
      return {
        startDate: dStr,
        endDate: dStr,
        label: 'Yesterday',
      };
    }

    case 'this_week': {
      // Assuming week starts on Monday
      const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const monday = new Date(year, month, date + mondayOffset);
      const sunday = new Date(year, month, date + mondayOffset + 6);
      return {
        startDate: formatDateISO(monday),
        endDate: formatDateISO(sunday),
        label: 'This Week',
      };
    }

    case 'last_week': {
      const mondayOffset = (dayOfWeek === 0 ? -6 : 1 - dayOfWeek) - 7;
      const monday = new Date(year, month, date + mondayOffset);
      const sunday = new Date(year, month, date + mondayOffset + 6);
      return {
        startDate: formatDateISO(monday),
        endDate: formatDateISO(sunday),
        label: 'Last Week',
      };
    }

    case 'this_month': {
      const firstDay = new Date(year, month, 1);
      const lastDay = new Date(year, month + 1, 0);
      const monthName = ref.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
      return {
        startDate: formatDateISO(firstDay),
        endDate: formatDateISO(lastDay),
        label: monthName,
      };
    }

    case 'last_month': {
      const firstDay = new Date(year, month - 1, 1);
      const lastDay = new Date(year, month, 0);
      const monthName = firstDay.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
      return {
        startDate: formatDateISO(firstDay),
        endDate: formatDateISO(lastDay),
        label: monthName,
      };
    }

    case 'last_30_days': {
      const thirtyDaysAgo = new Date(year, month, date - 29);
      return {
        startDate: formatDateISO(thirtyDaysAgo),
        endDate: formatDateISO(ref),
        label: 'Last 30 Days',
      };
    }

    case 'this_year': {
      const firstDay = new Date(year, 0, 1);
      const lastDay = new Date(year, 11, 31);
      return {
        startDate: formatDateISO(firstDay),
        endDate: formatDateISO(lastDay),
        label: `Year ${year}`,
      };
    }

    case 'custom': {
      if (customRange?.startDate && customRange?.endDate) {
        return {
          startDate: customRange.startDate,
          endDate: customRange.endDate,
          label: `${customRange.startDate} to ${customRange.endDate}`,
        };
      }
      // Fallback to this month if custom range is incomplete
      return getPeriodDateRange('this_month', undefined, referenceDate);
    }

    case 'all':
    default: {
      return {
        startDate: '1970-01-01',
        endDate: '2099-12-31',
        label: 'All Time',
      };
    }
  }
}

/**
 * Checks if a transaction date string (YYYY-MM-DD) falls within the range inclusive.
 */
export function isDateInRange(dateStr: string, range: DateRange): boolean {
  return dateStr >= range.startDate && dateStr <= range.endDate;
}

/**
 * Calculates days elapsed in a given period relative to a reference date.
 */
export function getDaysElapsedInPeriod(range: DateRange, referenceDate = new Date()): number {
  const refStr = formatDateISO(referenceDate);
  // Local-calendar compare. BAN new Date("YYYY-MM-DD") (UTC midnight shift).
  const start = parseLocalDate(range.startDate);
  const end = parseLocalDate(range.endDate);
  const current = parseLocalDate(refStr < range.endDate ? refStr : range.endDate);
  if (!start || !end || !current) return 1;
  if (current < start) return 0;

  const diffMs = current.getTime() - start.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, diffDays);
}

/**
 * Calculates total days in a period.
 */
export function getTotalDaysInPeriod(range: DateRange): number {
  if (range.startDate === '1970-01-01') return 365;
  const start = parseLocalDate(range.startDate);
  const end = parseLocalDate(range.endDate);
  if (!start || !end) return 1;
  const diffMs = end.getTime() - start.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, diffDays);
}
