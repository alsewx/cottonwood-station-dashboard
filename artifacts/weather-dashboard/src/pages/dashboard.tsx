import { useState, useEffect, useRef, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { 
  useGetWeatherOverview, 
  useGetTemperatureTrend, 
  useGetHumidityTrend, 
  useGetWindTrend, 
  useGetPressureTrend, 
  useGetConditionsBreakdown, 
  useGetMonthlyStats, 
  useGetRecentReadings,
  useGetWeatherAnomalies,
  useGetWindRose,
  useGetAtmosphericCurrent,
  useGetAtmosphericTrend,
  useGetStormEvents,
  useGetDataStatus,
  useForceRefresh,
  getGetWindRoseQueryKey,
  getGetAtmosphericCurrentQueryKey,
  getGetAtmosphericTrendQueryKey,
  getGetStormEventsQueryKey,
  getGetDataStatusQueryKey,
  getGetTemperatureTrendQueryKey,
  getGetHumidityTrendQueryKey,
  getGetWindTrendQueryKey,
  getGetPressureTrendQueryKey,
  getGetWeatherOverviewQueryKey,
  getGetConditionsBreakdownQueryKey,
  getGetMonthlyStatsQueryKey,
  getGetRecentReadingsQueryKey,
  getGetWeatherAnomaliesQueryKey
} from "@workspace/api-client-react";
import { CSVLink } from "react-csv";
import { RadarPanel } from "@/components/RadarPanel";
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, ComposedChart,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  RefreshCw, ChevronDown, Check,
  Sun, Moon, Printer, Download, Gauge,
  Thermometer, Wind, CloudRain, Snowflake, TrendingDown, AlertTriangle, ShieldAlert
} from "lucide-react";
import { 
  useReactTable, 
  getCoreRowModel, 
  getSortedRowModel, 
  getPaginationRowModel, 
  flexRender, 
  type ColumnDef, 
  type SortingState 
} from "@tanstack/react-table";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";

const CHART_COLORS = {
  blue: "#0079F2",
  purple: "#795EFF",
  green: "#009118",
  red: "#A60808",
  pink: "#ec4899",
};

const CHART_COLOR_LIST = [
  CHART_COLORS.blue,
  CHART_COLORS.purple,
  CHART_COLORS.green,
  CHART_COLORS.red,
  CHART_COLORS.pink,
];

const DATA_SOURCES = ["Cottonwood Station DB"];

// --- Unit conversion helpers (raw API data is in °F, mph, hPa) ---
function fToC(f: number) { return (f - 32) * 5 / 9; }
function mphToKph(mph: number) { return mph * 1.60934; }
function hpaToInhg(hpa: number) { return hpa * 0.02953; }

function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div style={{ backgroundColor: "#fff", borderRadius: "6px", padding: "10px 14px", border: "1px solid #e0e0e0", color: "#1a1a1a", fontSize: "13px" }}>
      <div style={{ marginBottom: "6px", fontWeight: 500, display: "flex", alignItems: "center", gap: "6px" }}>
        {payload.length === 1 && payload[0].color && payload[0].color !== "#ffffff" && (
          <span style={{ display: "inline-block", width: "10px", height: "10px", borderRadius: "2px", backgroundColor: payload[0].color, flexShrink: 0 }} />
        )}
        {label}
      </div>
      {payload.map((entry: any, index: number) => (
        <div key={index} style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "3px" }}>
          {payload.length > 1 && entry.color && entry.color !== "#ffffff" && (
            <span style={{ display: "inline-block", width: "10px", height: "10px", borderRadius: "2px", backgroundColor: entry.color, flexShrink: 0 }} />
          )}
          <span style={{ color: "#444" }}>{entry.name}</span>
          <span style={{ marginLeft: "auto", fontWeight: 600 }}>
            {typeof entry.value === "number" ? entry.value.toLocaleString(undefined, { maximumFractionDigits: 1 }) : entry.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function CustomLegend({ payload }: any) {
  if (!payload || payload.length === 0) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "8px 16px", fontSize: "13px" }}>
      {payload.map((entry: any, index: number) => (
        <div key={index} style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span style={{ display: "inline-block", width: "10px", height: "10px", borderRadius: "2px", backgroundColor: entry.color, flexShrink: 0 }} />
          <span>{entry.value}</span>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const [isDark, setIsDark] = useState(false);
  const [isImperial, setIsImperial] = useState(true);
  const [isSpinning, setIsSpinning] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [unitsMenuOpen, setUnitsMenuOpen] = useState(false);
  const [selectedIntervalMs, setSelectedIntervalMs] = useState(5 * 60 * 1000);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [selectedDays, setSelectedDays] = useState<number>(30);

  const queryClient = useQueryClient();
  const dropdownRef = useRef<HTMLDivElement>(null);
  const unitsMenuRef = useRef<HTMLDivElement>(null);

  // Derived unit labels
  const tempUnit = isImperial ? "°F" : "°C";
  const windUnit = isImperial ? "mph" : "km/h";
  const pressureUnit = isImperial ? "inHg" : "hPa";

  // Conversion functions (no-op for imperial since raw data is already imperial)
  const cvtTemp = (f: number) => isImperial ? f : fToC(f);
  const cvtWind = (mph: number) => isImperial ? mph : mphToKph(mph);
  const cvtPressure = (hpa: number) => isImperial ? hpaToInhg(hpa) : hpa;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
      if (unitsMenuRef.current && !unitsMenuRef.current.contains(e.target as Node)) {
        setUnitsMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const overviewQuery = useGetWeatherOverview();
  const tempTrendQuery = useGetTemperatureTrend({ days: selectedDays }, { query: { queryKey: getGetTemperatureTrendQueryKey({ days: selectedDays }) } });
  const humidityTrendQuery = useGetHumidityTrend({ days: selectedDays }, { query: { queryKey: getGetHumidityTrendQueryKey({ days: selectedDays }) } });
  const windTrendQuery = useGetWindTrend({ days: selectedDays }, { query: { queryKey: getGetWindTrendQueryKey({ days: selectedDays }) } });
  const pressureTrendQuery = useGetPressureTrend({ days: selectedDays }, { query: { queryKey: getGetPressureTrendQueryKey({ days: selectedDays }) } });
  const conditionsQuery = useGetConditionsBreakdown();
  const monthlyStatsQuery = useGetMonthlyStats();
  const recentReadingsQuery = useGetRecentReadings({ limit: 100 }, { query: { queryKey: getGetRecentReadingsQueryKey({ limit: 100 }) } });
  const anomaliesQuery = useGetWeatherAnomalies({ limit: 50 }, { query: { queryKey: getGetWeatherAnomaliesQueryKey({ limit: 50 }) } });
  const windRoseQuery = useGetWindRose({ query: { queryKey: getGetWindRoseQueryKey() } });
  const atmosphericCurrentQuery = useGetAtmosphericCurrent({ query: { queryKey: getGetAtmosphericCurrentQueryKey(), refetchInterval: 60_000 } });
  const atmosphericTrendQuery   = useGetAtmosphericTrend({ days: 900 }, { query: { queryKey: getGetAtmosphericTrendQueryKey({ days: 900 }) } });
  const stormEventsQuery        = useGetStormEvents({ limit: 200 }, { query: { queryKey: getGetStormEventsQueryKey({ limit: 200 }) } });
  const dataStatusQuery         = useGetDataStatus({ query: { queryKey: getGetDataStatusQueryKey(), refetchInterval: 30_000 } });
  const forceRefreshMutation    = useForceRefresh();

  // Converted chart data (memoized so charts update when unit toggle changes)
  const tempTrendData = useMemo(() =>
    (tempTrendQuery.data ?? []).map(d => ({
      ...d,
      value: parseFloat(cvtTemp(d.value).toFixed(1)),
      min: d.min != null ? parseFloat(cvtTemp(d.min).toFixed(1)) : null,
      max: d.max != null ? parseFloat(cvtTemp(d.max).toFixed(1)) : null,
    })),
    [tempTrendQuery.data, isImperial]
  );

  const windTrendData = useMemo(() =>
    (windTrendQuery.data ?? []).map(d => ({
      ...d,
      value: parseFloat(cvtWind(d.value).toFixed(1)),
      min: d.min != null ? parseFloat(cvtWind(d.min).toFixed(1)) : null,
      max: d.max != null ? parseFloat(cvtWind(d.max).toFixed(1)) : null,
    })),
    [windTrendQuery.data, isImperial]
  );

  const pressureTrendData = useMemo(() =>
    (pressureTrendQuery.data ?? []).map(d => ({
      ...d,
      value: parseFloat(cvtPressure(d.value).toFixed(isImperial ? 2 : 1)),
      min: d.min != null ? parseFloat(cvtPressure(d.min).toFixed(isImperial ? 2 : 1)) : null,
      max: d.max != null ? parseFloat(cvtPressure(d.max).toFixed(isImperial ? 2 : 1)) : null,
    })),
    [pressureTrendQuery.data, isImperial]
  );

  const monthlyData = useMemo(() =>
    (monthlyStatsQuery.data ?? []).map(d => ({
      ...d,
      avgTemperature: parseFloat(cvtTemp(d.avgTemperature).toFixed(1)),
      avgWindSpeed: parseFloat(cvtWind(d.avgWindSpeed).toFixed(1)),
      avgPressure: parseFloat(cvtPressure(d.avgPressure).toFixed(isImperial ? 2 : 1)),
    })),
    [monthlyStatsQuery.data, isImperial]
  );

  const windRoseData = useMemo(() =>
    (windRoseQuery.data ?? []).map(d => ({
      direction: d.direction,
      bearing: d.bearing,
      count: d.count,
      percentage: d.percentage,
      avgSpeed: parseFloat(cvtWind(d.avgSpeed).toFixed(1)),
      maxSpeed: parseFloat(cvtWind(d.maxSpeed).toFixed(1)),
      calm: d.calm,
    })),
    [windRoseQuery.data, isImperial]
  );

  const cvtDewPoint = (c: number | null | undefined) => {
    if (c == null) return null;
    return isImperial ? parseFloat((c * 9 / 5 + 32).toFixed(1)) : parseFloat(c.toFixed(1));
  };
  const dewUnit = isImperial ? "°F" : "°C";

  const atmosphericTrendData = useMemo(() =>
    (atmosphericTrendQuery.data ?? []).map(d => ({
      ...d,
      avgDewDisplay: d.avgDewPointC != null ? cvtDewPoint(d.avgDewPointC) : null,
      avgShearDisplay: d.avgShear0_6km != null
        ? (isImperial ? d.avgShear0_6km : parseFloat((d.avgShear0_6km * 1.60934).toFixed(1)))
        : null,
    })),
    [atmosphericTrendQuery.data, isImperial]
  );

  const RISK_LABELS = ["None", "Marginal", "Low", "Moderate", "High", "Extreme"];
  const RISK_COLORS = ["#94a3b8", "#84cc16", "#fbbf24", "#f97316", "#ef4444", "#7c3aed"];

  const atmData = atmosphericCurrentQuery.data;
  const atmLoading = atmData?.loading || atmosphericCurrentQuery.isLoading;
  const atmLatest  = atmData?.latest ?? null;
  const atmStats   = atmData?.stats30d ?? null;
  const currentRisk = atmLatest?.stormRisk ?? 0;

  const loading =
    overviewQuery.isLoading || tempTrendQuery.isLoading || humidityTrendQuery.isLoading ||
    windTrendQuery.isLoading || pressureTrendQuery.isLoading || conditionsQuery.isLoading ||
    monthlyStatsQuery.isLoading || recentReadingsQuery.isLoading ||
    overviewQuery.isFetching || tempTrendQuery.isFetching || humidityTrendQuery.isFetching ||
    windTrendQuery.isFetching || pressureTrendQuery.isFetching || conditionsQuery.isFetching ||
    monthlyStatsQuery.isFetching || recentReadingsQuery.isFetching;

  useEffect(() => {
    if (loading) {
      setIsSpinning(true);
    } else {
      const t = setTimeout(() => setIsSpinning(false), 600);
      return () => clearTimeout(t);
    }
  }, [loading]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => handleRefresh(), selectedIntervalMs);
    return () => clearInterval(interval);
  }, [autoRefresh, selectedIntervalMs]);

  function invalidateAllWeatherQueries() {
    queryClient.invalidateQueries({ queryKey: getGetWeatherOverviewQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetTemperatureTrendQueryKey({ days: selectedDays }) });
    queryClient.invalidateQueries({ queryKey: getGetHumidityTrendQueryKey({ days: selectedDays }) });
    queryClient.invalidateQueries({ queryKey: getGetWindTrendQueryKey({ days: selectedDays }) });
    queryClient.invalidateQueries({ queryKey: getGetPressureTrendQueryKey({ days: selectedDays }) });
    queryClient.invalidateQueries({ queryKey: getGetConditionsBreakdownQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetMonthlyStatsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetRecentReadingsQueryKey({ limit: 100 }) });
    queryClient.invalidateQueries({ queryKey: getGetWeatherAnomaliesQueryKey({ limit: 50 }) });
    queryClient.invalidateQueries({ queryKey: getGetWindRoseQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetAtmosphericCurrentQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetAtmosphericTrendQueryKey({ days: 900 }) });
    queryClient.invalidateQueries({ queryKey: getGetStormEventsQueryKey({ limit: 200 }) });
    queryClient.invalidateQueries({ queryKey: getGetDataStatusQueryKey() });
  }

  function handleRefresh() {
    // Tell the backend to pull fresh CSV from Google Sheets, then reload all queries
    forceRefreshMutation.mutate(undefined, {
      onSettled: () => invalidateAllWeatherQueries(),
    });
  }

  const lastRefreshed = overviewQuery.dataUpdatedAt
    ? (() => {
        const d = new Date(overviewQuery.dataUpdatedAt);
        const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
        const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
        return `${time} on ${date}`;
      })()
    : null;

  const INTERVAL_OPTIONS = [
    { label: "Every 5 min", ms: 5 * 60 * 1000 },
    { label: "Every 15 min", ms: 15 * 60 * 1000 },
    { label: "Every 1 hour", ms: 60 * 60 * 1000 },
    { label: "Every 24 hours", ms: 24 * 60 * 60 * 1000 },
  ];

  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "#e5e5e5";
  const tickColor = isDark ? "#98999C" : "#71717a";
  const ctrlBg = isDark ? "rgba(255,255,255,0.1)" : "#F0F1F2";
  const ctrlColor = isDark ? "#c8c9cc" : "#4b5563";

  const overview = overviewQuery.data;

  // Anomaly filter state
  const [alertFilter, setAlertFilter] = useState<"all" | "danger" | "warning">("all");
  const [eventFilter, setEventFilter] = useState<"all" | "confirmed" | "model_only" | "possible" | "station_only">("all");

  // Anomaly display helpers
  function anomalyIcon(type: string) {
    const cls = "w-4 h-4 shrink-0";
    switch (type) {
      case "freeze":        return <Thermometer className={cls} />;
      case "heat":          return <Thermometer className={cls} />;
      case "high_wind":     return <Wind className={cls} />;
      case "pressure_drop": return <TrendingDown className={cls} />;
      case "extreme_rain":  return <CloudRain className={cls} />;
      case "snow":          return <Snowflake className={cls} />;
      default:              return <AlertTriangle className={cls} />;
    }
  }

  function anomalyLabel(type: string): string {
    switch (type) {
      case "freeze":        return "Freeze";
      case "heat":          return "Heat";
      case "high_wind":     return "High Wind";
      case "pressure_drop": return "Pressure Drop";
      case "extreme_rain":  return "Heavy Rain";
      case "snow":          return "Snow";
      default:              return type;
    }
  }

  function formatAnomalyValue(anomaly: { type: string; value: number; unit: string; description: string }): string {
    const { type, value } = anomaly;
    if (type === "freeze" || type === "heat") {
      const display = isImperial ? value : fToC(value);
      return `${display.toFixed(1)}${tempUnit}`;
    }
    if (type === "high_wind") {
      const display = isImperial ? value : mphToKph(value);
      return `${display.toFixed(1)} ${windUnit}`;
    }
    if (type === "pressure_drop") {
      // Backend sends drop value in hPa
      const display = isImperial ? hpaToInhg(value) : value;
      return `−${display.toFixed(isImperial ? 3 : 1)} ${pressureUnit}`;
    }
    return "";
  }

  function anomalyDescription(anomaly: { type: string; value: number; unit: string; description: string; conditions?: string }): string {
    const { type, conditions } = anomaly;
    const val = formatAnomalyValue(anomaly);
    switch (type) {
      case "freeze":        return `Freezing${val ? `: ${val}` : ""}`;
      case "heat":          return `Extreme heat${val ? `: ${val}` : ""}`;
      case "high_wind":     return `High winds${val ? `: ${val}` : ""}`;
      case "pressure_drop": return `Rapid pressure drop: ${val}`;
      case "extreme_rain":  return conditions ? `Heavy rain: ${conditions}` : "Heavy rain event";
      case "snow":          return conditions ? `Snow: ${conditions}` : "Snow event";
      default:              return anomaly.description;
    }
  }

  function timeAgo(iso: string): string {
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    const hrs = Math.floor(mins / 60);
    const days = Math.floor(hrs / 24);
    const months = Math.floor(days / 30);
    if (months > 0) return `${months}mo ago`;
    if (days > 0) return `${days}d ago`;
    if (hrs > 0) return `${hrs}h ago`;
    return `${mins}m ago`;
  }

  const filteredAnomalies = useMemo(() => {
    const all = anomaliesQuery.data ?? [];
    if (alertFilter === "all") return all;
    return all.filter(a => a.severity === alertFilter);
  }, [anomaliesQuery.data, alertFilter]);

  const dangerCount = useMemo(() => (anomaliesQuery.data ?? []).filter(a => a.severity === "danger").length, [anomaliesQuery.data]);
  const warningCount = useMemo(() => (anomaliesQuery.data ?? []).filter(a => a.severity === "warning").length, [anomaliesQuery.data]);

  // Table column definitions — reactive to unit toggle
  const [sorting, setSorting] = useState<SortingState>([]);
  const columns = useMemo<ColumnDef<any>[]>(() => [
    {
      accessorKey: "time",
      header: "Time",
      cell: ({ row }) => new Date(row.original.time).toLocaleString(),
    },
    {
      accessorKey: "temperature",
      header: `Temp (${tempUnit})`,
      cell: ({ row }) =>
        row.original.temperature != null
          ? `${cvtTemp(row.original.temperature).toFixed(1)}${tempUnit}`
          : "--",
    },
    {
      accessorKey: "conditions",
      header: "Conditions",
    },
    {
      accessorKey: "humidity",
      header: "Humidity (%)",
      cell: ({ row }) =>
        row.original.humidity != null ? `${row.original.humidity.toFixed(1)}%` : "--",
    },
    {
      accessorKey: "windSpeed",
      header: `Wind (${windUnit})`,
      cell: ({ row }) =>
        row.original.windSpeed != null
          ? `${cvtWind(row.original.windSpeed).toFixed(1)} ${windUnit}`
          : "--",
    },
    {
      accessorKey: "pressure",
      header: `Pressure (${pressureUnit})`,
      cell: ({ row }) =>
        row.original.pressure != null
          ? `${cvtPressure(row.original.pressure).toFixed(isImperial ? 2 : 1)} ${pressureUnit}`
          : "--",
    },
  ], [isImperial]);

  const table = useReactTable({
    data: recentReadingsQuery.data || [],
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 10 } },
  });

  return (
    <div className="min-h-screen bg-background px-5 py-4 pt-[32px] pb-[32px] pl-[24px] pr-[24px]">
      <div className="max-w-[1400px] mx-auto">

        {/* Header */}
        <div className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="pt-2">
            <h1 className="font-bold text-[32px]">Cottonwood Station</h1>
            <p className="text-muted-foreground mt-1.5 text-[14px]">Real-time meteorological telemetry and environmental monitoring</p>
            {/* Live data source status */}
            {(() => {
              const ds = dataStatusQuery.data;
              const isLive = ds?.source === "google_sheets";
              const fetchOk = ds?.lastFetchOk ?? false;
              const badgeColor = isLive && fetchOk ? "#16a34a" : fetchOk ? "#2563eb" : "#dc2626";
              const badgeBg   = isLive && fetchOk ? "rgba(22,163,74,0.10)" : fetchOk ? "rgba(37,99,235,0.10)" : "rgba(220,38,38,0.10)";
              const sheetFetchTime = ds?.lastFetchAt
                ? (() => {
                    const d = new Date(ds.lastFetchAt);
                    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true }).toLowerCase()
                      + " on " + d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
                  })()
                : null;
              return (
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <span className="text-[12px] text-muted-foreground shrink-0">Data:</span>
                  <span
                    className="text-[12px] font-bold rounded px-2 py-0.5 print:!bg-[rgb(229,231,235)] print:!text-[rgb(75,85,99)]"
                    style={{ backgroundColor: badgeBg, color: badgeColor }}
                  >
                    {isLive && fetchOk ? "● Google Sheets (live)" : fetchOk ? "● Local fallback" : "⚠ Fetch error"}
                  </span>
                  {ds && (
                    <span className="text-[12px] text-muted-foreground">
                      {ds.rowCount.toLocaleString()} rows
                    </span>
                  )}
                  {ds?.fetchError && (
                    <span className="text-[11px] px-1.5 py-0.5 rounded" style={{ backgroundColor: "rgba(220,38,38,0.08)", color: "#dc2626" }}>
                      {ds.fetchError}
                    </span>
                  )}
                </div>
              );
            })()}
            {/* Sheet fetch timestamp — separate line */}
            {(() => {
              const ds = dataStatusQuery.data;
              const sheetFetchTime = ds?.lastFetchAt
                ? (() => {
                    const d = new Date(ds.lastFetchAt);
                    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true }).toLowerCase()
                      + " on " + d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
                  })()
                : null;
              const nextIn = ds?.nextRefreshIn != null && ds.nextRefreshIn > 0 ? `next in ${ds.nextRefreshIn}s` : null;
              return (
                <p className="text-[12px] text-muted-foreground mt-1">
                  {sheetFetchTime ? <>Sheet fetched: <strong>{sheetFetchTime}</strong></> : "Fetching from Google Sheets…"}
                  {nextIn && <span className="opacity-60 ml-2">· auto-refresh {nextIn}</span>}
                </p>
              );
            })()}
          </div>

          <div className="flex items-center gap-3 pt-2 print:hidden">
            {/* Refresh split button */}
            <div className="relative" ref={dropdownRef}>
              <div className="flex items-center rounded-[6px] overflow-hidden h-[26px] text-[12px]" style={{ backgroundColor: ctrlBg, color: ctrlColor }}>
                <button onClick={handleRefresh} disabled={loading} className="flex items-center gap-1 px-2 h-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors disabled:opacity-50">
                  <RefreshCw className={`w-3.5 h-3.5 ${isSpinning ? "animate-spin" : ""}`} />
                  Refresh
                </button>
                <div className="w-px h-4 shrink-0" style={{ backgroundColor: isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)" }} />
                <button onClick={() => setDropdownOpen((o) => !o)} className="flex items-center justify-center px-1.5 h-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors">
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
              {dropdownOpen && (
                <div className="absolute right-0 mt-1 w-48 bg-card border shadow-lg rounded-md overflow-hidden z-50 py-1">
                  <div className="px-3 py-2 border-b flex items-center justify-between">
                    <span className="text-sm font-medium">Auto-refresh</span>
                    <button
                      onClick={() => setAutoRefresh(!autoRefresh)}
                      className={`w-8 h-4 rounded-full transition-colors relative ${autoRefresh ? "bg-primary" : "bg-muted"}`}
                    >
                      <div className={`absolute top-0.5 left-0.5 w-3 h-3 bg-white rounded-full transition-transform ${autoRefresh ? "translate-x-4" : ""}`} />
                    </button>
                  </div>
                  {INTERVAL_OPTIONS.map((opt) => (
                    <button key={opt.ms} className="w-full text-left px-3 py-2 text-sm hover:bg-muted/50 flex items-center justify-between"
                      onClick={() => { setSelectedIntervalMs(opt.ms); setAutoRefresh(true); setDropdownOpen(false); }}>
                      {opt.label}
                      {selectedIntervalMs === opt.ms && <Check className="w-4 h-4 text-primary" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Units toggle */}
            <div className="relative" ref={unitsMenuRef}>
              <button
                onClick={() => setUnitsMenuOpen((o) => !o)}
                className="flex items-center gap-1 px-2 h-[26px] rounded-[6px] text-[12px] transition-colors hover:opacity-80"
                style={{ backgroundColor: ctrlBg, color: ctrlColor }}
                aria-label="Unit settings"
              >
                <Gauge className="w-3.5 h-3.5" />
                {isImperial ? "Imperial" : "Metric"}
              </button>
              {unitsMenuOpen && (
                <div className="absolute right-0 mt-1 w-40 bg-card border shadow-lg rounded-md overflow-hidden z-50 py-1">
                  <button
                    className="w-full text-left px-3 py-2 text-sm hover:bg-muted/50 flex items-center justify-between"
                    onClick={() => { setIsImperial(true); setUnitsMenuOpen(false); }}
                  >
                    Imperial
                    {isImperial && <Check className="w-4 h-4 text-primary" />}
                  </button>
                  <button
                    className="w-full text-left px-3 py-2 text-sm hover:bg-muted/50 flex items-center justify-between"
                    onClick={() => { setIsImperial(false); setUnitsMenuOpen(false); }}
                  >
                    Metric
                    {!isImperial && <Check className="w-4 h-4 text-primary" />}
                  </button>
                </div>
              )}
            </div>

            {/* PDF export */}
            <button onClick={() => window.print()} disabled={loading}
              className="flex items-center justify-center w-[26px] h-[26px] rounded-[6px] transition-colors disabled:opacity-50"
              style={{ backgroundColor: ctrlBg, color: ctrlColor }} aria-label="Export as PDF">
              <Printer className="w-3.5 h-3.5" />
            </button>

            {/* Dark mode toggle */}
            <button onClick={() => setIsDark((d) => !d)}
              className="flex items-center justify-center w-[26px] h-[26px] rounded-[6px] transition-colors"
              style={{ backgroundColor: ctrlBg, color: ctrlColor }} aria-label="Toggle dark mode">
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
          <div className="w-[200px]">
            <Label className="text-[13px] mb-1 block">Trend Period (Days)</Label>
            <Select value={selectedDays.toString()} onValueChange={(v) => setSelectedDays(Number(v))}>
              <SelectTrigger><SelectValue placeholder="Select period" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="30">Last 30 Days</SelectItem>
                <SelectItem value="60">Last 60 Days</SelectItem>
                <SelectItem value="90">Last 90 Days</SelectItem>
                <SelectItem value="180">Last 180 Days</SelectItem>
                <SelectItem value="365">Last 365 Days</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
          <Card>
            <CardContent className="p-6">
              {loading ? (
                <><Skeleton className="h-4 w-24 mb-2" /><Skeleton className="h-8 w-32" /></>
              ) : overview ? (
                <>
                  <p className="text-sm text-muted-foreground">Total Readings</p>
                  <p className="text-2xl font-bold mt-1" style={{ color: CHART_COLORS.blue }}>{overview.totalReadings.toLocaleString()}</p>
                  <p className="text-sm text-muted-foreground mt-1">{overview.location}</p>
                </>
              ) : (
                <><p className="text-sm text-muted-foreground">Total Readings</p><p className="text-2xl font-bold text-muted-foreground mt-1">--</p></>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              {loading ? (
                <><Skeleton className="h-4 w-24 mb-2" /><Skeleton className="h-8 w-32" /></>
              ) : overview ? (
                <>
                  <p className="text-sm text-muted-foreground">Avg Temperature</p>
                  <p className="text-2xl font-bold mt-1" style={{ color: CHART_COLORS.blue }}>
                    {cvtTemp(overview.avgTemperature).toFixed(1)}{tempUnit}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Range: {cvtTemp(overview.minTemperature).toFixed(1)}{tempUnit} – {cvtTemp(overview.maxTemperature).toFixed(1)}{tempUnit}
                  </p>
                </>
              ) : (
                <><p className="text-sm text-muted-foreground">Avg Temperature</p><p className="text-2xl font-bold text-muted-foreground mt-1">--</p></>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              {loading ? (
                <><Skeleton className="h-4 w-24 mb-2" /><Skeleton className="h-8 w-32" /></>
              ) : overview ? (
                <>
                  <p className="text-sm text-muted-foreground">Avg Humidity & Pressure</p>
                  <p className="text-2xl font-bold mt-1" style={{ color: CHART_COLORS.blue }}>{overview.avgHumidity.toFixed(1)}%</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    {cvtPressure(overview.avgPressure).toFixed(isImperial ? 2 : 1)} {pressureUnit}
                  </p>
                </>
              ) : (
                <><p className="text-sm text-muted-foreground">Avg Humidity & Pressure</p><p className="text-2xl font-bold text-muted-foreground mt-1">--</p></>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              {loading ? (
                <><Skeleton className="h-4 w-24 mb-2" /><Skeleton className="h-8 w-32" /></>
              ) : overview ? (
                <>
                  <p className="text-sm text-muted-foreground">Wind & Conditions</p>
                  <p className="text-2xl font-bold mt-1" style={{ color: CHART_COLORS.blue }}>
                    {cvtWind(overview.avgWindSpeed).toFixed(1)} {windUnit}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1 capitalize">{overview.mostCommonCondition.replace("_", " ")}</p>
                </>
              ) : (
                <><p className="text-sm text-muted-foreground">Wind & Conditions</p><p className="text-2xl font-bold text-muted-foreground mt-1">--</p></>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ── Atmospheric Sounding Parameters ── */}
        <Card className="mb-4">
          <CardHeader className="px-4 pt-4 pb-2 flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ color: RISK_COLORS[currentRisk] }}>
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
              </svg>
              <CardTitle className="text-base">Atmospheric Sounding Parameters</CardTitle>
              <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: isDark ? "#334155" : "#f1f5f9", color: tickColor }}>
                GFS Model · Open-Meteo
              </span>
              {atmLoading && (
                <span className="text-xs text-muted-foreground animate-pulse">fetching model data…</span>
              )}
            </div>
          </CardHeader>
          <CardContent className="pb-4">
            {/* 6 Parameter KPI chips */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-4">
              {/* CAPE */}
              <div className="rounded-lg p-3 flex flex-col gap-1" style={{ backgroundColor: isDark ? "#1e293b" : "#f8fafc" }}>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">CAPE</span>
                {atmLoading ? <Skeleton className="h-6 w-20" /> : (
                  <span className="text-xl font-bold" style={{ color: (atmLatest?.cape ?? 0) > 1500 ? CHART_COLORS.red : (atmLatest?.cape ?? 0) > 500 ? CHART_COLORS.orange : CHART_COLORS.blue }}>
                    {atmLatest?.cape != null ? `${Math.round(atmLatest.cape).toLocaleString()}` : "--"}
                  </span>
                )}
                <span className="text-[10px] text-muted-foreground">J/kg · current</span>
                {atmStats?.maxCape != null && <span className="text-[10px] text-muted-foreground">30d max: {Math.round(atmStats.maxCape).toLocaleString()}</span>}
              </div>

              {/* CIN */}
              <div className="rounded-lg p-3 flex flex-col gap-1" style={{ backgroundColor: isDark ? "#1e293b" : "#f8fafc" }}>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">CIN</span>
                {atmLoading ? <Skeleton className="h-6 w-20" /> : (
                  <span className="text-xl font-bold" style={{ color: (atmLatest?.cin ?? 0) < -100 ? CHART_COLORS.red : (atmLatest?.cin ?? 0) < -25 ? CHART_COLORS.orange : CHART_COLORS.green }}>
                    {atmLatest?.cin != null ? `${Math.round(atmLatest.cin)}` : "--"}
                  </span>
                )}
                <span className="text-[10px] text-muted-foreground">J/kg · current</span>
                {atmStats?.avgCin != null && <span className="text-[10px] text-muted-foreground">30d avg: {Math.round(atmStats.avgCin)}</span>}
              </div>

              {/* Dew Point */}
              <div className="rounded-lg p-3 flex flex-col gap-1" style={{ backgroundColor: isDark ? "#1e293b" : "#f8fafc" }}>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Dew Point</span>
                {atmLoading ? <Skeleton className="h-6 w-20" /> : (
                  <span className="text-xl font-bold" style={{ color: CHART_COLORS.teal }}>
                    {cvtDewPoint(atmLatest?.dewPointC) != null ? `${cvtDewPoint(atmLatest?.dewPointC)}${dewUnit}` : "--"}
                  </span>
                )}
                <span className="text-[10px] text-muted-foreground">2m AGL · current</span>
                {atmStats?.avgDewPointC != null && <span className="text-[10px] text-muted-foreground">30d avg: {cvtDewPoint(atmStats.avgDewPointC)}{dewUnit}</span>}
              </div>

              {/* 0–6km Shear */}
              <div className="rounded-lg p-3 flex flex-col gap-1" style={{ backgroundColor: isDark ? "#1e293b" : "#f8fafc" }}>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">0–6km Shear</span>
                {atmLoading ? <Skeleton className="h-6 w-20" /> : (
                  <span className="text-xl font-bold" style={{ color: (atmLatest?.shear0_6km ?? 0) > 40 ? CHART_COLORS.red : (atmLatest?.shear0_6km ?? 0) > 25 ? CHART_COLORS.orange : CHART_COLORS.purple }}>
                    {atmLatest?.shear0_6km != null
                      ? `${isImperial ? atmLatest.shear0_6km : parseFloat((atmLatest.shear0_6km * 1.60934).toFixed(1))}`
                      : "--"}
                  </span>
                )}
                <span className="text-[10px] text-muted-foreground">{windUnit} · bulk vector</span>
                {atmStats?.maxShear0_6km != null && <span className="text-[10px] text-muted-foreground">30d max: {isImperial ? atmStats.maxShear0_6km : parseFloat((atmStats.maxShear0_6km * 1.60934).toFixed(1))}{windUnit}</span>}
              </div>

              {/* 0–3km SRH */}
              <div className="rounded-lg p-3 flex flex-col gap-1" style={{ backgroundColor: isDark ? "#1e293b" : "#f8fafc" }}>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">0–3km SRH</span>
                {atmLoading ? <Skeleton className="h-6 w-20" /> : (
                  <span className="text-xl font-bold" style={{ color: (atmLatest?.srh0_3km ?? 0) > 300 ? CHART_COLORS.red : (atmLatest?.srh0_3km ?? 0) > 150 ? CHART_COLORS.orange : CHART_COLORS.green }}>
                    {atmLatest?.srh0_3km != null ? `${Math.round(Math.max(0, atmLatest.srh0_3km))}` : "--"}
                  </span>
                )}
                <span className="text-[10px] text-muted-foreground">m²/s² · Bunkers RM</span>
                {atmStats?.maxSrh0_3km != null && <span className="text-[10px] text-muted-foreground">30d max: {Math.round(atmStats.maxSrh0_3km)}</span>}
              </div>

              {/* Storm Risk Score */}
              <div className="rounded-lg p-3 flex flex-col gap-1" style={{ backgroundColor: `${RISK_COLORS[currentRisk]}18` }}>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Storm Risk</span>
                {atmLoading ? <Skeleton className="h-6 w-20" /> : (
                  <span className="text-xl font-bold" style={{ color: RISK_COLORS[currentRisk] }}>
                    {RISK_LABELS[currentRisk]}
                  </span>
                )}
                <span className="text-[10px] text-muted-foreground">Score {currentRisk}/5 · now</span>
                {atmStats?.highRiskDays != null && <span className="text-[10px] text-muted-foreground">High-risk days (30d): {atmStats.highRiskDays}</span>}
              </div>
            </div>

            {/* CAPE & Storm Risk Trend Chart */}
            {!atmLoading && atmosphericTrendData.length > 0 ? (
              <ResponsiveContainer width="100%" height={220} debounce={0}>
                <ComposedChart data={atmosphericTrendData}>
                  <defs>
                    <linearGradient id="gradientCape" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={CHART_COLORS.orange} stopOpacity={0.45} />
                      <stop offset="100%" stopColor={CHART_COLORS.orange} stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: tickColor }} stroke={tickColor} interval="preserveStartEnd" />
                  <YAxis yAxisId="cape" tick={{ fontSize: 11, fill: tickColor }} stroke={tickColor} unit=" J/kg" width={70} />
                  <YAxis yAxisId="risk" orientation="right" tick={{ fontSize: 11, fill: tickColor }} stroke={tickColor} domain={[0, 5]} ticks={[0,1,2,3,4,5]} width={40}
                    tickFormatter={(v) => RISK_LABELS[v]?.[0] ?? v} />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      return (
                        <div className="rounded-md border px-3 py-2 text-xs shadow-md" style={{ backgroundColor: isDark ? "#1e293b" : "#fff", borderColor: isDark ? "#334155" : "#e2e8f0", color: isDark ? "#f1f5f9" : "#1e293b" }}>
                          <p className="font-semibold mb-1">{label}</p>
                          {payload.map((p, i) => (
                            <p key={i} style={{ color: p.color }}>{p.name}: {typeof p.value === "number" ? p.value.toLocaleString() : p.value}</p>
                          ))}
                        </div>
                      );
                    }}
                    isAnimationActive={false}
                  />
                  <Legend content={<CustomLegend />} />
                  <Area yAxisId="cape" type="monotone" dataKey="maxCape" name="Max CAPE (J/kg)" fill="url(#gradientCape)" stroke={CHART_COLORS.orange} strokeWidth={1.5} dot={false} isAnimationActive={false} />
                  <Bar   yAxisId="risk" dataKey="maxStormRisk" name="Storm Risk (0–5)" fill={CHART_COLORS.red} fillOpacity={0.35} radius={[1,1,0,0]} isAnimationActive={false}
                    label={false}
                    cell={(entry: { maxStormRisk: number }) => <rect fill={RISK_COLORS[entry?.maxStormRisk ?? 0] ?? RISK_COLORS[0]} fillOpacity={0.4} />}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            ) : atmLoading ? (
              <Skeleton className="w-full h-[220px]" />
            ) : null}
          </CardContent>
        </Card>

        {/* ── Live NEXRAD Radar ── */}
        <Card className="mb-4">
          <CardHeader className="px-4 pt-4 pb-2 flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 text-blue-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><path d="M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
              </svg>
              <CardTitle className="text-base">Live NEXRAD Radar</CardTitle>
              <span className="text-xs text-muted-foreground ml-1">KEOX · Fort Rucker · Base Reflectivity</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full"
                style={{ backgroundColor: "rgba(59,130,246,0.10)", color: "#3b82f6", border: "1px solid rgba(59,130,246,0.20)" }}>
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse inline-block" />
                Live · 2 min refresh
              </span>
            </div>
          </CardHeader>
          <CardContent className="px-4 pb-4" style={{ minHeight: 420 }}>
            <RadarPanel isDark={isDark} />
          </CardContent>
        </Card>

        {/* Trend Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">

          {/* Temperature Trend */}
          <Card>
            <CardHeader className="px-4 pt-4 pb-2 flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base">Temperature Trend ({tempUnit})</CardTitle>
              {!loading && tempTrendData.length > 0 && (
                <CSVLink data={tempTrendData} filename="temperature-trend.csv"
                  className="print:hidden flex items-center justify-center w-[26px] h-[26px] rounded-[6px] transition-colors hover:opacity-80"
                  style={{ backgroundColor: ctrlBg, color: ctrlColor }} aria-label="Export chart data as CSV">
                  <Download className="w-3.5 h-3.5" />
                </CSVLink>
              )}
            </CardHeader>
            <CardContent>
              {loading ? <Skeleton className="w-full h-[300px]" /> : tempTrendData.length > 0 ? (
                <ResponsiveContainer width="100%" height={300} debounce={0}>
                  <AreaChart data={tempTrendData}>
                    <defs>
                      <linearGradient id="gradientTemp" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={CHART_COLORS.blue} stopOpacity={0.5} />
                        <stop offset="100%" stopColor={CHART_COLORS.blue} stopOpacity={0.05} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    <XAxis dataKey="date" tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} />
                    <YAxis tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} unit={tempUnit} />
                    <Tooltip content={<CustomTooltip />} isAnimationActive={false} cursor={{ fill: "rgba(0,0,0,0.05)", stroke: "none" }} />
                    <Legend content={<CustomLegend />} />
                    <Area type="monotone" dataKey="max" name={`Max Temp (${tempUnit})`} stroke="none" fill="rgba(0,121,242,0.1)" isAnimationActive={false} />
                    <Area type="monotone" dataKey="min" name={`Min Temp (${tempUnit})`} stroke="none" fill="rgba(0,121,242,0.1)" isAnimationActive={false} />
                    <Area type="monotone" dataKey="value" name={`Avg Temp (${tempUnit})`} fill="url(#gradientTemp)" stroke={CHART_COLORS.blue} fillOpacity={1} strokeWidth={2} activeDot={{ r: 5, fill: CHART_COLORS.blue, stroke: "#ffffff", strokeWidth: 3 }} isAnimationActive={false} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : <div className="h-[300px] flex items-center justify-center text-muted-foreground">No data available</div>}
            </CardContent>
          </Card>

          {/* Humidity Trend */}
          <Card>
            <CardHeader className="px-4 pt-4 pb-2 flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base">Humidity Trend (%)</CardTitle>
              {!loading && humidityTrendQuery.data && humidityTrendQuery.data.length > 0 && (
                <CSVLink data={humidityTrendQuery.data} filename="humidity-trend.csv"
                  className="print:hidden flex items-center justify-center w-[26px] h-[26px] rounded-[6px] transition-colors hover:opacity-80"
                  style={{ backgroundColor: ctrlBg, color: ctrlColor }} aria-label="Export chart data as CSV">
                  <Download className="w-3.5 h-3.5" />
                </CSVLink>
              )}
            </CardHeader>
            <CardContent>
              {loading ? <Skeleton className="w-full h-[300px]" /> : humidityTrendQuery.data ? (
                <ResponsiveContainer width="100%" height={300} debounce={0}>
                  <LineChart data={humidityTrendQuery.data}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    <XAxis dataKey="date" tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} />
                    <YAxis tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} unit="%" />
                    <Tooltip content={<CustomTooltip />} isAnimationActive={false} cursor={{ stroke: tickColor, strokeDasharray: "3 3" }} />
                    <Legend content={<CustomLegend />} />
                    <Line type="monotone" dataKey="value" name="Avg Humidity (%)" stroke={CHART_COLORS.purple} strokeWidth={2} dot={false} activeDot={{ r: 5, fill: CHART_COLORS.purple, stroke: "#ffffff", strokeWidth: 3 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : <div className="h-[300px] flex items-center justify-center text-muted-foreground">No data available</div>}
            </CardContent>
          </Card>

          {/* Wind Speed Trend */}
          <Card>
            <CardHeader className="px-4 pt-4 pb-2 flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base">Wind Speed Trend ({windUnit})</CardTitle>
              {!loading && windTrendData.length > 0 && (
                <CSVLink data={windTrendData} filename="wind-trend.csv"
                  className="print:hidden flex items-center justify-center w-[26px] h-[26px] rounded-[6px] transition-colors hover:opacity-80"
                  style={{ backgroundColor: ctrlBg, color: ctrlColor }} aria-label="Export chart data as CSV">
                  <Download className="w-3.5 h-3.5" />
                </CSVLink>
              )}
            </CardHeader>
            <CardContent>
              {loading ? <Skeleton className="w-full h-[300px]" /> : windTrendData.length > 0 ? (
                <ResponsiveContainer width="100%" height={300} debounce={0}>
                  <AreaChart data={windTrendData}>
                    <defs>
                      <linearGradient id="gradientWind" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={CHART_COLORS.green} stopOpacity={0.5} />
                        <stop offset="100%" stopColor={CHART_COLORS.green} stopOpacity={0.05} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    <XAxis dataKey="date" tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} />
                    <YAxis tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} unit={` ${windUnit}`} />
                    <Tooltip content={<CustomTooltip />} isAnimationActive={false} cursor={{ fill: "rgba(0,0,0,0.05)", stroke: "none" }} />
                    <Legend content={<CustomLegend />} />
                    <Area type="monotone" dataKey="value" name={`Avg Wind Speed (${windUnit})`} fill="url(#gradientWind)" stroke={CHART_COLORS.green} fillOpacity={1} strokeWidth={2} activeDot={{ r: 5, fill: CHART_COLORS.green, stroke: "#ffffff", strokeWidth: 3 }} isAnimationActive={false} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : <div className="h-[300px] flex items-center justify-center text-muted-foreground">No data available</div>}
            </CardContent>
          </Card>

          {/* Pressure Trend */}
          <Card>
            <CardHeader className="px-4 pt-4 pb-2 flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base">Atmospheric Pressure Trend ({pressureUnit})</CardTitle>
              {!loading && pressureTrendData.length > 0 && (
                <CSVLink data={pressureTrendData} filename="pressure-trend.csv"
                  className="print:hidden flex items-center justify-center w-[26px] h-[26px] rounded-[6px] transition-colors hover:opacity-80"
                  style={{ backgroundColor: ctrlBg, color: ctrlColor }} aria-label="Export chart data as CSV">
                  <Download className="w-3.5 h-3.5" />
                </CSVLink>
              )}
            </CardHeader>
            <CardContent>
              {loading ? <Skeleton className="w-full h-[300px]" /> : pressureTrendData.length > 0 ? (
                <ResponsiveContainer width="100%" height={300} debounce={0}>
                  <LineChart data={pressureTrendData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    <XAxis dataKey="date" tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} />
                    <YAxis tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} domain={["dataMin - 0.2", "dataMax + 0.2"]} unit={` ${pressureUnit}`} width={65} />
                    <Tooltip content={<CustomTooltip />} isAnimationActive={false} cursor={{ stroke: tickColor, strokeDasharray: "3 3" }} />
                    <Legend content={<CustomLegend />} />
                    <Line type="monotone" dataKey="value" name={`Avg Pressure (${pressureUnit})`} stroke={CHART_COLORS.red} strokeWidth={2} dot={false} activeDot={{ r: 5, fill: CHART_COLORS.red, stroke: "#ffffff", strokeWidth: 3 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : <div className="h-[300px] flex items-center justify-center text-muted-foreground">No data available</div>}
            </CardContent>
          </Card>
        </div>

        {/* Conditions & Wind Rose */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
          <Card>
            <CardHeader className="px-4 pt-4 pb-2 flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base">Conditions Breakdown</CardTitle>
              {!loading && conditionsQuery.data && conditionsQuery.data.length > 0 && (
                <CSVLink data={conditionsQuery.data} filename="conditions-breakdown.csv"
                  className="print:hidden flex items-center justify-center w-[26px] h-[26px] rounded-[6px] transition-colors hover:opacity-80"
                  style={{ backgroundColor: ctrlBg, color: ctrlColor }} aria-label="Export chart data as CSV">
                  <Download className="w-3.5 h-3.5" />
                </CSVLink>
              )}
            </CardHeader>
            <CardContent>
              {loading ? <Skeleton className="w-full h-[300px]" /> : conditionsQuery.data ? (
                <ResponsiveContainer width="100%" height={300} debounce={0}>
                  <PieChart>
                    <Pie data={conditionsQuery.data} dataKey="count" nameKey="condition" cx="50%" cy="50%" innerRadius={60} outerRadius={100} cornerRadius={2} paddingAngle={2} isAnimationActive={false} stroke="none">
                      {conditionsQuery.data.map((_entry, index) => (
                        <Cell key={`cell-${index}`} fill={CHART_COLOR_LIST[index % CHART_COLOR_LIST.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} isAnimationActive={false} />
                    <Legend content={<CustomLegend />} />
                  </PieChart>
                </ResponsiveContainer>
              ) : <div className="h-[300px] flex items-center justify-center text-muted-foreground">No data available</div>}
            </CardContent>
          </Card>

          {/* Wind Rose */}
          <Card>
            <CardHeader className="px-4 pt-4 pb-2 flex-row items-center justify-between space-y-0">
              <div className="flex flex-col gap-0.5">
                <CardTitle className="text-base">Wind Rose</CardTitle>
                <p className="text-xs text-muted-foreground">Direction frequency &amp; avg speed — all readings</p>
              </div>
              {windRoseData.length > 0 && (
                <CSVLink data={windRoseData} filename="wind-rose.csv"
                  className="print:hidden flex items-center justify-center w-[26px] h-[26px] rounded-[6px] transition-colors hover:opacity-80"
                  style={{ backgroundColor: ctrlBg, color: ctrlColor }} aria-label="Export wind rose data as CSV">
                  <Download className="w-3.5 h-3.5" />
                </CSVLink>
              )}
            </CardHeader>
            <CardContent>
              {windRoseQuery.isLoading ? <Skeleton className="w-full h-[300px]" /> : windRoseData.length > 0 ? (
                <>
                  <ResponsiveContainer width="100%" height={300} debounce={0}>
                    <RadarChart data={windRoseData} startAngle={90} endAngle={-270} cx="50%" cy="50%">
                      <PolarGrid stroke={gridColor} strokeDasharray="3 3" />
                      <PolarAngleAxis
                        dataKey="direction"
                        tick={({ x, y, payload, cx, cy }) => {
                          const isCardinal = ["N", "E", "S", "W"].includes(payload.value);
                          return (
                            <text
                              x={x} y={y}
                              textAnchor="middle" dominantBaseline="central"
                              fontSize={isCardinal ? 12 : 10}
                              fontWeight={isCardinal ? 700 : 400}
                              fill={isCardinal ? tickColor : `${tickColor}99`}
                            >
                              {payload.value}
                            </text>
                          );
                        }}
                      />
                      <PolarRadiusAxis
                        angle={90}
                        tick={{ fontSize: 10, fill: `${tickColor}88` }}
                        tickCount={4}
                        domain={[0, "auto"]}
                        tickFormatter={(v) => `${v}%`}
                        stroke="none"
                      />
                      <Radar
                        name="Frequency (%)"
                        dataKey="percentage"
                        stroke={CHART_COLORS.blue}
                        fill={CHART_COLORS.blue}
                        fillOpacity={0.35}
                        strokeWidth={1.5}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Radar
                        name={`Avg Speed (${windUnit})`}
                        dataKey="avgSpeed"
                        stroke={CHART_COLORS.green}
                        fill={CHART_COLORS.green}
                        fillOpacity={0.2}
                        strokeWidth={1.5}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const d = payload[0]?.payload;
                          if (!d) return null;
                          return (
                            <div className="rounded-md border px-3 py-2 text-xs shadow-md" style={{ backgroundColor: isDark ? "#1e293b" : "#fff", borderColor: isDark ? "#334155" : "#e2e8f0", color: isDark ? "#f1f5f9" : "#1e293b" }}>
                              <p className="font-semibold mb-1">{d.direction} ({d.bearing}°)</p>
                              <p>Frequency: <span className="font-medium">{d.percentage}%</span> ({d.count.toLocaleString()} obs)</p>
                              <p>Avg speed: <span className="font-medium">{d.avgSpeed} {windUnit}</span></p>
                              <p>Max speed: <span className="font-medium">{d.maxSpeed} {windUnit}</span></p>
                              {d.calm > 0 && <p className="text-muted-foreground">Calm: {d.calm} obs</p>}
                            </div>
                          );
                        }}
                        isAnimationActive={false}
                      />
                      <Legend content={<CustomLegend />} />
                    </RadarChart>
                  </ResponsiveContainer>
                  {/* Dominant direction summary */}
                  {(() => {
                    const top = [...windRoseData].sort((a, b) => b.percentage - a.percentage).slice(0, 3);
                    return (
                      <div className="flex gap-2 mt-2 flex-wrap">
                        {top.map((d, i) => (
                          <span key={d.direction} className="text-xs px-2 py-1 rounded-full font-medium"
                            style={{ backgroundColor: i === 0 ? `${CHART_COLORS.blue}22` : isDark ? "#334155" : "#f1f5f9", color: i === 0 ? CHART_COLORS.blue : tickColor }}>
                            {i === 0 ? "↑ " : ""}{d.direction} {d.percentage}%
                          </span>
                        ))}
                      </div>
                    );
                  })()}
                </>
              ) : <div className="h-[300px] flex items-center justify-center text-muted-foreground">No data available</div>}
            </CardContent>
          </Card>
        </div>

        {/* Monthly Statistics */}
        <div className="mb-4">
          <Card>
            <CardHeader className="px-4 pt-4 pb-2 flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base">Monthly Statistics</CardTitle>
              {!loading && monthlyData.length > 0 && (
                <CSVLink data={monthlyData} filename="monthly-stats.csv"
                  className="print:hidden flex items-center justify-center w-[26px] h-[26px] rounded-[6px] transition-colors hover:opacity-80"
                  style={{ backgroundColor: ctrlBg, color: ctrlColor }} aria-label="Export chart data as CSV">
                  <Download className="w-3.5 h-3.5" />
                </CSVLink>
              )}
            </CardHeader>
            <CardContent>
              {loading ? <Skeleton className="w-full h-[300px]" /> : monthlyData.length > 0 ? (
                <ResponsiveContainer width="100%" height={300} debounce={0}>
                  <ComposedChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} />
                    <YAxis yAxisId="left" tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} unit={tempUnit} />
                    <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} unit="%" />
                    <Tooltip content={<CustomTooltip />} isAnimationActive={false} cursor={{ fill: "rgba(0,0,0,0.05)", stroke: "none" }} />
                    <Legend content={<CustomLegend />} />
                    <Bar yAxisId="left" dataKey="avgTemperature" name={`Avg Temp (${tempUnit})`} fill={CHART_COLORS.blue} fillOpacity={0.8} activeBar={{ fillOpacity: 1 }} isAnimationActive={false} radius={[2, 2, 0, 0]} />
                    <Line yAxisId="right" type="monotone" dataKey="avgHumidity" name="Avg Humidity (%)" stroke={CHART_COLORS.purple} strokeWidth={2} dot={false} isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : <div className="h-[300px] flex items-center justify-center text-muted-foreground">No data available</div>}
            </CardContent>
          </Card>
        </div>

        {/* ── Storm Event Log ── */}
        {(() => {
          const allEvents = stormEventsQuery.data ?? [];
          const filtered = eventFilter === "all" ? allEvents : allEvents.filter(e => e.confidence === eventFilter);
          const confirmedCount   = allEvents.filter(e => e.confidence === "confirmed").length;
          const modelOnlyCount   = allEvents.filter(e => e.confidence === "model_only").length;
          const possibleCount    = allEvents.filter(e => e.confidence === "possible").length;
          const stationOnlyCount = allEvents.filter(e => e.confidence === "station_only").length;

          const CONF_LABELS: Record<string, string> = {
            confirmed: "Confirmed", model_only: "Model Alert", possible: "Possible", station_only: "Station Only",
          };
          const CONF_COLORS: Record<string, string> = {
            confirmed: CHART_COLORS.red, model_only: CHART_COLORS.orange, possible: CHART_COLORS.yellow ?? "#eab308", station_only: CHART_COLORS.blue,
          };
          const CONF_BG: Record<string, string> = {
            confirmed: "rgba(239,68,68,0.10)", model_only: "rgba(249,115,22,0.10)", possible: "rgba(234,179,8,0.10)", station_only: "rgba(59,130,246,0.10)",
          };

          return (
            <Card className="mb-4">
              <CardHeader className="px-4 pt-4 pb-2 flex-row items-center justify-between space-y-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ color: CHART_COLORS.red }}>
                    <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                    <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                  </svg>
                  <CardTitle className="text-base">Storm Event Log</CardTitle>
                  <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: isDark ? "#334155" : "#f1f5f9", color: tickColor }}>
                    GFS Model × Station · {allEvents.length} events
                  </span>
                  {stormEventsQuery.isLoading && <span className="text-xs text-muted-foreground animate-pulse">loading…</span>}
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  {(["all","confirmed","model_only","possible","station_only"] as const).map(f => {
                    const count = f === "all" ? allEvents.length : f === "confirmed" ? confirmedCount : f === "model_only" ? modelOnlyCount : f === "possible" ? possibleCount : stationOnlyCount;
                    const label = f === "all" ? "All" : f === "confirmed" ? "Confirmed" : f === "model_only" ? "Model" : f === "possible" ? "Possible" : "Station";
                    const active = eventFilter === f;
                    return (
                      <button key={f} onClick={() => setEventFilter(f)}
                        className="text-[11px] px-2 py-0.5 rounded font-medium transition-colors"
                        style={{
                          backgroundColor: active ? (f === "all" ? (isDark ? "#334155" : "#e2e8f0") : CONF_BG[f]) : "transparent",
                          color: active ? (f === "all" ? tickColor : CONF_COLORS[f]) : (isDark ? "#94a3b8" : "#64748b"),
                          border: `1px solid ${active ? (f === "all" ? (isDark ? "#475569" : "#cbd5e1") : CONF_COLORS[f] + "55") : "transparent"}`,
                        }}>
                        {label} {count > 0 && <span className="opacity-70">({count})</span>}
                      </button>
                    );
                  })}
                </div>
              </CardHeader>
              <CardContent className="pb-4 px-4">
                {stormEventsQuery.isLoading ? (
                  <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
                ) : filtered.length === 0 ? (
                  <div className="h-24 flex items-center justify-center text-muted-foreground text-sm">No events matching this filter.</div>
                ) : (
                  <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
                    {filtered.map(ev => {
                      const riskColor = RISK_COLORS[ev.stormRisk] ?? RISK_COLORS[0];
                      const confColor = CONF_COLORS[ev.confidence] ?? CHART_COLORS.blue;
                      const confBg    = CONF_BG[ev.confidence]    ?? "transparent";
                      return (
                        <div key={ev.date} className="rounded-lg px-3 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2"
                          style={{ backgroundColor: isDark ? "#1e293b" : "#f8fafc", borderLeft: `3px solid ${confColor}` }}>
                          {/* Date + risk badge */}
                          <div className="flex items-center gap-2 min-w-[180px]">
                            <span className="text-sm font-mono font-semibold" style={{ color: isDark ? "#f1f5f9" : "#1e293b" }}>{ev.date}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded font-bold" style={{ backgroundColor: `${riskColor}22`, color: riskColor }}>
                              {RISK_LABELS[ev.stormRisk] ?? "—"} {ev.stormRisk > 0 && `(${ev.stormRisk})`}
                            </span>
                          </div>
                          {/* Confidence badge */}
                          <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold shrink-0"
                            style={{ backgroundColor: confBg, color: confColor }}>
                            {CONF_LABELS[ev.confidence]}
                          </span>
                          {/* Atmospheric params */}
                          <div className="flex items-center gap-3 flex-wrap text-[11px]" style={{ color: isDark ? "#94a3b8" : "#64748b" }}>
                            {ev.maxCape != null && ev.maxCape > 0 && (
                              <span title="Max CAPE">⚡ {ev.maxCape.toLocaleString()} J/kg</span>
                            )}
                            {ev.maxShear0_6km != null && ev.maxShear0_6km > 0 && (
                              <span title="0-6km shear">
                                ↕ {isImperial ? ev.maxShear0_6km : parseFloat((ev.maxShear0_6km * 1.60934).toFixed(1))}{windUnit}
                              </span>
                            )}
                            {ev.maxSrh0_3km != null && ev.maxSrh0_3km > 0 && (
                              <span title="0-3km SRH">↺ {ev.maxSrh0_3km} m²/s²</span>
                            )}
                            {ev.maxWindMph != null && (
                              <span title="Station max wind" style={{ color: ev.hasHighWind ? CHART_COLORS.orange : undefined }}>
                                💨 {isImperial ? ev.maxWindMph : parseFloat((ev.maxWindMph * 1.60934).toFixed(1))}{windUnit}
                              </span>
                            )}
                            {ev.minTempF != null && ev.hasFreeze && (
                              <span title="Near-freeze" style={{ color: CHART_COLORS.blue }}>
                                🧊 {isImperial ? ev.minTempF : parseFloat(((ev.minTempF - 32) * 5/9).toFixed(1))}{tempUnit}
                              </span>
                            )}
                            {ev.maxTempF != null && ev.hasHeat && (
                              <span title="Heat event" style={{ color: CHART_COLORS.red }}>
                                🌡 {isImperial ? ev.maxTempF : parseFloat(((ev.maxTempF - 32) * 5/9).toFixed(1))}{tempUnit}
                              </span>
                            )}
                            {ev.precipReadings > 0 && (
                              <span title="Precipitation readings">🌧 {ev.precipReadings}× precip</span>
                            )}
                            {ev.hasSevereCondition && ev.conditions.length > 0 && (
                              <span style={{ color: CHART_COLORS.purple ?? "#a855f7" }}>
                                {ev.conditions.find(c => /heavy|storm|thunder|extreme/i.test(c)) ?? ev.conditions[0]}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })()}

        {/* Anomaly & Alert Panel */}
        <Card className="mb-4">
          <CardHeader className="px-4 pt-4 pb-2 flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4" style={{ color: dangerCount > 0 ? CHART_COLORS.red : CHART_COLORS.blue }} />
              <CardTitle className="text-base">Weather Alerts</CardTitle>
              {!anomaliesQuery.isLoading && (
                <div className="flex items-center gap-1.5 ml-1">
                  {dangerCount > 0 && (
                    <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded" style={{ backgroundColor: "rgba(166,8,8,0.12)", color: CHART_COLORS.red }}>
                      {dangerCount} danger
                    </span>
                  )}
                  {warningCount > 0 && (
                    <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded" style={{ backgroundColor: "rgba(234,179,8,0.15)", color: "#b45309" }}>
                      {warningCount} warning
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 print:hidden">
              {/* Filter tabs */}
              <div className="flex items-center rounded-[6px] overflow-hidden h-[26px] text-[12px]" style={{ backgroundColor: ctrlBg }}>
                {(["all", "danger", "warning"] as const).map((f, i, arr) => (
                  <button
                    key={f}
                    onClick={() => setAlertFilter(f)}
                    className="px-2.5 h-full capitalize transition-colors"
                    style={{
                      backgroundColor: alertFilter === f ? (f === "danger" ? CHART_COLORS.red : f === "warning" ? "#b45309" : CHART_COLORS.blue) : "transparent",
                      color: alertFilter === f ? "#fff" : ctrlColor,
                      borderRight: i < arr.length - 1 ? `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)"}` : "none",
                    }}
                  >
                    {f}
                  </button>
                ))}
              </div>
              {!anomaliesQuery.isLoading && filteredAnomalies.length > 0 && (
                <CSVLink
                  data={filteredAnomalies}
                  filename="weather-alerts.csv"
                  className="flex items-center justify-center w-[26px] h-[26px] rounded-[6px] transition-colors hover:opacity-80"
                  style={{ backgroundColor: ctrlBg, color: ctrlColor }}
                  aria-label="Export alerts as CSV"
                >
                  <Download className="w-3.5 h-3.5" />
                </CSVLink>
              )}
            </div>
          </CardHeader>
          <CardContent className="pt-2">
            {anomaliesQuery.isLoading || anomaliesQuery.isFetching ? (
              <div className="space-y-2">
                {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
              </div>
            ) : filteredAnomalies.length === 0 ? (
              <div className="h-[100px] flex flex-col items-center justify-center gap-1 text-muted-foreground">
                <ShieldAlert className="w-6 h-6 opacity-30" />
                <span className="text-sm">No alerts for selected filter</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 max-h-[400px] overflow-y-auto pr-1">
                {filteredAnomalies.map((anomaly) => {
                  const isDanger = anomaly.severity === "danger";
                  const accentColor = isDanger ? CHART_COLORS.red : "#b45309";
                  const bgColor = isDanger
                    ? (isDark ? "rgba(166,8,8,0.15)" : "rgba(166,8,8,0.06)")
                    : (isDark ? "rgba(180,83,9,0.18)" : "rgba(234,179,8,0.08)");
                  const borderColor = isDanger
                    ? (isDark ? "rgba(166,8,8,0.4)" : "rgba(166,8,8,0.2)")
                    : (isDark ? "rgba(180,83,9,0.4)" : "rgba(234,179,8,0.3)");
                  const date = new Date(anomaly.time);
                  const formattedDate = date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
                  const formattedTime = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });

                  return (
                    <div
                      key={anomaly.id}
                      className="flex items-start gap-3 rounded-lg px-3 py-2.5 border"
                      style={{ backgroundColor: bgColor, borderColor }}
                    >
                      <div className="mt-0.5 shrink-0" style={{ color: accentColor }}>
                        {anomalyIcon(anomaly.type)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-bold uppercase tracking-wide" style={{ color: accentColor }}>
                            {anomaly.severity}
                          </span>
                          <span className="text-[11px] text-muted-foreground">·</span>
                          <span className="text-[11px] font-medium text-muted-foreground">{anomalyLabel(anomaly.type)}</span>
                          {formatAnomalyValue(anomaly) && (
                            <>
                              <span className="text-[11px] text-muted-foreground">·</span>
                              <span className="text-[11px] font-semibold" style={{ color: accentColor }}>
                                {formatAnomalyValue(anomaly)}
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-[13px] font-medium mt-0.5 truncate" title={anomalyDescription(anomaly)}>
                          {anomalyDescription(anomaly)}
                        </p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {formattedDate} at {formattedTime}
                          <span className="ml-1.5 opacity-60">({timeAgo(anomaly.time)})</span>
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Readings Table */}
        <Card>
          <CardHeader className="px-4 pt-4 pb-2 flex-row items-center justify-between space-y-0">
            <CardTitle className="text-base">Recent Readings</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-2 mt-4">
                <Skeleton className="h-10 w-full" />
                {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
              </div>
            ) : recentReadingsQuery.data ? (
              <div className="space-y-4 mt-4">
                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      {table.getHeaderGroups().map((headerGroup) => (
                        <TableRow key={headerGroup.id}>
                          {headerGroup.headers.map((header) => (
                            <TableHead key={header.id} onClick={header.column.getToggleSortingHandler()} className="cursor-pointer select-none">
                              <div className="flex items-center gap-2">
                                {flexRender(header.column.columnDef.header, header.getContext())}
                                {{ asc: " ▲", desc: " ▼" }[header.column.getIsSorted() as string] ?? null}
                              </div>
                            </TableHead>
                          ))}
                        </TableRow>
                      ))}
                    </TableHeader>
                    <TableBody>
                      {table.getRowModel().rows.length > 0 ? (
                        table.getRowModel().rows.map((row) => (
                          <TableRow key={row.id}>
                            {row.getVisibleCells().map((cell) => (
                              <TableCell key={cell.id} className="text-sm">
                                {flexRender(cell.column.columnDef.cell, cell.getContext())}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))
                      ) : (
                        <TableRow>
                          <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                            No recent readings found.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
                <div className="flex items-center justify-between">
                  <div className="text-sm text-muted-foreground">
                    Showing {table.getState().pagination.pageIndex * table.getState().pagination.pageSize + 1} to{" "}
                    {Math.min((table.getState().pagination.pageIndex + 1) * table.getState().pagination.pageSize, table.getFilteredRowModel().rows.length)}{" "}
                    of {table.getFilteredRowModel().rows.length} results
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>Previous</Button>
                    <Button variant="outline" size="sm" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>Next</Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-[200px] flex items-center justify-center text-muted-foreground">
                No recent readings available
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
