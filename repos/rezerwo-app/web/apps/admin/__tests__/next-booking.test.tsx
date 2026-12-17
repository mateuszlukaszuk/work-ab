import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getBookings, getRooms, type Booking, type Room } from "@rezerwo/api-client";
import AdminPage from "../components/AdminPage";
import { formatNextBooking } from "../components/next-booking";

vi.mock("@rezerwo/api-client", () => ({ getRooms: vi.fn(), getBookings: vi.fn() }));

const room = (id: string, name: string, office: string, equipment: string[] | null = ["tablica"]): Room =>
  ({ id, name, office, capacity: 8, equipment, hourlyRateMinor: 8000, weeklyBookingCount: 0 });
const booking = (roomId: string, startsAt: string, endsAt: string, overrides: Partial<Booking> = {}): Booking =>
  ({ id: `${roomId}-${startsAt}`, roomId, roomName: roomId, office: "Warszawa", startsAt, endsAt, title: "Spotkanie", attendees: 2, status: "confirmed", ...overrides });

async function openPanel(bookings: Booking[], rooms: Room[] = [room("1", "Wisła", "Warszawa"), room("7", "Tejo", "Lizbona")]) {
  vi.mocked(getRooms).mockResolvedValue(rooms);
  vi.mocked(getBookings).mockResolvedValue(bookings);
  render(<AdminPage />);
  await screen.findByRole("cell", { name: rooms[0].name });
}
const roomsTable = () => within(screen.getAllByRole("table")[0]);
function cells(name: string) {
  const row = roomsTable().getByRole("cell", { name }).closest("tr")!;
  return within(row).getAllByRole("cell").map((cell) => cell.textContent);
}
const next = (name: string) => cells(name).at(-1);

describe("next booking column", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime("2026-12-17T12:00:00Z");
  });
  afterEach(() => { vi.useRealTimers(); });

  it("is the last column and leaves the other cells unchanged", async () => {
    await openPanel([booking("1", "2026-12-18T09:00:00Z", "2026-12-18T10:00:00Z")]);
    expect(roomsTable().getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Sala", "Pojemność", "Stawka", "Wyposażenie", "Najbliższa rezerwacja"]);
    expect(cells("Wisła")).toEqual(["Wisła", "8 os.", "80 zł/h", "tablica", "18 gru, 10:00–11:00"]);
  });

  it("picks the earliest start regardless of the order", async () => {
    await openPanel([
      booking("1", "2026-12-20T09:00:00Z", "2026-12-20T10:00:00Z"),
      booking("1", "2026-12-18T11:00:00Z", "2026-12-18T12:00:00Z"),
      booking("1", "2026-12-19T09:00:00Z", "2026-12-19T10:00:00Z"),
    ]);
    expect(next("Wisła")).toBe("18 gru, 12:00–13:00");
  });

  it("shows a meeting in progress", async () => {
    await openPanel([
      booking("1", "2026-12-17T13:00:00Z", "2026-12-17T14:00:00Z"),
      booking("1", "2026-12-17T11:30:00Z", "2026-12-17T12:30:00Z"),
    ]);
    expect(next("Wisła")).toBe("17 gru, 12:30–13:30");
  });

  it("skips ended meetings, including one ending right now", async () => {
    await openPanel([
      booking("1", "2026-12-17T08:00:00Z", "2026-12-17T09:00:00Z"),
      booking("1", "2026-12-17T11:00:00Z", "2026-12-17T12:00:00Z"),
      booking("1", "2026-12-18T09:00:00Z", "2026-12-18T10:00:00Z"),
    ]);
    expect(next("Wisła")).toBe("18 gru, 10:00–11:00");
  });

  it("skips cancelled bookings", async () => {
    await openPanel([
      booking("1", "2026-12-18T09:00:00Z", "2026-12-18T10:00:00Z", { status: "cancelled" }),
      booking("1", "2026-12-19T11:00:00Z", "2026-12-19T12:00:00Z"),
    ]);
    expect(next("Wisła")).toBe("19 gru, 12:00–13:00");
  });

  it("shows brak when only cancelled, past or other rooms' bookings exist", async () => {
    await openPanel([
      booking("1", "2026-12-18T09:00:00Z", "2026-12-18T10:00:00Z", { status: "cancelled" }),
      booking("1", "2026-12-16T09:00:00Z", "2026-12-16T10:00:00Z"),
      booking("2", "2026-12-18T09:00:00Z", "2026-12-18T10:00:00Z"),
    ]);
    expect(next("Wisła")).toBe("brak");
  });

  it("shows a booking of a room the client does not know the office of", async () => {
    await openPanel([booking("42", "2026-12-18T09:00:00Z", "2026-12-18T10:00:00Z", { office: "" })], [room("42", "Nowa", "Warszawa")]);
    expect(next("Nowa")).toBe("18 gru, 10:00–11:00");
  });

  it("uses the time zone of the room's office", async () => {
    vi.setSystemTime("2026-07-14T12:00:00Z");
    await openPanel([
      booking("1", "2026-07-15T09:00:00Z", "2026-07-15T10:00:00Z"),
      booking("7", "2026-07-15T09:00:00Z", "2026-07-15T10:00:00Z", { office: "Lizbona" }),
    ]);
    expect(next("Wisła")).toBe("15 lip, 11:00–12:00");
    fireEvent.click(screen.getByRole("button", { name: "Lizbona" }));
    expect(next("Tejo")).toBe("15 lip, 10:00–11:00");
  });

  it("takes the day from the office time zone, not UTC", () => {
    const late = booking("1", "2026-12-18T23:30:00Z", "2026-12-19T00:30:00Z");
    expect(formatNextBooking(late, "Warszawa")).toBe("19 gru, 00:30–01:30");
    expect(formatNextBooking(late, "Lizbona")).toBe("18 gru, 23:30–00:30");
  });

  it("keeps the value from when the panel was opened until it is opened again", async () => {
    const bookings = [
      booking("1", "2026-12-17T13:00:00Z", "2026-12-17T14:00:00Z"),
      booking("1", "2026-12-18T09:00:00Z", "2026-12-18T10:00:00Z"),
    ];
    await openPanel(bookings);
    vi.setSystemTime("2026-12-17T15:00:00Z");
    fireEvent.click(screen.getByRole("button", { name: "Lizbona" }));
    expect(next("Tejo")).toBe("brak");
    fireEvent.click(screen.getByRole("button", { name: "Warszawa" }));
    expect(next("Wisła")).toBe("17 gru, 14:00–15:00");
    cleanup();
    await openPanel(bookings);
    expect(next("Wisła")).toBe("18 gru, 10:00–11:00");
  });
});
