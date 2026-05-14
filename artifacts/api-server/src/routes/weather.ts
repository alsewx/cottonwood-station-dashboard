import { Router } from "express";
import {
  ensureAtmosphericData,
  getAtmosphericRecords,
  isAtmosphericLoading,
  getCacheStats,
} from "../services/openmeteo.js";
import {
  getData,
  getDataStatus,
  forceRefresh,
  type WeatherReading,
} from "../services/sheets.js";

function avg(nums: number[]): number {
  if (nums.length === 0) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function groupByDay(data: WeatherReading[], field: keyof WeatherReading): Array<{ date: string; value: number; min: number; max: number }> {
  const map = new Map<string, number[]>();
  for (const r of data) {
    if (r[field] == null || !r.time) continue;
    const date = r.time.substring(0, 10);
    if (!map.has(date)) map.set(date, []);
    map.get(date)!.push(r[field] as number);
  }
  const result: Array<{ date: string; value: number; min: number; max: number }> = [];
  for (const [date, vals] of map) {
    result.push({ date, value: Math.round(avg(vals) * 10) / 10, min: Math.min(...vals), max: Math.max(...vals) });
  }
  return result.sort((a, b) => a.date.localeCompare(b.date));
}

const router = Router();

// ── Live data status ──
router.get("/weather/data-status", (_req, res): void => {
  res.json(getDataStatus());
});

// ── Force an immediate refresh from Google Sheets ──
router.post("/weather/force-refresh", async (_req, res): Promise<void> => {
  await forceRefresh();
  res.json(getDataStatus());
});

router.get("/weather/overview", (_req, res): void => {
  const data = getData().filter(r => r.temperature != null);
  const temps = data.map(r => r.temperature!);
  const humidities = data.filter(r => r.humidity != null).map(r => r.humidity!);
  const winds = data.filter(r => r.windSpeed != null).map(r => r.windSpeed!);
  const pressures = data.filter(r => r.pressure != null).map(r => r.pressure!);
  const times = data.map(r => r.time).filter(Boolean).sort();

  const conditionCounts = new Map<string, number>();
  for (const r of data) {
    if (r.conditions) conditionCounts.set(r.conditions, (conditionCounts.get(r.conditions) || 0) + 1);
  }
  let mostCommon = "";
  let maxCount = 0;
  for (const [cond, count] of conditionCounts) {
    if (count > maxCount) { maxCount = count; mostCommon = cond; }
  }

  res.json({
    totalReadings: data.length,
    avgTemperature: Math.round(avg(temps) * 10) / 10,
    minTemperature: Math.round(Math.min(...temps) * 10) / 10,
    maxTemperature: Math.round(Math.max(...temps) * 10) / 10,
    avgHumidity: Math.round(avg(humidities) * 10) / 10,
    avgWindSpeed: Math.round(avg(winds) * 10) / 10,
    avgPressure: Math.round(avg(pressures) * 10) / 10,
    mostCommonCondition: mostCommon,
    dataStartDate: times[0] || "",
    dataEndDate: times[times.length - 1] || "",
    location: "Cottonwood",
  });
});

router.get("/weather/temperature-trend", (req, res): void => {
  const days = parseInt(req.query["days"] as string) || 90;
  const data = getData();
  const daily = groupByDay(data, "temperature");
  res.json(daily.slice(-days));
});

router.get("/weather/humidity-trend", (req, res): void => {
  const days = parseInt(req.query["days"] as string) || 90;
  const data = getData();
  const daily = groupByDay(data, "humidity");
  res.json(daily.slice(-days));
});

router.get("/weather/wind-trend", (req, res): void => {
  const days = parseInt(req.query["days"] as string) || 90;
  const data = getData();
  const daily = groupByDay(data, "windSpeed");
  res.json(daily.slice(-days));
});

router.get("/weather/pressure-trend", (req, res): void => {
  const days = parseInt(req.query["days"] as string) || 90;
  const data = getData();
  const daily = groupByDay(data, "pressure");
  res.json(daily.slice(-days));
});

router.get("/weather/conditions-breakdown", (_req, res): void => {
  const data = getData().filter(r => r.conditions);
  const counts = new Map<string, number>();
  for (const r of data) {
    counts.set(r.conditions!, (counts.get(r.conditions!) || 0) + 1);
  }
  const total = data.length;
  const result = Array.from(counts.entries())
    .map(([condition, count]) => ({
      condition,
      count,
      percentage: Math.round((count / total) * 1000) / 10,
    }))
    .sort((a, b) => b.count - a.count);
  res.json(result);
});

router.get("/weather/monthly-stats", (_req, res): void => {
  const data = getData();
  const map = new Map<string, { temps: number[]; humidities: number[]; winds: number[]; pressures: number[]; count: number }>();
  for (const r of data) {
    if (!r.time) continue;
    const month = r.time.substring(0, 7);
    if (!map.has(month)) map.set(month, { temps: [], humidities: [], winds: [], pressures: [], count: 0 });
    const entry = map.get(month)!;
    entry.count++;
    if (r.temperature != null) entry.temps.push(r.temperature);
    if (r.humidity != null) entry.humidities.push(r.humidity);
    if (r.windSpeed != null) entry.winds.push(r.windSpeed);
    if (r.pressure != null) entry.pressures.push(r.pressure);
  }
  const result = Array.from(map.entries())
    .map(([month, d]) => ({
      month,
      avgTemperature: Math.round(avg(d.temps) * 10) / 10,
      avgHumidity: Math.round(avg(d.humidities) * 10) / 10,
      avgWindSpeed: Math.round(avg(d.winds) * 10) / 10,
      avgPressure: Math.round(avg(d.pressures) * 10) / 10,
      totalReadings: d.count,
    }))
    .sort((a, b) => a.month.localeCompare(b.month));
  res.json(result);
});

router.get("/weather/recent", (req, res): void => {
  const limit = parseInt(req.query["limit"] as string) || 50;
  const data = getData().filter(r => r.temperature != null);
  const sorted = [...data].sort((a, b) => b.time.localeCompare(a.time));
  res.json(sorted.slice(0, limit));
});

// 16-point compass rose
const COMPASS_16 = [
  { direction: "N",   bearing: 0   },
  { direction: "NNE", bearing: 22.5  },
  { direction: "NE",  bearing: 45  },
  { direction: "ENE", bearing: 67.5  },
  { direction: "E",   bearing: 90  },
  { direction: "ESE", bearing: 112.5 },
  { direction: "SE",  bearing: 135 },
  { direction: "SSE", bearing: 157.5 },
  { direction: "S",   bearing: 180 },
  { direction: "SSW", bearing: 202.5 },
  { direction: "SW",  bearing: 225 },
  { direction: "WSW", bearing: 247.5 },
  { direction: "W",   bearing: 270 },
  { direction: "WNW", bearing: 292.5 },
  { direction: "NW",  bearing: 315 },
  { direction: "NNW", bearing: 337.5 },
];

router.get("/weather/wind-rose", (_req, res): void => {
  const data = getData().filter(r => r.windDirection != null && r.windSpeed != null);

  const buckets = COMPASS_16.map(c => ({
    ...c,
    count: 0,
    calm: 0,
    speeds: [] as number[],
  }));

  for (const r of data) {
    const deg = ((r.windDirection! % 360) + 360) % 360;
    // Find nearest compass point
    let nearest = 0;
    let minDelta = 360;
    for (let i = 0; i < 16; i++) {
      let delta = Math.abs(deg - COMPASS_16[i].bearing);
      if (delta > 180) delta = 360 - delta;
      if (delta < minDelta) { minDelta = delta; nearest = i; }
    }
    buckets[nearest].count++;
    buckets[nearest].speeds.push(r.windSpeed!);
    if (r.windSpeed! < 1) buckets[nearest].calm++;
  }

  const total = data.length || 1;
  const result = buckets.map(b => ({
    direction: b.direction,
    bearing: b.bearing,
    count: b.count,
    percentage: Math.round((b.count / total) * 1000) / 10,
    avgSpeed: b.speeds.length
      ? Math.round((b.speeds.reduce((a, v) => a + v, 0) / b.speeds.length) * 10) / 10
      : 0,
    maxSpeed: b.speeds.length ? Math.round(Math.max(...b.speeds) * 10) / 10 : 0,
    calm: b.calm,
  }));

  res.json(result);
});

// Anomaly thresholds (raw data is °F and mph)
const THRESHOLDS = {
  freeze:        { temp: 32,   severity: "danger"  },
  nearFreeze:    { temp: 36,   severity: "warning" },
  heat:          { temp: 95,   severity: "danger"  },
  nearHeat:      { temp: 90,   severity: "warning" },
  highWind:      { wind: 15,   severity: "danger"  },
  nearHighWind:  { wind: 12,   severity: "warning" },
  pressureDrop:  { drop: 5,    severity: "danger"  },  // hPa per 24 h
  pressureWarn:  { drop: 3,    severity: "warning" },
};

const SEVERE_CONDITIONS = new Set(["extreme rain", "very heavy rain", "heavy intensity rain", "snow", "light snow"]);

router.get("/weather/anomalies", (req, res): void => {
  const limit = parseInt(req.query["limit"] as string) || 30;
  const data = getData().filter(r => r.time && r.temperature != null);
  const sorted = [...data].sort((a, b) => a.time.localeCompare(b.time));

  const anomalies: Array<{
    id: string; type: string; severity: string; time: string;
    value: number; unit: string; description: string; conditions?: string;
  }> = [];

  // --- Temperature extremes ---
  for (const r of sorted) {
    const t = r.temperature!;
    if (t <= THRESHOLDS.freeze.temp) {
      anomalies.push({
        id: `freeze-${r.time}`,
        type: "freeze",
        severity: "danger",
        time: r.time,
        value: Math.round(t * 10) / 10,
        unit: "°F",
        description: `Freezing temperature recorded: ${t.toFixed(1)}°F`,
        conditions: r.conditions ?? undefined,
      });
    } else if (t <= THRESHOLDS.nearFreeze.temp) {
      anomalies.push({
        id: `nearfreeze-${r.time}`,
        type: "freeze",
        severity: "warning",
        time: r.time,
        value: Math.round(t * 10) / 10,
        unit: "°F",
        description: `Near-freezing temperature: ${t.toFixed(1)}°F`,
        conditions: r.conditions ?? undefined,
      });
    } else if (t >= THRESHOLDS.heat.temp) {
      anomalies.push({
        id: `heat-${r.time}`,
        type: "heat",
        severity: "danger",
        time: r.time,
        value: Math.round(t * 10) / 10,
        unit: "°F",
        description: `Extreme heat recorded: ${t.toFixed(1)}°F`,
        conditions: r.conditions ?? undefined,
      });
    } else if (t >= THRESHOLDS.nearHeat.temp) {
      anomalies.push({
        id: `nearheat-${r.time}`,
        type: "heat",
        severity: "warning",
        time: r.time,
        value: Math.round(t * 10) / 10,
        unit: "°F",
        description: `High temperature: ${t.toFixed(1)}°F`,
        conditions: r.conditions ?? undefined,
      });
    }
  }

  // --- Wind extremes ---
  for (const r of sorted) {
    if (r.windSpeed == null) continue;
    const w = r.windSpeed;
    if (w >= THRESHOLDS.highWind.wind) {
      anomalies.push({
        id: `highwind-${r.time}`,
        type: "high_wind",
        severity: "danger",
        time: r.time,
        value: Math.round(w * 10) / 10,
        unit: "mph",
        description: `High wind speed: ${w.toFixed(1)} mph`,
        conditions: r.conditions ?? undefined,
      });
    } else if (w >= THRESHOLDS.nearHighWind.wind) {
      anomalies.push({
        id: `nearwind-${r.time}`,
        type: "high_wind",
        severity: "warning",
        time: r.time,
        value: Math.round(w * 10) / 10,
        unit: "mph",
        description: `Elevated wind speed: ${w.toFixed(1)} mph`,
        conditions: r.conditions ?? undefined,
      });
    }
  }

  // --- Severe weather conditions ---
  for (const r of sorted) {
    if (!r.conditions) continue;
    const cond = r.conditions.toLowerCase();
    if (!SEVERE_CONDITIONS.has(cond)) continue;
    const isSnow = cond.includes("snow");
    const isExtreme = cond.includes("extreme") || cond.includes("very heavy");
    anomalies.push({
      id: `cond-${r.time}`,
      type: isSnow ? "snow" : "extreme_rain",
      severity: isExtreme ? "danger" : "warning",
      time: r.time,
      value: 0,
      unit: "",
      description: `Severe conditions: ${r.conditions}`,
      conditions: r.conditions,
    });
  }

  // --- Pressure drops (daily) ---
  const dailyPressure = new Map<string, number[]>();
  for (const r of sorted) {
    if (r.pressure == null) continue;
    const day = r.time.substring(0, 10);
    if (!dailyPressure.has(day)) dailyPressure.set(day, []);
    dailyPressure.get(day)!.push(r.pressure);
  }
  const days = Array.from(dailyPressure.keys()).sort();
  for (let i = 1; i < days.length; i++) {
    const prev = dailyPressure.get(days[i - 1])!;
    const curr = dailyPressure.get(days[i])!;
    const avgPrev = prev.reduce((a, b) => a + b, 0) / prev.length;
    const avgCurr = curr.reduce((a, b) => a + b, 0) / curr.length;
    const drop = avgPrev - avgCurr;
    if (drop >= THRESHOLDS.pressureDrop.drop) {
      anomalies.push({
        id: `pdrop-${days[i]}`,
        type: "pressure_drop",
        severity: "danger",
        time: `${days[i]}T00:00:00`,
        value: Math.round(drop * 10) / 10,
        unit: "hPa",
        description: `Rapid pressure drop: −${drop.toFixed(1)} hPa from ${days[i - 1]} to ${days[i]}`,
      });
    } else if (drop >= THRESHOLDS.pressureWarn.drop) {
      anomalies.push({
        id: `pwarn-${days[i]}`,
        type: "pressure_drop",
        severity: "warning",
        time: `${days[i]}T00:00:00`,
        value: Math.round(drop * 10) / 10,
        unit: "hPa",
        description: `Pressure drop: −${drop.toFixed(1)} hPa from ${days[i - 1]} to ${days[i]}`,
      });
    }
  }

  // Sort by time descending, deduplicate by id, return limit
  const seen = new Set<string>();
  const deduped = anomalies
    .sort((a, b) => b.time.localeCompare(a.time))
    .filter(a => { if (seen.has(a.id)) return false; seen.add(a.id); return true; });

  res.json(deduped.slice(0, limit));
});

// ──────────────────────────────────────────────
//  Atmospheric data – kick off background fetch
// ──────────────────────────────────────────────
ensureAtmosphericData().catch(console.error);

router.get("/weather/atmospheric/current", async (_req, res): Promise<void> => {
  if (isAtmosphericLoading()) {
    res.json({ loading: true, latest: null, stats30d: null });
    return;
  }
  await ensureAtmosphericData();

  const records = getAtmosphericRecords();
  const now = new Date();

  // Latest record (within last 48h)
  const cutoff48 = new Date(now.getTime() - 48 * 3600_000).toISOString().slice(0, 16).replace("Z", "");
  const recent = records.filter(r => r.time >= cutoff48).sort((a, b) => b.time.localeCompare(a.time));
  const latest = recent[0] ?? null;

  // 30-day stats
  const cutoff30 = new Date(now.getTime() - 30 * 24 * 3600_000).toISOString().slice(0, 10);
  const last30 = records.filter(r => r.time.slice(0, 10) >= cutoff30);

  function safeMax(vals: number[]) { return vals.length ? Math.max(...vals) : null; }
  function safeAvg(vals: number[]) { return vals.length ? Math.round(avg(vals) * 10) / 10 : null; }

  const capeVals  = last30.map(r => r.cape).filter((v): v is number => v != null);
  const cinVals   = last30.map(r => r.cin).filter((v): v is number => v != null);
  const shearVals = last30.map(r => r.shear0_6km).filter((v): v is number => v != null);
  const srhVals   = last30.map(r => r.srh0_3km).filter((v): v is number => v != null && v > 0);
  const dewVals   = last30.map(r => r.dewPointC).filter((v): v is number => v != null);

  const highRiskDays = new Set(last30.filter(r => r.stormRisk >= 3).map(r => r.time.slice(0, 10))).size;

  res.json({
    loading: false,
    latest,
    stats30d: {
      maxCape:       safeMax(capeVals),
      avgCape:       safeAvg(capeVals),
      avgCin:        safeAvg(cinVals),
      avgShear0_6km: safeAvg(shearVals),
      maxShear0_6km: safeMax(shearVals),
      avgSrh0_3km:   safeAvg(srhVals),
      maxSrh0_3km:   safeMax(srhVals),
      avgDewPointC:  safeAvg(dewVals),
      highRiskDays,
    },
    cacheStats: getCacheStats(),
  });
});

router.get("/weather/atmospheric/trend", async (req, res): Promise<void> => {
  if (isAtmosphericLoading()) {
    res.json([]);
    return;
  }
  await ensureAtmosphericData();

  const days = Math.min(parseInt(String(req.query.days ?? 90)), 900);
  const records = getAtmosphericRecords();
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffStr = cutoff.toISOString().slice(0, 10);

  const byDay = new Map<string, { cape: number[]; cin: number[]; shear: number[]; srh: number[]; dew: number[]; risk: number[] }>();

  for (const r of records) {
    const date = r.time.slice(0, 10);
    if (date < cutoffStr) continue;
    if (!byDay.has(date)) byDay.set(date, { cape: [], cin: [], shear: [], srh: [], dew: [], risk: [] });
    const d = byDay.get(date)!;
    if (r.cape      != null) d.cape.push(r.cape);
    if (r.cin       != null) d.cin.push(r.cin);
    if (r.shear0_6km != null) d.shear.push(r.shear0_6km);
    if (r.srh0_3km  != null && r.srh0_3km > 0) d.srh.push(r.srh0_3km);
    if (r.dewPointC != null) d.dew.push(r.dewPointC);
    d.risk.push(r.stormRisk);
  }

  const trend = Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, d]) => ({
      date,
      maxCape:       d.cape.length  ? Math.round(Math.max(...d.cape))                  : null,
      avgCin:        d.cin.length   ? Math.round(avg(d.cin) * 10) / 10                 : null,
      avgShear0_6km: d.shear.length ? Math.round(avg(d.shear) * 10) / 10               : null,
      maxSrh0_3km:   d.srh.length   ? Math.round(Math.max(...d.srh) * 10) / 10         : null,
      maxStormRisk:  d.risk.length   ? Math.max(...d.risk)                              : 0,
      avgDewPointC:  d.dew.length   ? Math.round(avg(d.dew) * 10) / 10                 : null,
    }));

  res.json(trend);
});

router.get("/weather/storm-events", async (req, res): Promise<void> => {
  if (isAtmosphericLoading()) {
    res.json([]);
    return;
  }
  await ensureAtmosphericData();

  const limit = Math.min(parseInt(String(req.query.limit ?? 200)), 500);
  const records = getAtmosphericRecords();
  const station = getData();

  // ── Group atmospheric data by local date (YYYY-MM-DD) ──
  const atmByDay = new Map<string, typeof records>();
  for (const r of records) {
    const date = r.time.slice(0, 10);
    if (!atmByDay.has(date)) atmByDay.set(date, []);
    atmByDay.get(date)!.push(r);
  }

  // ── Group station data by local date ──
  const stByDay = new Map<string, WeatherReading[]>();
  for (const r of station) {
    const date = r.time.slice(0, 10);
    if (!stByDay.has(date)) stByDay.set(date, []);
    stByDay.get(date)!.push(r);
  }

  const allDates = new Set([...atmByDay.keys(), ...stByDay.keys()]);
  const events: object[] = [];

  for (const date of allDates) {
    const atm = atmByDay.get(date) ?? [];
    const st  = stByDay.get(date)  ?? [];

    // ── Atmospheric peaks ──
    const maxRisk  = atm.length ? Math.max(...atm.map(r => r.stormRisk))              : 0;
    const maxCape  = atm.length ? Math.max(...atm.map(r => r.cape ?? 0))              : null;
    const minCin   = atm.length ? Math.min(...atm.map(r => r.cin  ?? 0))              : null;
    const maxShear = atm.length ? Math.max(...atm.map(r => r.shear0_6km ?? 0))        : null;
    const maxSrh   = atm.length ? Math.max(...atm.map(r => Math.max(0, r.srh0_3km ?? 0))) : null;
    const maxDewC  = atm.length ? Math.max(...atm.map(r => r.dewPointC ?? -99))       : null;

    // ── Station evidence ──
    const winds = st.map(r => r.windSpeed).filter((v): v is number => v != null);
    const temps = st.map(r => r.temperature).filter((v): v is number => v != null);
    const precip = st.map(r => r.precipitation).filter((v): v is number => v != null && v > 0);
    const condSet = [...new Set(st.map(r => r.conditions).filter((v): v is string => v != null))];

    const maxWind   = winds.length ? Math.round(Math.max(...winds) * 10) / 10 : null;
    const minTemp   = temps.length ? Math.round(Math.min(...temps) * 10) / 10 : null;
    const maxTemp   = temps.length ? Math.round(Math.max(...temps) * 10) / 10 : null;
    const precipCount = precip.length;

    const hasHighWind      = maxWind != null && maxWind >= 15;
    const hasSevereCondition = condSet.some(c => /heavy|storm|thunder|extreme/i.test(c));
    const hasFreeze        = minTemp != null && minTemp <= 36;
    const hasHeat          = maxTemp != null && maxTemp >= 95;
    const hasSignifPrecip  = precipCount >= 3;
    const hasStationAnomaly = hasHighWind || hasSevereCondition || hasFreeze || hasHeat || hasSignifPrecip;

    // ── Skip calm, uneventful days ──
    if (maxRisk < 2 && !hasStationAnomaly) continue;

    let confidence: string;
    if (maxRisk >= 3 && hasStationAnomaly)      confidence = "confirmed";
    else if (maxRisk >= 3)                       confidence = "model_only";
    else if (maxRisk >= 2 && hasStationAnomaly)  confidence = "possible";
    else                                          confidence = "station_only";

    // ── Human-readable summary ──
    const parts: string[] = [];
    if (maxCape  != null && maxCape  > 0)   parts.push(`CAPE ${Math.round(maxCape).toLocaleString()} J/kg`);
    if (maxShear != null && maxShear > 0)   parts.push(`shear ${maxShear.toFixed(1)} mph`);
    if (maxSrh   != null && maxSrh   > 50)  parts.push(`SRH ${Math.round(maxSrh)} m²/s²`);
    if (maxWind  != null)                    parts.push(`wind ${maxWind} mph`);
    if (hasSevereCondition) {
      const sev = condSet.find(c => /heavy|storm|thunder|extreme/i.test(c));
      if (sev) parts.push(sev);
    }
    if (hasFreeze) parts.push(`min ${minTemp}°F`);
    if (hasHeat)   parts.push(`max ${maxTemp}°F`);
    if (precipCount > 0) parts.push(`${precipCount} precip readings`);

    events.push({
      date,
      stormRisk:     maxRisk,
      confidence,
      maxCape:       maxCape  != null ? Math.round(maxCape)  : null,
      minCin:        minCin,
      maxShear0_6km: maxShear != null ? Math.round(maxShear * 10) / 10 : null,
      maxSrh0_3km:   maxSrh   != null ? Math.round(maxSrh)            : null,
      maxDewPointC:  maxDewC  != null && maxDewC > -90 ? Math.round(maxDewC * 10) / 10 : null,
      maxWindMph:    maxWind,
      maxTempF:      maxTemp,
      minTempF:      minTemp,
      precipReadings: precipCount,
      conditions:    condSet.slice(0, 6),
      hasHighWind,
      hasSevereCondition,
      hasFreeze,
      hasHeat,
      summary: parts.join(" · "),
    });
  }

  // Most recent first
  events.sort((a, b) => (b as { date: string }).date.localeCompare((a as { date: string }).date));
  res.json(events.slice(0, limit));
});

export default router;
