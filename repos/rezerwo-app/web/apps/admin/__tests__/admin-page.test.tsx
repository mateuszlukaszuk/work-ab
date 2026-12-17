import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getBookings, getRooms, type Booking, type Room } from "@rezerwo/api-client";
import { formatBookingRange } from "@rezerwo/date-utils";
import AdminPage from "../components/AdminPage";

vi.mock("@rezerwo/api-client", () => ({ getRooms: vi.fn(), getBookings: vi.fn() }));

const room = (id: string, name: string, office: string, overrides: Partial<Room> = {}): Room =>
  ({ id, name, office, capacity: 8, equipment: ["tablica", "ekran"], hourlyRateMinor: 8000, weeklyBookingCount: 0, ...overrides });
const booking = (id: string, startsAt: string, overrides: Partial<Booking> = {}): Booking => {
  const endsAt = new Date(Date.parse(startsAt) + 3600_000).toISOString();
  return { id, roomId: "1", roomName: "Wisła", office: "Warszawa", startsAt, endsAt, title: `Spotkanie ${id}`, attendees: 3, status: "confirmed", ...overrides };
};

const rooms = [
  room("1", "Wisła", "Warszawa"),
  room("2", "Odra", "Warszawa", { capacity: 4, equipment: null, hourlyRateMinor: 12050 }),
  room("3", "Narew", "Warszawa", { capacity: 2, equipment: [] }),
  room("7", "Tejo", "Lizbona", { capacity: 10 }),
];

async function openPanel(bookings: Booking[], roomList: Room[] = rooms) {
  vi.mocked(getRooms).mockResolvedValue(roomList);
  vi.mocked(getBookings).mockResolvedValue(bookings);
  render(<AdminPage />);
  await screen.findAllByText(roomList[0].name);
}

const roomsTable = () => within(screen.getAllByRole("table")[0]);
const bookingsTable = () => within(screen.getAllByRole("table")[1]);
const rowCells = (table: ReturnType<typeof within>, text: string) =>
  within(table.getByText(text).closest("tr")!).getAllByRole("cell");
const stat = (label: string) => screen.getByText(label).closest(".stat") as HTMLElement;

beforeEach(() => { vi.mocked(getRooms).mockReset(); vi.mocked(getBookings).mockReset(); });

describe("admin page chrome", () => {
  it("renders the header, the office switch and the intro for Warszawa", async () => {
    await openPanel([]);
    expect(screen.getByText("Office manager")).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Biuro" });
    expect(nav).toHaveClass("office-switch");
    const waw = within(nav).getByRole("button", { name: "Warszawa" });
    const lis = within(nav).getByRole("button", { name: "Lizbona" });
    expect(waw).toHaveAttribute("type", "button");
    expect(waw).toHaveClass("active");
    expect(waw).toHaveAttribute("aria-pressed", "true");
    expect(lis).not.toHaveClass("active");
    expect(lis.className).toBe("");
    expect(waw.className).toBe("active");
    expect(lis).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Panel office managera")).toHaveClass("eyebrow");
    expect(screen.getByRole("heading", { level: 1, name: "Panel administracyjny" })).toBeInTheDocument();
    expect(screen.getByText("Sale i rezerwacje biura w Warszawie.")).toHaveClass("muted");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("switches to Lizbona", async () => {
    await openPanel([]);
    fireEvent.click(screen.getByRole("button", { name: "Lizbona" }));
    const lis = screen.getByRole("button", { name: "Lizbona" });
    expect(lis).toHaveClass("active");
    expect(lis).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Warszawa" })).not.toHaveClass("active");
    expect(screen.getByText("Sale i rezerwacje biura w Lizbonie.")).toBeInTheDocument();
  });

  it("shows an alert when the data cannot be loaded", async () => {
    vi.mocked(getRooms).mockRejectedValue(new Error("boom"));
    vi.mocked(getBookings).mockResolvedValue([]);
    render(<AdminPage />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Nie udało się pobrać danych biura.");
    expect(alert).toHaveClass("alert");
  });
});

describe("admin page stats", () => {
  const bookings = [
    booking("a", "2099-05-01T10:00:00Z"),
    booking("b", "2099-05-02T10:00:00Z"),
    booking("c", "2099-05-03T10:00:00Z", { status: "cancelled" }),
    booking("d", "2099-05-04T10:00:00Z", { office: "Lizbona", roomId: "7" }),
  ];

  it("counts rooms, capacity and bookings of the selected office", async () => {
    await openPanel(bookings);
    expect(within(stat("Sale w biurze")).getByText("3")).toHaveClass("stat-value");
    expect(within(stat("Sale w biurze")).getByText("aktywne sale")).toHaveClass("stat-hint");
    expect(within(stat("Łączna pojemność")).getByText("14")).toBeInTheDocument();
    expect(within(stat("Łączna pojemność")).getByText("miejsc we wszystkich salach")).toBeInTheDocument();
    expect(within(stat("Rezerwacje")).getByText("2")).toBeInTheDocument();
    expect(within(stat("Rezerwacje")).getByText("potwierdzone, 1 anulowane")).toBeInTheDocument();
  });

  it("recomputes the stats and subtitles after switching the office", async () => {
    await openPanel(bookings);
    fireEvent.click(screen.getByRole("button", { name: "Lizbona" }));
    expect(within(stat("Sale w biurze")).getByText("1")).toBeInTheDocument();
    expect(within(stat("Łączna pojemność")).getByText("10")).toBeInTheDocument();
    expect(within(stat("Rezerwacje")).getByText("1")).toBeInTheDocument();
    expect(within(stat("Rezerwacje")).getByText("potwierdzone, 0 anulowane")).toBeInTheDocument();
    expect(screen.getByText("1 sal")).toBeInTheDocument();
    expect(screen.getByText("1 łącznie")).toBeInTheDocument();
  });

  it("shows the card titles and subtitles", async () => {
    await openPanel(bookings);
    expect(screen.getByRole("heading", { name: "Sale biura" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Rezerwacje biura" })).toBeInTheDocument();
    expect(screen.getByText("3 sal")).toBeInTheDocument();
    expect(screen.getByText("3 łącznie")).toBeInTheDocument();
  });
});

describe("rooms table", () => {
  it("renders room details and equipment", async () => {
    await openPanel([]);
    const [name, capacity, rate, equipment, next] = rowCells(roomsTable(), "Wisła");
    expect(name.querySelector(".cell-room")).not.toBeNull();
    expect(name.querySelector(".dot")).toHaveClass("dot-waw");
    expect(name.querySelector(".dot")).toHaveAttribute("aria-hidden", "true");
    expect(capacity).toHaveTextContent("8 os.");
    expect(rate).toHaveTextContent(/^80\s?zł\/h$/);
    expect(equipment.querySelector(".chips")).not.toBeNull();
    expect(within(equipment).getByText("tablica")).toHaveClass("badge");
    expect(within(equipment).getByText("ekran")).toHaveClass("badge-neutral");
    expect(within(equipment).queryByText("brak")).not.toBeInTheDocument();
    expect(next).toHaveTextContent("brak");
  });

  it("formats the hourly rate with minor units", async () => {
    await openPanel([]);
    expect(rowCells(roomsTable(), "Odra")[2]).toHaveTextContent(/^120,5\s?zł\/h$/);
  });

  it("shows brak for missing or empty equipment", async () => {
    await openPanel([]);
    for (const name of ["Odra", "Narew"]) {
      const equipment = rowCells(roomsTable(), name)[3];
      expect(equipment).toHaveTextContent(/^brak$/);
      expect(within(equipment).getByText("brak")).toHaveClass("muted");
      expect(equipment.querySelector(".chips")).toBeNull();
    }
  });

  it("uses the Lisbon colour for Lizbona rooms", async () => {
    await openPanel([]);
    fireEvent.click(screen.getByRole("button", { name: "Lizbona" }));
    const cell = rowCells(roomsTable(), "Tejo")[0];
    expect(cell.querySelector(".dot")).toHaveClass("dot-lis");
    expect(cell.querySelector(".dot")).not.toHaveClass("dot-waw");
  });

  it("shows an empty state when the office has no rooms", async () => {
    await openPanel([], [room("1", "Wisła", "Warszawa")]);
    fireEvent.click(screen.getByRole("button", { name: "Lizbona" }));
    expect(screen.getByText("Brak sal w tym biurze.")).toHaveClass("empty");
    expect(screen.queryByText("Wisła")).not.toBeInTheDocument();
  });

  it("does not show the empty state when rooms exist", async () => {
    await openPanel([]);
    expect(screen.queryByText("Brak sal w tym biurze.")).not.toBeInTheDocument();
  });
});

describe("bookings table", () => {
  const bookings = [
    booking("late", "2099-05-03T10:00:00Z", { title: "Retro", attendees: 5, roomName: "Odra" }),
    booking("early", "2099-05-01T10:00:00Z", { title: "Planning", attendees: 7 }),
    booking("gone", "2099-05-02T10:00:00Z", { title: "Odwołane", status: "cancelled" }),
    booking("other", "2099-05-01T09:00:00Z", { title: "Lizbona sync", office: "Lizbona" }),
  ];

  it("has the expected column headers", async () => {
    await openPanel(bookings);
    expect(bookingsTable().getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Spotkanie", "Sala", "Termin", "Status"]);
  });

  it("lists only the office bookings sorted by start", async () => {
    await openPanel(bookings);
    const rows = within(screen.getAllByRole("table")[1]).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell")[0].querySelector("strong")!.textContent)).toEqual(["Planning", "Odwołane", "Retro"]);
    expect(screen.queryByText("Lizbona sync")).not.toBeInTheDocument();
  });

  it("renders title, attendees, room and time slot", async () => {
    await openPanel(bookings);
    const [meeting, roomCell, term] = rowCells(bookingsTable(), "Planning");
    expect(within(meeting).getByText("Planning")).toHaveClass("cell-title");
    expect(within(meeting).getByText("7 os.")).toHaveClass("muted", "cell-sub");
    expect(roomCell).toHaveTextContent("Wisła");
    const day = new Date("2099-05-01T10:00:00Z").toLocaleDateString("pl-PL", { day: "numeric", month: "short" });
    expect(term.querySelector(".cell-title")).toHaveTextContent(day);
    const range = formatBookingRange("2099-05-01T10:00:00Z", "2099-05-01T11:00:00Z");
    expect(term.querySelector(".cell-sub")).toHaveTextContent(range);
    expect(term.querySelector(".cell-sub")).toHaveClass("muted");
  });

  it("labels confirmed and cancelled bookings", async () => {
    await openPanel(bookings);
    const confirmed = rowCells(bookingsTable(), "Planning")[3];
    const cancelled = rowCells(bookingsTable(), "Odwołane")[3];
    expect(within(confirmed).getByText("Potwierdzona")).toHaveClass("badge-success");
    expect(confirmed).not.toHaveTextContent("Anulowana");
    expect(within(cancelled).getByText("Anulowana")).toHaveClass("badge-neutral");
    expect(cancelled).not.toHaveTextContent("Potwierdzona");
  });

  it("shows an empty state when the office has no bookings", async () => {
    await openPanel([booking("x", "2099-05-01T10:00:00Z", { office: "Lizbona" })]);
    expect(screen.getByText("Brak rezerwacji w tym biurze.")).toHaveClass("empty");
  });

  it("does not show the empty state when bookings exist", async () => {
    await openPanel(bookings);
    expect(screen.queryByText("Brak rezerwacji w tym biurze.")).not.toBeInTheDocument();
  });
});
