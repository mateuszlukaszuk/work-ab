import type { Booking } from "@rezerwo/api-client";
import { formatBookingRange } from "@rezerwo/date-utils";

const officeTimeZones: Record<string, string> = {
  Warszawa: "Europe/Warsaw",
  Lizbona: "Europe/Lisbon",
};

/** Earliest confirmed booking of the room that has not ended yet; a meeting in progress counts. */
export function nextBooking(bookings: Booking[], roomId: string, now: number): Booking | undefined {
  return bookings
    .filter((booking) => booking.roomId === roomId && booking.status === "confirmed" && Date.parse(booking.endsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
}

/** Day and hours in the time zone of the room's office. */
export function formatNextBooking(booking: Booking, office: string): string {
  const timeZone = officeTimeZones[office];
  const day = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short", timeZone }).format(new Date(booking.startsAt));
  return `${day}, ${formatBookingRange(booking.startsAt, booking.endsAt, timeZone)}`;
}
