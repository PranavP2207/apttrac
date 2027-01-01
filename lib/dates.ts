import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

const LOCAL_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export function formatDate(
  value: Date | string,
  timezone: string,
  format = "MMM d, yyyy",
) {
  return formatInTimeZone(new Date(value), timezone, format);
}

export function isValidTimeZone(tz: string): boolean {
  if (!tz || typeof tz !== "string" || tz.trim() !== tz || tz.length > 100) {
    return false;
  }
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function utcToZonedLocalInput(
  value: Date | string,
  timezone: string,
): string {
  if (!isValidTimeZone(timezone)) {
    throw new RangeError("Invalid IANA timezone.");
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError("Invalid date value.");
  }
  return formatInTimeZone(date, timezone, "yyyy-MM-dd'T'HH:mm");
}

export function zonedLocalToUtc(localDateTime: string, timezone: string): Date {
  if (!isValidTimeZone(timezone)) {
    throw new RangeError("Choose a valid IANA timezone.");
  }
  const match = LOCAL_DATETIME_RE.exec(localDateTime);
  if (!match) {
    throw new RangeError("Use the YYYY-MM-DDTHH:mm date and time format.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    throw new RangeError("Enter a valid date and time.");
  }
  const calendarCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    throw new RangeError("Enter a valid calendar date.");
  }
  const utc = fromZonedTime(localDateTime, timezone);
  if (Number.isNaN(utc.getTime())) {
    throw new RangeError("Enter a valid date and time.");
  }
  // Round-trip check rejects non-existent DST spring-forward gap times.
  if (utcToZonedLocalInput(utc, timezone) !== localDateTime) {
    throw new RangeError(
      "That local time does not exist in the selected timezone.",
    );
  }
  return utc;
}
