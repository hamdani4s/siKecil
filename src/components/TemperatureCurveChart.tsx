import React, { useEffect, useId, useMemo, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';

export interface TemperaturePoint {
  id: string;
  logged_at: string;
  temperature_c: number;
  medication_label?: string;
}

interface TemperatureCurveChartProps {
  points: TemperaturePoint[];
  emptyMessage?: string;
  disableZoomModal?: boolean;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function formatDateShort(dateIso: string): string {
  const mIdx = Number(dateIso.slice(5, 7)) - 1;
  const dd = dateIso.slice(8, 10);
  if (!dd || mIdx < 0 || mIdx > 11) return dateIso;
  return `${dd} ${MONTH_SHORT[mIdx]}`;
}

function formatHourOnly(loggedAt: string): string {
  const timePart = loggedAt.slice(11, 16);
  return timePart || loggedAt.slice(0, 10);
}

export const TemperatureCurveChart: React.FC<TemperatureCurveChartProps> = ({
  points,
  emptyMessage = 'Belum ada titik suhu pada rentang waktu ini.',
  disableZoomModal = false,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const rawUid = useId();
  const gradId = `temp-zone-grad-${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  useBodyScrollLock(zoomOpen);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomOpen]);

  const sorted = useMemo(
    () => [...points].sort((a, b) => a.logged_at.localeCompare(b.logged_at)),
    [points]
  );

  const chart = useMemo(() => {
    if (sorted.length === 0) return null;
    const stepPx = 64;
    const pad = { top: 44, right: 34, bottom: 36, left: 50 };
    const innerPadX = 22;
    const w = Math.max(
      560,
      pad.left + pad.right + innerPadX * 2 + Math.max(1, sorted.length - 1) * stepPx + 20
    );
    const h = 235;
    const plotW = w - pad.left - pad.right;
    const usableW = Math.max(40, plotW - innerPadX * 2);
    const plotH = h - pad.top - pad.bottom;
    const minT = 35.5;
    const maxT = 41.0;

    const xFor = (idx: number) =>
      sorted.length === 1
        ? pad.left + plotW / 2
        : pad.left + innerPadX + (idx / (sorted.length - 1)) * usableW;

    const yFor = (val: number) =>
      pad.top +
      plotH -
      ((Math.max(minT, Math.min(maxT, val)) - minT) / (maxT - minT)) * plotH;

    const line = sorted
      .map(
        (v, i) =>
          `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(v.temperature_c).toFixed(1)}`
      )
      .join(' ');

    // Group consecutive indices by calendar date for TOP date headers
    const dayGroups: Array<{
      dateIso: string;
      label: string;
      startIdx: number;
      endIdx: number;
      bandX1: number;
      bandX2: number;
      centerX: number;
    }> = [];

    sorted.forEach((pt, idx) => {
      const dateIso = pt.logged_at.slice(0, 10);
      const prev = dayGroups[dayGroups.length - 1];
      if (!prev || prev.dateIso !== dateIso) {
        dayGroups.push({
          dateIso,
          label: formatDateShort(dateIso),
          startIdx: idx,
          endIdx: idx,
          bandX1: 0,
          bandX2: 0,
          centerX: 0,
        });
      } else {
        prev.endIdx = idx;
      }
    });

    dayGroups.forEach((grp, gIdx) => {
      const xStart =
        gIdx === 0
          ? pad.left
          : (xFor(grp.startIdx - 1) + xFor(grp.startIdx)) / 2;
      const xEnd =
        gIdx === dayGroups.length - 1
          ? w - pad.right
          : (xFor(grp.endIdx) + xFor(grp.endIdx + 1)) / 2;
      grp.bandX1 = xStart;
      grp.bandX2 = xEnd;
      grp.centerX = (xStart + xEnd) / 2;
    });

    return { w, h, pad, plotW, plotH, xFor, yFor, line, dayGroups };
  }, [sorted]);

  if (!chart) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
        {emptyMessage}
      </div>
    );
  }

  const selectedPoint = sorted.find((p) => p.id === selectedId) || null;

  const renderSvg = (scaleFactor = 1) => (
    <svg
      viewBox={`0 0 ${chart.w} ${chart.h}`}
      style={{ width: `${Math.round(chart.w * scaleFactor)}px`, minWidth: '100%' }}
      className={`h-auto select-none ${disableZoomModal ? '' : 'cursor-zoom-in'}`}
      role="img"
      aria-label="Grafik kurva suhu tubuh anak berdasarkan jam"
      onClick={() => {
        if (!zoomOpen && !disableZoomModal) setZoomOpen(true);
      }}
    >
      <defs>
        <linearGradient
          id={gradId}
          gradientUnits="userSpaceOnUse"
          x1={0}
          y1={chart.pad.top}
          x2={0}
          y2={chart.pad.top + chart.plotH}
        >
          <stop offset="0%" stopColor="#DC2626" />
          <stop offset="44%" stopColor="#DC2626" />
          <stop offset="46.5%" stopColor="#D97706" />
          <stop offset="62.5%" stopColor="#D97706" />
          <stop offset="65%" stopColor="#16A34A" />
          <stop offset="100%" stopColor="#16A34A" />
        </linearGradient>
      </defs>

      {/* Alternating day background bands & TOP date labels */}
      {chart.dayGroups.map((grp, idx) => (
        <g key={`${grp.dateIso}_${grp.startIdx}`}>
          <rect
            x={grp.bandX1}
            y={chart.pad.top}
            width={Math.max(1, grp.bandX2 - grp.bandX1)}
            height={chart.plotH}
            fill={idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC'}
          />
          {idx > 0 && (
            <line
              x1={grp.bandX1}
              y1={8}
              x2={grp.bandX1}
              y2={chart.h - chart.pad.bottom}
              stroke="#CBD5E1"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
          )}
          <rect
            x={Math.max(chart.pad.left, grp.centerX - 28)}
            y={7}
            width={56}
            height={18}
            rx={5}
            fill="#EAF6F1"
            stroke="#A7F3D0"
            strokeWidth={0.8}
          />
          <text
            x={grp.centerX}
            y={19.5}
            textAnchor="middle"
            className="fill-teal-900 text-[10px] font-bold font-mono"
          >
            {grp.label}
          </text>
        </g>
      ))}

      {/* Soft Fever-Zone Background Bands */}
      <rect
        x={chart.pad.left}
        y={chart.pad.top}
        width={chart.plotW}
        height={Math.max(0, chart.yFor(38.5) - chart.pad.top)}
        fill="#FEE2E2"
        fillOpacity={0.35}
      />
      <rect
        x={chart.pad.left}
        y={chart.yFor(38.5)}
        width={chart.plotW}
        height={Math.max(0, chart.yFor(37.5) - chart.yFor(38.5))}
        fill="#FEF3C7"
        fillOpacity={0.35}
      />
      <rect
        x={chart.pad.left}
        y={chart.yFor(37.5)}
        width={chart.plotW}
        height={Math.max(0, chart.pad.top + chart.plotH - chart.yFor(37.5))}
        fill="#DCFCE7"
        fillOpacity={0.28}
      />

      {/* Horizontal temperature threshold lines */}
      {[36.5, 37.5, 38.5, 39.5, 40.5].map((t) => (
        <g key={t}>
          <line
            x1={chart.pad.left}
            y1={chart.yFor(t)}
            x2={chart.w - chart.pad.right}
            y2={chart.yFor(t)}
            stroke={
              t >= 38.5 ? '#FCA5A5' : t === 37.5 ? '#FCD34D' : '#CBD5E1'
            }
            strokeDasharray={t === 37.5 || t >= 38.5 ? '4 4' : undefined}
          />
          <text
            x={chart.pad.left - 8}
            y={chart.yFor(t) + 4}
            textAnchor="end"
            className="fill-slate-500 text-[10px] font-mono"
          >
            {t.toFixed(1)}°
          </text>
        </g>
      ))}

      {/* Temperature trajectory line colored by fever zone gradient */}
      {sorted.length > 1 && (
        <path
          d={chart.line}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={2.75}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Data points + temperature value + BOTTOM hour only */}
      {sorted.map((v, i) => {
        const x = chart.xFor(i);
        const y = chart.yFor(v.temperature_c);
        const isSelected = selectedId === v.id;
        const dotColor =
          v.temperature_c >= 38.5
            ? '#DC2626'
            : v.temperature_c >= 37.5
            ? '#D97706'
            : '#16A34A';
        return (
          <g
            key={v.id}
            className="cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedId(isSelected ? null : v.id);
            }}
          >
            {/* Larger touch target */}
            <circle cx={x} cy={y} r={15} fill="transparent" />
            {isSelected && (
              <circle
                cx={x}
                cy={y}
                r={9}
                fill={dotColor}
                fillOpacity={0.18}
              />
            )}
            <circle
              cx={x}
              cy={y}
              r={isSelected ? 6.5 : 5.2}
              fill={dotColor}
              stroke="#FFFFFF"
              strokeWidth={2}
            />
            <text
              x={x}
              y={y - 10}
              textAnchor="middle"
              fill={dotColor}
              className="text-[10px] font-mono font-bold"
            >
              {v.temperature_c.toFixed(1)}°
            </text>
            <text
              x={x}
              y={chart.h - 12}
              textAnchor="middle"
              className={`text-[10px] font-mono ${
                isSelected ? 'fill-teal-800 font-bold' : 'fill-slate-600'
              }`}
            >
              {formatHourOnly(v.logged_at)}
            </text>
          </g>
        );
      })}
    </svg>
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="truncate">
          Tanggal di atas · Jam di bawah · Ketuk titik
        </span>
        {!disableZoomModal && (
          <button
            type="button"
            onClick={() => setZoomOpen(true)}
            className="inline-flex items-center gap-1 h-7 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Maximize2 className="w-3 h-3" />
            Perbesar
          </button>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white p-2">
        {renderSvg(1)}
      </div>

      {selectedPoint && (
        <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-3.5 py-2 text-xs text-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-mono font-semibold text-slate-900">
              {formatDateShort(selectedPoint.logged_at.slice(0, 10))} ·{' '}
              {formatHourOnly(selectedPoint.logged_at)}
            </span>
            <span className="font-mono font-bold text-teal-900">
              Suhu: {selectedPoint.temperature_c.toFixed(1)}°C
            </span>
            {selectedPoint.medication_label && (
              <span className="text-teal-800 font-medium">
                Obat: {selectedPoint.medication_label}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="text-slate-500 hover:text-slate-800 cursor-pointer"
            aria-label="Tutup detail titik suhu"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-600" />
          Normal (&lt;37.5°C)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-600" />
          Subfebris (37.5–38.4°C)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-600" />
          Demam Tinggi (≥38.5°C)
        </span>
      </div>

      {/* Enlarged Interactive Zoom Modal */}
      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-4 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Tampilan diperbesar kurva suhu anak"
          onClick={() => setZoomOpen(false)}
        >
          <div
            className="w-full max-w-5xl rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xl space-y-4 max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 shrink-0">
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-slate-900">
                  Kurva Suhu Anak Sesuai Jam
                </h3>
                <p className="text-xs text-slate-500">
                  Geser ke samping bila data lebih dari beberapa hari · Ketuk titik untuk detail suhu &amp; obat
                </p>
              </div>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                aria-label="Tutup perbesar grafik"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto overflow-x-auto overscroll-contain rounded-lg border border-slate-200 bg-white p-3">
              {renderSvg(1.18)}
            </div>
            {selectedPoint && (
              <div className="rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs text-slate-800">
                <strong>
                  {formatDateShort(selectedPoint.logged_at.slice(0, 10))} ·{' '}
                  {formatHourOnly(selectedPoint.logged_at)}
                </strong>{' '}
                — Suhu <strong>{selectedPoint.temperature_c.toFixed(1)}°C</strong>
                {selectedPoint.medication_label
                  ? ` · Obat: ${selectedPoint.medication_label}`
                  : ''}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
