import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const LAT = 31.05;
const LON = -85.30;
const TIMEZONE = "America/Chicago";
const CACHE_PATH = path.join(__dirname, "../data/atmospheric.json");
const BASE_URL = "https://historical-forecast-api.open-meteo.com/v1/forecast";

const HOURLY_PARAMS = [
  "cape", "convective_inhibition", "dewpoint_2m",
  "wind_speed_1000hPa", "wind_direction_1000hPa",
  "wind_speed_925hPa",  "wind_direction_925hPa",
  "wind_speed_850hPa",  "wind_direction_850hPa",
  "wind_speed_700hPa",  "wind_direction_700hPa",
  "wind_speed_500hPa",  "wind_direction_500hPa",
].join(",");

export interface AtmosphericRecord {
  time: string;
  cape: number | null;
  cin: number | null;
  dewPointC: number | null;
  ws1000: number | null; wd1000: number | null;
  ws925:  number | null; wd925:  number | null;
  ws850:  number | null; wd850:  number | null;
  ws700:  number | null; wd700:  number | null;
  ws500:  number | null; wd500:  number | null;
  shear0_6km: number | null;
  srh0_3km:   number | null;
  stormRisk:  number;
}

// Standard pressure-level heights AGL (m) for Cottonwood, AL (~75m elev)
const LEVEL_HEIGHTS: Record<string, number> = {
  "1000": 110, "925": 800, "850": 1550, "700": 3100, "500": 5600,
};

function windToUV(speedMph: number, dirDeg: number): [number, number] {
  const spd = speedMph * 0.44704;
  const rad = (270 - dirDeg) * Math.PI / 180;
  return [spd * Math.cos(rad), spd * Math.sin(rad)];
}

function computeShear0_6km(
  ws1000: number, wd1000: number,
  ws500: number,  wd500: number
): number {
  const [u0, v0] = windToUV(ws1000, wd1000);
  const [u6, v6] = windToUV(ws500, wd500);
  const shearMs = Math.sqrt((u6 - u0) ** 2 + (v6 - v0) ** 2);
  return Math.round(shearMs * 2.23694 * 10) / 10;
}

function computeSRH0_3km(
  ws1000: number, wd1000: number,
  ws925:  number, wd925:  number,
  ws850:  number, wd850:  number,
  ws700:  number, wd700:  number,
  ws500:  number, wd500:  number,
): number {
  const toUV = (spd: number, dir: number) => { const [u,v] = windToUV(spd, dir); return { u, v }; };

  const profile0_3km = [
    { z: LEVEL_HEIGHTS["1000"], ...toUV(ws1000, wd1000) },
    { z: LEVEL_HEIGHTS["925"],  ...toUV(ws925,  wd925)  },
    { z: LEVEL_HEIGHTS["850"],  ...toUV(ws850,  wd850)  },
    { z: LEVEL_HEIGHTS["700"],  ...toUV(ws700,  wd700)  },
  ];
  const full0_6km = [...profile0_3km, { z: LEVEL_HEIGHTS["500"], ...toUV(ws500, wd500) }];

  // Pressure-weighted mean wind (0-6km) — Bunkers method
  const meanU = full0_6km.reduce((s, p) => s + p.u, 0) / full0_6km.length;
  const meanV = full0_6km.reduce((s, p) => s + p.v, 0) / full0_6km.length;

  // 0-6km shear vector
  const shU = full0_6km[4].u - full0_6km[0].u;
  const shV = full0_6km[4].v - full0_6km[0].v;
  const shMag = Math.sqrt(shU ** 2 + shV ** 2) || 1;

  // Bunkers right-deviate storm motion: 7.5 m/s perpendicular (right of shear)
  const Cx = meanU + (7.5 / shMag) * shV;
  const Cy = meanV - (7.5 / shMag) * shU;

  // SRH = hodograph area integral (0-3km)
  let srh = 0;
  for (let i = 0; i < profile0_3km.length - 1; i++) {
    const su0 = profile0_3km[i].u - Cx,     sv0 = profile0_3km[i].v - Cy;
    const su1 = profile0_3km[i + 1].u - Cx, sv1 = profile0_3km[i + 1].v - Cy;
    srh += su0 * sv1 - su1 * sv0;
  }
  return Math.round(-srh * 10) / 10;
}

function stormRiskScore(cape: number | null, shear: number | null, srh: number | null): number {
  const c  = cape  ?? 0;
  const sh = shear ?? 0;
  const h  = Math.max(0, srh ?? 0);

  if (c >= 3000 && sh >= 55 && h >= 400) return 5;
  if (c >= 2000 && sh >= 45 && h >= 200) return 4;
  if (c >= 1500 && sh >= 40)             return 4;
  if (c >= 1000 && sh >= 25 && h >= 100) return 3;
  if (c >= 500  && sh >= 25)             return 3;
  if (c >= 500  || sh >= 20)             return 2;
  if (c >= 200  || sh >= 12)             return 1;
  return 0;
}

function buildRecord(time: string, h: Record<string, (number | null)[]>, i: number): AtmosphericRecord {
  const g = (key: string): number | null => {
    const arr = h[key];
    if (!arr) return null;
    const v = arr[i];
    return (v === undefined || v === null) ? null : v;
  };

  const cape  = g("cape");
  const cin   = g("convective_inhibition");
  const dewC  = g("dewpoint_2m");
  const ws1000 = g("wind_speed_1000hPa"); const wd1000 = g("wind_direction_1000hPa");
  const ws925  = g("wind_speed_925hPa");  const wd925  = g("wind_direction_925hPa");
  const ws850  = g("wind_speed_850hPa");  const wd850  = g("wind_direction_850hPa");
  const ws700  = g("wind_speed_700hPa");  const wd700  = g("wind_direction_700hPa");
  const ws500  = g("wind_speed_500hPa");  const wd500  = g("wind_direction_500hPa");

  let shear: number | null = null;
  let srh:   number | null = null;

  if (ws1000 != null && wd1000 != null && ws500 != null && wd500 != null) {
    shear = computeShear0_6km(ws1000, wd1000, ws500, wd500);
  }
  if (ws1000 != null && wd1000 != null && ws925 != null && wd925 != null &&
      ws850  != null && wd850  != null && ws700 != null && wd700 != null &&
      ws500  != null && wd500  != null) {
    srh = computeSRH0_3km(ws1000, wd1000, ws925, wd925, ws850, wd850, ws700, wd700, ws500, wd500);
  }

  return {
    time, cape, cin, dewPointC: dewC,
    ws1000, wd1000, ws925, wd925, ws850, wd850, ws700, wd700, ws500, wd500,
    shear0_6km: shear,
    srh0_3km:   srh,
    stormRisk:  stormRiskScore(cape, shear, srh),
  };
}

async function fetchChunk(startDate: string, endDate: string): Promise<AtmosphericRecord[]> {
  const url = `${BASE_URL}?latitude=${LAT}&longitude=${LON}` +
    `&models=gfs_seamless&wind_speed_unit=mph` +
    `&timezone=${encodeURIComponent(TIMEZONE)}` +
    `&start_date=${startDate}&end_date=${endDate}` +
    `&hourly=${HOURLY_PARAMS}`;

  const res  = await fetch(url);
  const data = await res.json() as { hourly?: { time: string[] } & Record<string, (number | null)[]> };

  if (!data.hourly?.time) return [];
  const { time, ...rest } = data.hourly;
  return time.map((t, i) => buildRecord(t, rest, i));
}

async function fetchAll(): Promise<AtmosphericRecord[]> {
  const today = new Date();
  today.setDate(today.getDate() - 1);
  const endDate = today.toISOString().slice(0, 10);

  const chunks = [
    { start: "2023-12-17", end: "2024-06-30" },
    { start: "2024-07-01", end: "2024-12-31" },
    { start: "2025-01-01", end: "2025-06-30" },
    { start: "2025-07-01", end: "2025-12-31" },
    { start: "2026-01-01", end: endDate },
  ];

  const results = await Promise.all(chunks.map(c => fetchChunk(c.start, c.end)));
  return results.flat().sort((a, b) => a.time.localeCompare(b.time));
}

let _cache: AtmosphericRecord[] | null = null;
let _cacheMap: Map<string, AtmosphericRecord> | null = null;
let _fetching = false;
let _fetchStart = 0;

export function isAtmosphericLoading() {
  return _fetching;
}

export function getCacheStats() {
  return { records: _cache?.length ?? 0, loading: _fetching };
}

export async function ensureAtmosphericData(): Promise<void> {
  if (_cache) return;
  if (_fetching) {
    while (_fetching) await new Promise(r => setTimeout(r, 300));
    return;
  }

  _fetching = true;
  _fetchStart = Date.now();

  try {
    if (fs.existsSync(CACHE_PATH)) {
      const stat = fs.statSync(CACHE_PATH);
      const ageMs = Date.now() - stat.mtimeMs;
      if (ageMs < 23 * 60 * 60 * 1000) {
        const raw = fs.readFileSync(CACHE_PATH, "utf-8");
        _cache = JSON.parse(raw) as AtmosphericRecord[];
        _cacheMap = new Map(_cache.map(r => [r.time, r]));
        console.log(`[openmeteo] Loaded ${_cache.length} records from disk cache`);
        _fetching = false;
        return;
      }
    }

    console.log("[openmeteo] Fetching atmospheric data from Open-Meteo GFS...");
    _cache = await fetchAll();
    _cacheMap = new Map(_cache.map(r => [r.time, r]));
    fs.writeFileSync(CACHE_PATH, JSON.stringify(_cache), "utf-8");
    console.log(`[openmeteo] Cached ${_cache.length} hourly atmospheric records (${((Date.now()-_fetchStart)/1000).toFixed(1)}s)`);
  } catch (err) {
    console.error("[openmeteo] Fetch failed:", err);
    _cache = _cache ?? [];
    _cacheMap = _cacheMap ?? new Map();
  } finally {
    _fetching = false;
  }
}

export function getAtmosphericRecords(): AtmosphericRecord[] {
  return _cache ?? [];
}

export function getAtmosphericMap(): Map<string, AtmosphericRecord> {
  return _cacheMap ?? new Map();
}

export function matchAtmospheric(stationTime: string): AtmosphericRecord | null {
  if (!_cacheMap) return null;
  const [datePart, timePart] = stationTime.split("T");
  if (!timePart) return null;
  const [hh, mm] = timePart.split(":").map(Number);
  let hour = mm >= 30 ? hh + 1 : hh;
  let date = datePart;
  if (hour === 24) {
    const d = new Date(`${datePart}T00:00:00`);
    d.setDate(d.getDate() + 1);
    date = d.toISOString().slice(0, 10);
    hour = 0;
  }
  const key = `${date}T${String(hour).padStart(2, "0")}:00`;
  return _cacheMap.get(key) ?? null;
}
