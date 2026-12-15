# REZ-101: Wpływ zmiany początku tygodnia — mapa zależności

Analiza bez zmian w kodzie. Stan: gałąź `rez-101-week-policy`, plany `.plans/REZ-101.md` i `.plans/REZ-101-changes.md` w wersji roboczej.

Podział w tabelach:

- **Ustalenie** — potwierdzone w kodzie źródłowym (podany wiersz). Fragmenty kluczowe dla wniosków sprawdziłem ręcznie po raportach sugagentów.
- **Przypuszczenie** — wniosek bez pełnego potwierdzenia. Przy każdym podano, czego brakuje.

Ścieżki są względem katalogu danego repozytorium (`repos/<repo>/`).

## Na czym polega zmiana

| | Dotychczas w kodzie i definicjach | Po REZ-101 (plan, sekcja „Reguła tygodnia”) |
|---|---|---|
| Początek tygodnia | poniedziałek 00:00 czasu biura (lub sama data poniedziałku) | poniedziałek 06:00 czasu biura |
| Koniec tygodnia | kolejny poniedziałek 00:00, wyłączony | kolejny poniedziałek 06:00, wyłączony |
| Źródło | `rezerwo-reports/definicje.md` l. 7, 11 | plan REZ-101 cytujący OpenWiki `workshop`, `openwiki/week-policy.md`, sekcja `finance-week`. Strony wiki nie czytałem w tym zadaniu. |
| Nazwa pola | `bookings_in_week` (`definicje.md` l. 23, `raport_tygodniowy.py` JSON) | `weekly_booking_count` (plan l. 5) |

Tydzień 23–30 marca 2026 (zmiana czasu 29 marca; przesunięcia z reguł UE, wyliczone ręcznie, nie uruchamiałem kodu):

| Biuro | Początek (UTC) | Koniec (UTC) | Długość |
|---|---|---|---|
| Warszawa (`Europe/Warsaw`) | 2026-03-23 05:00 (CET, +1) | 2026-03-30 04:00 (CEST, +2) | 167 h |
| Lizbona (`Europe/Lisbon`) | 2026-03-23 06:00 (+0) | 2026-03-30 05:00 (+1) | 167 h |

Chwila między 05:00 a 06:00 UTC w poniedziałek 23 marca należy w Warszawie do nowego tygodnia, a w Lizbonie do poprzedniego.

### Kiedy 06:00 zamiast 00:00 w ogóle zmienia wynik

Walidacja `BookingService` (godziny otwarcia 08:00–20:00 czasu biura, zasada z `context/foundation/zlote-reguly.md`) uniemożliwia utworzenie przez API rezerwacji w poniedziałek 00:00–06:00. Wynik zmienia się więc tylko w dwóch sytuacjach:

1. **Bieżący czas** wypada w poniedziałek 00:00–05:59 czasu biura. Reguła 06:00 każe wtedy liczyć poprzedni tydzień, reguła 00:00 już nowy.
2. **Dane spoza walidacji** (wstawione wprost do SQLite: seed, testy, import) z początkiem w poniedziałek 00:00–05:59.

To przypisanie wynika z logiki kodu i planu (przypuszczenie co do danych produkcyjnych: nie czytałem żadnej bazy).

---

## 1. `rezerwo-app`

Dziś żaden kod produkcyjny nie liczy rezerwacji w tygodniu na potrzeby `GET /rooms`. Cztery symbole związane z tygodniem (`OccupancyWindow`, `OccupancyCacheKey`, `BookingExportKey`, `occupancyCaption`) nie mają użyć w kodzie produkcyjnym (grep po `api/` i `web/`). `OccupancyWindow` jest używany tylko w teście.

### Ustalenia

| Plik | Symbol | Skutek zmiany |
|---|---|---|
| `api/src/Rezerwo.Api/Rooms/RoomsController.cs` | `RoomsController.List` (l. 14–44) | **Jedyne miejsce zmiany REZ-101.** Dziś zapytanie filtruje po biurze i `is_active=1` (l. 20–24), filtr wyposażenia jest w pamięci z `OrdinalIgnoreCase` (l. 31–34), jedyne `new Room(...)` w l. 35–43. Nie pobiera strefy biura ani rezerwacji, konstruktor to `RoomsController(Db db)` (bez `TimeProvider`). Granice tygodnia będą zależeć od poniedziałku 06:00 → 06:00 liczonego osobno dla każdej strefy. |
| `api/src/Rezerwo.Api/Rooms/RoomsController.cs` | `RoomsController.Availability` (l. 46–75) | Liczy **dzień** (`FinanceWeek.LocalDay` l. 61, `FollowingMidnightUtc` l. 62), nie tydzień. Plan zakazuje zmian. Dodanie pola do `List` nie zmienia jej wyniku. |
| `api/src/Rezerwo.Api/Rooms/RoomsController.cs` | atrybuty klasy (l. 10) | Brak `[Authorize]` (pozostałe kontrolery admina, rezerwacji, billingu i maintenance go mają). Nowe pole zobaczy więc każdy wywołujący `GET /rooms`. To skutek dodania pola, nie reguły tygodnia. Reguła dostępu do liczników z REZ-100 jest sprawą do decyzji, patrz „Decyzje”. |
| `api/src/Rezerwo.Api/Rooms/RoomModels.cs` | `Room` (l. 3–11) | Pozycyjny rekord, nazwy właściwości w snake_case. Nowy parametr musi nazywać się dokładnie `weekly_booking_count`. Zmienia JSON tylko z `List`. `RoomRequest` (admin, `Create` zwraca `{ id }`) bez zmian. |
| `api/src/Rezerwo.Api/Rooms/OccupancyWindow.cs` | `OccupancyWindow.ForOffice` (l. 5–12) | Tydzień od poniedziałku 00:00 czasu biura, `AddDays(7)`, osobna konwersja każdej granicy. Nie używany w produkcji. **Nie przejdzie sam na 06:00.** Użycie go w REZ-101 dałoby granice niezgodne z planem. |
| `api/tests/Rezerwo.Api.Tests/OccupancyWindowTests.cs` | `Office_local_midnight_rotates_the_bucket` (l. 13–16) | Przypina rotację tygodnia o lokalnej północy (`2026-12-13T23:00:00Z`). Przy samym REZ-101 pozostaje zielony. Padnie, jeśli ktoś przestawi `OccupancyWindow` na 06:00. |
| `api/src/Rezerwo.Api/Maintenance/OccupancyCacheKey.cs` | `OccupancyCacheKey.ForOffice` (l. 5–11) | Klucz `rooms:{officeId}:occupancy:{data poniedziałku}` z daty lokalnej, bez godziny. Nieużywany. Wywołany z bieżącą datą w poniedziałek 00:00–05:59 wskazałby nowy tydzień. |
| `api/src/Rezerwo.Api/Billing/BookingExportKey.cs` | `BookingExportKey.Build` (l. 9–10) | Klucz `{biuro}/{rok ISO}/P{tydzień ISO}` z daty lokalnej (tydzień ISO od poniedziałku 00:00). Nieużywany. Rozjazd z 06:00 tylko dla danych z pon 00:00–05:59. |
| `api/src/Rezerwo.Api/Bookings/RecurrenceSlot.cs` | `NextWeeklyOccurrence` (l. 5) | `AddDays(7)` na `DateOnly`. Nie zależy od początku tygodnia. Bez wpływu. |
| `api/src/Rezerwo.Api/Infrastructure/SqliteExtensions.cs` | `SeedAsync` (l. 122–148) | Seed dodaje 20 potwierdzonych rezerwacji: dni `now.Date + 1…5`, godziny 9, 11, 13, 15 UTC, sale 1–5 po 4 (`roomId = i % 5 + 1`). Wynik zależy od zegara w chwili startu hosta. Przy domyślnym `Clock` (2026-12-01, wtorek) to 2–6 grudnia: w tygodniu 30.11–07.12 przy obu regułach, więc sale 1–5 mają po 4, reszta 0. Seed nie ma rezerwacji w poniedziałek 00:00–05:59, więc zmiana reguły nie zmienia jego wyniku. Dokładne liczniki w testach REZ-101 muszą go uwzględniać. |
| `api/src/Rezerwo.Api/Program.cs` | start hosta (l. 30–35) | `SeedAsync` woła się raz, przy starcie, z `TimeProvider` z DI (czyli z `ApiFactory.Clock`). Późniejsza zmiana zegara nie przesuwa danych seeda. |
| `api/tests/Rezerwo.Api.Tests/ApiFactory.cs` | `ApiFactory.Clock` (l. 16–18, 26–27) | `FakeTimeProvider` startuje z 2026-12-01T09:00Z, baza SQLite jest plikiem tymczasowym na instancję (l. 11–14). Plan wymaga marca 2026, czyli cofnięcia zegara względem domyślnego. |
| `api/tests/Rezerwo.Api.Tests/HttpSmokeTests.cs` | testy `GET /rooms` (l. 16–21, 36–40) | Czytają `name` i `id` jako `JsonElement`. Dodanie pola jest addytywne. Test zawiedzie tylko wtedy, gdy nowe zapytanie zwróci błąd. |
| `api/tests/Rezerwo.Api.Tests/BookingRulesTests.cs`, `BookingAccessTests.cs` | — | Tworzą rezerwacje przez POST w grudniu 2026. Nie czytają `GET /rooms`. Bez wpływu. |
| `web/apps/admin/components/occupancy-caption.ts` | `occupancyCaption` (l. 7–13) | Podpis zakresu tygodnia: poniedziałek (`T00:00:00Z`) do niedzieli, z samej daty. Nieużywany (jedyny plik z tym symbolem w `web/`). Rozjazd z licznikiem tylko w pon 00:00–05:59. |
| `web/packages/api-client/src/index.ts` | `ApiRoom`, `mapRoom` (l. 48, 51–53) | Nie zna `weekly_booking_count`, więc go ignoruje. Nowe pole nic nie psuje. `index.test.ts` używa zamockowanej odpowiedzi i pozostaje zielony. Wyświetlenie licznika jest poza zakresem REZ-101. |

Sprawdzone i bez wpływu: `Billing/BillingService.cs` (rozliczenie miesięczne i półgodzinne kubełki cenowe), `Maintenance/AuditRetention.cs` (okno kroczące 28 dni), `BookingService`, `PricingService`, `AccessService`, `AdminRoomsController`, migracje `api/db/migrations`, `web/packages/date-utils`, komponenty `BookingPage` i `AdminPage`.

### Przypuszczenia

| Temat | Przypuszczenie | Czego brakuje |
|---|---|---|
| `FinanceWeek.Bounds(DateOnly, TimeZoneInfo)` w `Rezerwo.Finance.Weeks.dll` | Semantyka nieznana: plan mówi „nie zakładaj bez sprawdzenia ciała metody”. Nie wiadomo, czy to 00:00, czy 06:00, ani czy zwraca czas lokalny, czy UTC. | Odczyt definicji przez LSP z `AGENTS.md` (uruchamiany dopiero na prośbę uczestnika). |
| Typy zwracane `LocalDay` i `FollowingMidnightUtc` | `DateOnly` i `DateTimeOffset` — tak twierdzi plan. Kod kontrolera tylko je woła (l. 61–62). | Kompilacja lub LSP. |
| Cofanie zegara w testach | Plan używa `AdjustTime`. W repo nie ma takiego wywołania ani definicji (`grep AdjustTime` w `*.cs` bez trafień), nie wiem, czy metoda istnieje w używanej wersji `FakeTimeProvider`. `SetUtcNow` zapewne nie pozwala cofać czasu. | Źródła lub dokumentacja pakietu `Microsoft.Extensions.TimeProvider.Testing`, której nie mam lokalnie. |
| Format zapisu `DateTime` w SQLite | Porównanie `starts_at_utc < @end` jest tekstowe. Dane z testów wstawione jako ciągi z `T`/`Z` mogą rozjechać się z formatem `DateTime` zapisywanym przez `BookingService` (plan każe użyć tego samego formatu). | Uruchomienie testu lub źródła `Microsoft.Data.Sqlite`. |
| Serializacja nazwy pola | W `Program.cs` nie znaleziono własnej polityki nazw JSON, więc domyślnie snake_case z nazw właściwości powinien się zachować. | Test JSON z REZ-101. |
| Cache | Wymaganie z REZ-100 „stan nie starszy niż minuta” sugeruje przyszłe cache’owanie. Klucz w stylu `OccupancyCacheKey` dałby w poniedziałek 00:00–05:59 zły kubełek. | Decyzja produktowa, brak kodu. |
| Kryterium „uwzględnij rezerwacje anulowane” (plan l. 36) | Prawdopodobnie znaczy „przetestuj, że anulowane nie są liczone” (plan l. 12 liczy tylko potwierdzone; `definicje.md` l. 14 wyklucza anulowane). | Potwierdzenie właściciela zadania. |

---

## 2. `rezerwo-e2e`

Projekt `api` w `playwright.config.ts` istnieje tylko, gdy ustawiono `REZERWO_API_URL` (l. 6 i 23–25). Pozostałe projekty (`booking`, `admin`) działają na danych przykładowych (tryb mock). Żaden plik z `tests/fixtures/` ani `tests/support/` nie jest importowany przez specyfikacje (grep po nazwach w całym repo: tylko `ledgerBucket` w swoim pliku).

### Ustalenia

| Plik | Symbol | Skutek zmiany |
|---|---|---|
| `tests/api-rooms.spec.ts` | test `GET /rooms zwraca uzgodniony zestaw pól sali` (l. 3–24, asercja l. 14–22) | `toEqual` na **dokładnym** zestawie 7 posortowanych kluczy. Po REZ-101 odpowiedź ma 8 kluczy (`weekly_booking_count`), więc test **nie przejdzie**, jeśli zostanie uruchomiony z `REZERWO_API_URL`. Skutek nowego pola, nie godziny 06:00. Nie sprawdza wartości liczników, dat ani stref. Bez zmiennej jest pomijany, więc regresja będzie niewidoczna. |
| `README.md` | opis kontraktu (wiersz o „exact field set of GET /rooms”, ok. l. 44) | Opis dokładnego zestawu pól będzie nieaktualny. |
| `tests/fixtures/occupancy-response.ts` | `occupancyAt`, `occupancyResponse` | Dane graniczne dla reguły 00:00: `now` = 2026-12-13T23:00:00Z (pon 00:00 w Warszawie), `bookings_in_week: 1`, rezerwacje 22:59:59Z i 23:00:00Z. Przy regule 06:00 obie wpadają do tygodnia 07.12 (koniec 2026-12-14T05:00Z), więc wynik byłby 2. Pole nazywa się `bookings_in_week`. Plik nieużywany, więc dziś nic nie pada. |
| `tests/fixtures/admin-kpi.json` | `nextGroupAt` (`2027-01-04T00:00:00+01:00`) | Kolejna grupa tygodniowa zaczyna się o północy. Wg reguły 06:00 byłoby `2027-01-04T06:00:00+01:00`. Etykiety (`2026-P52`, `2026-P53`, `2027-P01`) i `selectedGroup` się nie zmieniają. Plik nieużywany. |
| `tests/support/booking-summary.ts` | `ledgerBucket` (l. 1–6) | Kubełek = data poniedziałku z samej daty (południe UTC, bez strefy i godziny). Dla poniedziałku przed 06:00 wskaże nowy tydzień zamiast poprzedniego, a przy granicach DST nie ma jak jej użyć do oczekiwań REZ-101. Nieużywana. |
| `tests/fixtures/dashboard-calendar.ts` | `dashboardCalendar` | `firstDayOfWeek: 1` zgodne co do dnia. `endDateInclusive: true` stoi w sprzeczności z regułą „koniec wyłączony”, jeśli miałoby opisywać tydzień finansowy. Nieużywana. |
| `tests/fixtures/finance-csv.ts` | `financeCsv` | Kubełek z datą poniedziałku, bez godzin. Środek tygodnia daje ten sam wynik przy obu regułach. Nieużywana. |
| `tests/fixtures/recurring-booking.ts` | `weeklySeries` | Co 7 dni. Bez wpływu. |
| `tests/booking.spec.ts`, `tests/admin-rooms.spec.ts` | — | UI w trybie mock: nagłówki, formularze, stawki. Nie dotykają tygodni ani `GET /rooms` z API. Bez wpływu. |

### Przypuszczenia

- Fikstury `occupancy-response.ts`, `admin-kpi.json` i `booking-summary.ts` wyglądają na przygotowane pod przyszły test licznika i panelu managera. Jeśli zostaną podłączone bez zmian, utrwalą regułę 00:00 i będą sprzeczne z REZ-101. Intencji nie potwierdza żaden komentarz w kodzie.
- Czy CI warsztatu uruchamia projekt `api` z `REZERWO_API_URL`: nie sprawdzałem workflow, w repo e2e go nie ma. Od tego zależy, czy `api-rooms.spec.ts` zostanie kiedykolwiek uruchomiony przeciw nowemu API.
- Uruchomienie frontu z `NEXT_PUBLIC_API_MODE=api` przepuściłoby nowe pole przez `mapRoom`, który go ignoruje. Zakładam, że UI go nie renderuje, ale testów trybu `api` w e2e nie ma.

---

## 3. `rezerwo-reports`

Nic z `exports/` ani `sql/` nie jest wywoływane z `raport_tygodniowy.py`. `partition_key` jest wołany tylko w teście. Pliki `sql/*.sql` nie są ładowane przez żaden kod w repo.

### Ustalenia

| Plik | Symbol | Skutek zmiany |
|---|---|---|
| `definicje.md` | sekcje `Week` (l. 5–7), `Bookings in a week` (l. 9–15), `Field name in other systems` (l. 21–23), zdanie w l. 3 | Definiuje tydzień od poniedziałku **00:00** i wymaga identycznych wyników w innych systemach oraz nazwy pola **`bookings_in_week`**. Reguła 06:00 i `weekly_booking_count` są z tym sprzeczne. Reguły zliczania (start, nie `created_at`; tylko potwierdzone) są zgodne z REZ-101. |
| `raport_tygodniowy.py` | `_week_bounds` (l. 20–25) | `time.min` w obu `datetime.combine` (l. 22, 24) → granice 00:00. Każda granica jest konwertowana osobno przez `ZoneInfo`, więc DST jest obsłużony. Porównanie `start <= booking < end` (l. 65) jest już półotwarte. Zmiana na 06:00 to `time(6, 0)` w tych dwóch miejscach. |
| `raport_tygodniowy.py` | `rows_for_report`, l. 63 | `local_day = requested_day or now_utc.astimezone(zone).date()` bierze samą datę. W poniedziałek 00:00–05:59 lokalnie wybiera nowy tydzień, a reguła 06:00 wymaga poprzedniego. **Sama zmiana `_week_bounds` tego nie naprawi.** |
| `raport_tygodniowy.py` | `--tydzien` (l. 28–34, 87–93) | Przyjmuje datę i wskazuje poniedziałek tygodnia. Semantyka się nie zmienia. |
| `raport_tygodniowy.py` | `rows_as_json` (l. 72) | Klucz `bookings_in_week`, w API będzie `weekly_booking_count`. Konsumenci łączący oba źródła muszą mapować. |
| `README.md` | l. 16 | Zdanie „Without `--tydzien`, the date is today's local date” przestaje być prawdziwe przed poniedziałkiem 06:00. |
| `exports/finance_partition.py` | `partition_key`, `_EPOCH` | Partycja = `(dzień − 2025-01-06) // 7` z samej daty, bez strefy i godziny. Dla instantów z pon 00:00–05:59 da nowy okres zamiast poprzedniego. |
| `exports/rolling_activity.py`, `sql/data_freshness.sql` | `last_week_activity`, `seen_last_week` | Okna kroczące 7 dni od „teraz”. Bez wpływu. |
| `sql/manager_digest.sql` | CTE `cutoff`, `booking_day_local` (l. 1–8) | Tydzień jako 7 dat lokalnych od poniedziałku. Granica dobowa, więc pon 00:00–05:59 wpada do nowego tygodnia, a `:local_today` w poniedziałek przed 06:00 wskazuje zły tydzień. |
| `sql/room_history.sql` | `strftime('%Y-P%W', booking_day_local)` (l. 3) | `%W` to tydzień od poniedziałku wg dat (nie ISO), granica dobowa. Bez danych godzinowych nie da się go przesunąć na 06:00. |
| `sql/office_utilization.sql` | `date_trunc('week', starts_at_utc AT TIME ZONE office_time_zone)::date` (l. 3) | Obcina do poniedziałku 00:00 lokalnie. Składnia PostgreSQL, niezgodna z `AGENTS.md` repo (tylko schemat SQLite aplikacji). |

### Testy `tests/test_raport.py` — wyniki przy regule 06:00 (wyliczone z kodu, bez uruchamiania)

| Test | Wynik | Uzasadnienie |
|---|---|---|
| `test_boundary_and_dst_week_end_are_local_boundaries` (l. 65–75) | **pada** | Część grudniowa: tydzień 07.12 kończy się 2026-12-14T05:00Z, więc rezerwacje 22:59:59Z i 23:00:00Z (13.12) są w środku: wynik 2, asercja oczekuje 1 (l. 70). Część marcowa (l. 73–75): tydzień 23.03 to 05:00Z → 2026-03-30T04:00Z, rezerwacje 29.03 21:59:59Z i 22:00:00Z są w środku: też 2 zamiast 1. |
| `test_report_shows_new_week_at_0030_on_monday_office_time` (l. 43–54) | **pada przy poprawnej wdrożonej regule**, przechodzi przy naiwnej zmianie samego `_week_bounds` | Asercja l. 53 daje 1 przy obu regułach. Dla l. 54 (`now` = pon 00:30 lokalnie) reguła 06:00 wskazuje poprzedni tydzień i wynik to 1, a asercja oczekuje 2. Przy zmianie tylko `_week_bounds` `local_day` nadal jest poniedziałkiem i wynik pozostaje 2. Nazwa testu i komentarz l. 52 przestają odpowiadać regule. |
| `test_report_uses_starts_not_created_at`, `test_json_export_uses_bookings_in_week`, `test_cancelled_booking_is_not_counted…`, `test_report_without_active_rooms_prints_headers` | przechodzą | Rezerwacje w środku tygodnia lub poza granicami. |
| `tests/test_export_contract.py::test_first_batch_after_holiday_rotates_partition` | przechodzi | Podaje tylko daty (2025-01-12 i 2025-01-13). Nie pokrywa godziny, więc nie wykryje rozjazdu 06:00. |

### Przypuszczenia

- Tabele `room_occupancy_day`, `booking_fact`, `room_source` i kolumny `booking_day_local`, `office_time_zone` nie występują w migracjach `rezerwo-app` ani w kodzie. Pochodzą zapewne z hurtowni lub widoków spoza tego repo. Nie da się ustalić, jak przypisują rezerwację do dnia ani czy mają godzinę, więc skutku reguły 06:00 dla `manager_digest.sql` i `room_history.sql` nie da się w pełni ocenić.
- Zakładam, że pliki SQL uruchamia zewnętrzne narzędzie (BI/hurtownia). W repo nie ma tego śladu.
- Zewnętrzni wywołujący `partition_key` zapewne podają datę lokalną. W repo ich nie ma.
- `room_history.sql` rozbija tydzień na przełomie roku (`%W` daje tydzień 00). Nie sprawdzałem danych, więc to tylko wniosek z semantyki `%W`.

---

## Decyzje i ryzyka

1. **Konflikt definicji (ustalenie).** Plan REZ-101 (z OpenWiki) mówi 06:00, a `rezerwo-reports/definicje.md` mówi 00:00 i wymaga identycznych wyników w innych systemach. Potrzebna decyzja właściciela produktu, która definicja obowiązuje dla „rezerwacji w tygodniu”. Jeśli 06:00 ma obowiązywać w raportach, zmienią się: `definicje.md`, `_week_bounds`, wybór `local_day` (l. 63), dwa testy w `test_raport.py`, `README.md` l. 16 i co najmniej `manager_digest.sql`.
2. **Nazwa pola (ustalenie).** `bookings_in_week` w `definicje.md` i raporcie, `weekly_booking_count` w planie.
3. **Test kontraktu e2e (ustalenie).** `rezerwo-e2e/tests/api-rooms.spec.ts` nie przejdzie po dodaniu pola, o ile projekt `api` jest uruchamiany. Zmiana w e2e jest poza zakresem planu („nie zmieniaj innych plików”), więc kontrakt trzeba uzgodnić osobno.
4. **Okno poniedziałek 00:00–05:59 (ustalenie).** Jedyny moment, w którym reguła 06:00 zmienia wynik dla danych z API. Licznik pokaże wtedy poprzedni tydzień, a raport, `OccupancyWindow`, `occupancyCaption`, klucze cache, partycje i SQL — nowy.
5. **Seed w testach API (ustalenie).** `SeedAsync` ustawia rezerwacje względem zegara z chwili startu hosta. Dokładne liczniki w `WeeklyRoomCountTests` zależą od tego, czy zegar zostanie przestawiony przed pierwszym `CreateClient()`, czy po.
6. **Dostęp (ustalenie, poza regułą tygodnia).** `GET /rooms` nie ma `[Authorize]`, a plan dodaje liczniki rezerwacji właśnie tam. Czy zgadza się to z regułą dostępu do liczników z REZ-100, trzeba potwierdzić. W tej analizie nie czytałem REZ-100.
7. **Nie podłączać istniejących symboli tygodnia do REZ-101 (ustalenie).** `OccupancyWindow`, `OccupancyCacheKey`, `BookingExportKey`, `occupancyCaption` i `ledgerBucket` kodują 00:00 lub tylko datę. Użycie ich zamiast nowej logiki da złe granice.

## Metoda i ograniczenia

- Każde repozytorium przeanalizował osobny sugagent tylko do odczytu. Ich raporty porównałem z poprzednią wersją tego pliku. Rozbieżności i kluczowe wiersze sprawdziłem ręcznie w kodzie: `raport_tygodniowy.py`, `test_raport.py`, `RoomsController.cs`, `OccupancyWindow.cs`, `RoomModels.cs`, `ApiFactory.cs`, `Program.cs`, `SqliteExtensions.cs`, `occupancy-caption.ts`, `api-rooms.spec.ts`, `definicje.md` oraz użycia symboli.
- Nie uruchamiałem testów, Dockera ani LSP. Nie czytałem binariów i nie dekompilowałem `Rezerwo.Finance.Weeks.dll`.
- Nie czytałem w tym zadaniu strony OpenWiki. Regułę tygodnia biorę z planu, który ją cytuje.
- Nie czytałem `.env`, `*.db` ani `backup/`.
- Nie czytałem REZ-100 w tej analizie. Odwołania do jego wymagań pochodzą z `definicje.md` i z poprzedniej wersji roboczej tego pliku, więc traktuj je jako niezweryfikowane.
