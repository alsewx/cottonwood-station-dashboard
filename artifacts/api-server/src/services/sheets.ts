const SHEETS_CSV_URL =
  "https://docs.google.com/spreadsheets/d/1-L4JnFdWFw9Niwy32BlVeBbd_wxUi7Y26hoz1yVPd8Q/export?format=csv";

const REFRESH_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes

export interface WeatherReading {
  time: string;
  location: string;
  temperature: number | null;
  pressure: number | null;
  conditions: string | null;
  precipitation: number | null;
  dewPoint: number | null;
  humidity: number | null;
  windSpeed: number | null;
  windDirection: number | null;
}

export interface DataStatus {
  lastFetchAt: string | null;
  lastFetchOk: boolean;
  rowCount: number;
  source: "google_sheets" | "local_fallback";
  fetchError: string | null;
  nextRefreshIn: number;
}

let _data: WeatherReading[] = [];
let _lastFetchAt: string | null = null;
let _lastFetchOk = false;
let _lastFetchTime = 0;
let _fetchError: string | null = null;
let _source: "google_sheets" | "local_fallback" = "local_fallback";
let _fetching = false;

function parseNum(val: string): number | null {
  if (!val || val.trim() === "" || val.trim().toUpperCase() === "N/A") return null;
  const n = parseFloat(val.trim());
  return isNaN(n) ? null : n;
}

function parseRow(headers: string[], cols: string[]): WeatherReading | null {
  const get = (name: string) => cols[headers.indexOf(name)]?.trim() ?? "";

  const timeRaw = get("Time");
  if (!timeRaw) return null;

  // Normalise to ISO-8601 with a T separator
  const time = timeRaw.replace(" ", "T");

  return {
    time,
    location:      get("Location") || "Cottonwood",
    temperature:   parseNum(get("Tempature (F)")),
    pressure:      parseNum(get("Pressure (mb)")),
    conditions:    get("Conditions") || null,
    precipitation: parseNum(get("Precipitation (1 HR)")),
    dewPoint:      parseNum(get("Dew Point")),
    humidity:      parseNum(get("Humidity (%)")),
    windSpeed:     parseNum(get("Wind Speed (MPH)")),
    windDirection: parseNum(get("Wind Direction (Degrees)")),
  };
}

function parseCsv(text: string): WeatherReading[] {
  const lines = text.split(/\r?\n/).filter(l => l.trim() !== "");
  if (lines.length < 2) return [];

  const headers = lines[0].split(",").map(h => h.trim());
  const rows: WeatherReading[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",");
    const row = parseRow(headers, cols);
    if (row) rows.push(row);
  }

  return rows;
}

async function fetchFromSheets(): Promise<void> {
  if (_fetching) return;
  _fetching = true;
  console.log("[sheets] Fetching live CSV from Google Sheets…");
  try {
    const res = await fetch(SHEETS_CSV_URL, {
      headers: { "Cache-Control": "no-cache, no-store" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
    const text = await res.text();
    if (text.trim().startsWith("<!DOCTYPE")) {
      throw new Error("Got HTML instead of CSV — sheet may not be publicly shared");
    }
    const rows = parseCsv(text);
    if (rows.length === 0) throw new Error("CSV parsed to 0 rows");

    _data = rows;
    _lastFetchOk = true;
    _lastFetchAt = new Date().toISOString();
    _lastFetchTime = Date.now();
    _fetchError = null;
    _source = "google_sheets";
    console.log(`[sheets] Loaded ${rows.length} rows. Latest: ${rows[rows.length - 1]?.time}`);
  } catch (err) {
    _lastFetchOk = false;
    _fetchError = String(err instanceof Error ? err.message : err);
    console.error("[sheets] Fetch failed:", _fetchError);
    // Keep stale data if we have it — don't wipe _data
  } finally {
    _fetching = false;
  }
}

// Kick off first fetch immediately, then schedule refresh every 2 min
fetchFromSheets().catch(console.error);
setInterval(() => fetchFromSheets().catch(console.error), REFRESH_INTERVAL_MS);

export function getData(): WeatherReading[] {
  return _data;
}

export function getDataStatus(): DataStatus {
  const nextRefreshIn = _lastFetchTime > 0
    ? Math.max(0, Math.round((REFRESH_INTERVAL_MS - (Date.now() - _lastFetchTime)) / 1000))
    : 0;
  return {
    lastFetchAt:    _lastFetchAt,
    lastFetchOk:    _lastFetchOk,
    rowCount:       _data.length,
    source:         _source,
    fetchError:     _fetchError,
    nextRefreshIn,
  };
}

export function forceRefresh(): Promise<void> {
  _lastFetchTime = 0; // reset so interval can fire again cleanly
  return fetchFromSheets();
}
