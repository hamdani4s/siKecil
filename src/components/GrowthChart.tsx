import React, { useEffect, useMemo, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { WHO_KEMENKES_STANDARDS } from '../data/whoKemenkesStandards';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import type { Gender, GrowthLog } from '../types/kia';

interface GrowthChartProps {
  gender: Gender;
  logs: GrowthLog[];
  metric: 'weight' | 'height';
  zoomRange: '0-24' | '24-60' | '0-60';
  disableZoomModal?: boolean;
}

export const GrowthChart: React.FC<GrowthChartProps> = ({
  gender,
  logs,
  metric,
  zoomRange,
  disableZoomModal = false,
}) => {
  const [hoveredLogId, setHoveredLogId] = useState<string | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);

  useBodyScrollLock(zoomOpen);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomOpen]);

  const [minMonth, maxMonth] =
    zoomRange === '0-24' ? [0, 24] : zoomRange === '24-60' ? [24, 60] : [0, 60];

  const standardPoints = useMemo(() => {
    const raw =
      metric === 'weight'
        ? WHO_KEMENKES_STANDARDS[gender].weight_for_age
        : WHO_KEMENKES_STANDARDS[gender].length_height_for_age;
    return raw.filter((p) => p.month >= minMonth && p.month <= maxMonth);
  }, [gender, metric, minMonth, maxMonth]);

  const filteredLogs = useMemo(() => {
    return [...logs]
      .filter(
        (l) =>
          l.age_months_at_record >= minMonth && l.age_months_at_record <= maxMonth
      )
      .sort((a, b) => a.age_months_at_record - b.age_months_at_record);
  }, [logs, minMonth, maxMonth]);

  const width = 820;
  const height = 380;
  const pad = { top: 24, right: 64, bottom: 44, left: 54 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const yMin = useMemo(() => {
    const minStd = Math.min(...standardPoints.map((p) => p.sd_neg3));
    const minLog = filteredLogs.length
      ? Math.min(
          ...filteredLogs.map((l) =>
            metric === 'weight' ? l.weight_kg : l.height_cm
          )
        )
      : minStd;
    return Math.floor(Math.min(minStd, minLog) - (metric === 'weight' ? 1 : 4));
  }, [standardPoints, filteredLogs, metric]);

  const yMax = useMemo(() => {
    const maxStd = Math.max(...standardPoints.map((p) => p.sd_pos3));
    const maxLog = filteredLogs.length
      ? Math.max(
          ...filteredLogs.map((l) =>
            metric === 'weight' ? l.weight_kg : l.height_cm
          )
        )
      : maxStd;
    return Math.ceil(Math.max(maxStd, maxLog) + (metric === 'weight' ? 1 : 5));
  }, [standardPoints, filteredLogs, metric]);

  const xScale = (month: number) =>
    pad.left + ((month - minMonth) / Math.max(1, maxMonth - minMonth)) * plotW;

  const yScale = (val: number) =>
    pad.top + plotH - ((val - yMin) / Math.max(1, yMax - yMin)) * plotH;

  const buildPath = (accessor: (p: (typeof standardPoints)[number]) => number) =>
    standardPoints
      .map(
        (p, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${xScale(p.month).toFixed(1)} ${yScale(accessor(p)).toFixed(1)}`
      )
      .join(' ');

  const normalZonePath = useMemo(() => {
    const upper = standardPoints.map(
      (p, idx) =>
        `${idx === 0 ? 'M' : 'L'} ${xScale(p.month).toFixed(1)} ${yScale(p.sd_pos2).toFixed(1)}`
    );
    const lower = [...standardPoints]
      .reverse()
      .map(
        (p) =>
          `L ${xScale(p.month).toFixed(1)} ${yScale(p.sd_neg2).toFixed(1)}`
      );
    return `${upper.join(' ')} ${lower.join(' ')} Z`;
  }, [standardPoints, yMin, yMax, minMonth, maxMonth]);

  const childLinePath = useMemo(() => {
    if (filteredLogs.length < 2) return '';
    return filteredLogs
      .map((l, idx) => {
        const val = metric === 'weight' ? l.weight_kg : l.height_cm;
        return `${idx === 0 ? 'M' : 'L'} ${xScale(l.age_months_at_record).toFixed(1)} ${yScale(val).toFixed(1)}`;
      })
      .join(' ');
  }, [filteredLogs, metric, yMin, yMax, minMonth, maxMonth]);

  const yTicks = useMemo(() => {
    const count = 6;
    const step = (yMax - yMin) / count;
    return Array.from({ length: count + 1 }, (_, i) =>
      Number((yMin + i * step).toFixed(1))
    );
  }, [yMin, yMax]);

  const xTicks = useMemo(() => {
    const step = zoomRange === '0-24' ? 3 : 6;
    const ticks: number[] = [];
    for (let m = minMonth; m <= maxMonth; m += step) {
      ticks.push(m);
    }
    return ticks;
  }, [minMonth, maxMonth, zoomRange]);

  const lastStd = standardPoints[standardPoints.length - 1];
  const hoveredLog = filteredLogs.find((l) => l.id === hoveredLogId) || null;

  const renderSvg = (inModal = false) => (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={`w-full min-w-[600px] h-auto select-none ${
        inModal || disableZoomModal ? '' : 'cursor-zoom-in'
      }`}
      role="img"
      aria-label={`Kurva pertumbuhan ${metric === 'weight' ? 'Berat Badan' : 'Panjang/Tinggi Badan'} menurut umur`}
      onClick={() => {
        if (!inModal && !disableZoomModal) setZoomOpen(true);
      }}
    >
      {/* Horizontal grid lines */}
      {yTicks.map((tick) => {
        const y = yScale(tick);
        return (
          <g key={tick}>
            <line
              x1={pad.left}
              y1={y}
              x2={width - pad.right}
              y2={y}
              stroke="#E2E8F0"
              strokeWidth={1}
            />
            <text
              x={pad.left - 8}
              y={y + 4}
              textAnchor="end"
              className="fill-slate-500 text-[11px] font-mono"
            >
              {tick}
            </text>
          </g>
        );
      })}

      {/* Vertical grid lines */}
      {xTicks.map((m) => {
        const x = xScale(m);
        return (
          <g key={m}>
            <line
              x1={x}
              y1={pad.top}
              x2={x}
              y2={height - pad.bottom}
              stroke="#F1F5F9"
              strokeWidth={1}
            />
            <text
              x={x}
              y={height - pad.bottom + 18}
              textAnchor="middle"
              className="fill-slate-500 text-[11px] font-mono"
            >
              {m}b
            </text>
          </g>
        );
      })}

      {/* Axis Labels */}
      <text
        x={pad.left + plotW / 2}
        y={height - 8}
        textAnchor="middle"
        className="fill-slate-600 text-[11px] font-medium"
      >
        Usia Anak (Bulan)
      </text>
      <text
        x={16}
        y={pad.top + plotH / 2}
        textAnchor="middle"
        transform={`rotate(-90 16 ${pad.top + plotH / 2})`}
        className="fill-slate-600 text-[11px] font-medium"
      >
        {metric === 'weight' ? 'Berat Badan (kg)' : 'Panjang / Tinggi (cm)'}
      </text>

      {/* Normal Shaded Zone (-2 SD to +2 SD) */}
      <path d={normalZonePath} fill="#16A34A" fillOpacity={0.08} />

      {/* WHO / Kemenkes Reference Curves */}
      <path
        d={buildPath((p) => p.sd_pos3)}
        fill="none"
        stroke="#DC2626"
        strokeWidth={1.4}
        strokeDasharray="4 4"
      />
      <path
        d={buildPath((p) => p.sd_pos2)}
        fill="none"
        stroke="#D97706"
        strokeWidth={1.5}
        strokeDasharray="3 3"
      />
      <path
        d={buildPath((p) => p.median)}
        fill="none"
        stroke="#16A34A"
        strokeWidth={2}
      />
      <path
        d={buildPath((p) => p.sd_neg2)}
        fill="none"
        stroke="#D97706"
        strokeWidth={1.5}
        strokeDasharray="3 3"
      />
      <path
        d={buildPath((p) => p.sd_neg3)}
        fill="none"
        stroke="#DC2626"
        strokeWidth={1.4}
        strokeDasharray="4 4"
      />

      {/* Right-edge SD labels */}
      {lastStd && (
        <g className="text-[10px] font-mono font-semibold">
          <text x={width - pad.right + 6} y={yScale(lastStd.sd_pos3) + 3} fill="#DC2626">
            +3 SD
          </text>
          <text x={width - pad.right + 6} y={yScale(lastStd.sd_pos2) + 3} fill="#D97706">
            +2 SD
          </text>
          <text x={width - pad.right + 6} y={yScale(lastStd.median) + 3} fill="#16A34A">
            Median
          </text>
          <text x={width - pad.right + 6} y={yScale(lastStd.sd_neg2) + 3} fill="#D97706">
            -2 SD
          </text>
          <text x={width - pad.right + 6} y={yScale(lastStd.sd_neg3) + 3} fill="#DC2626">
            -3 SD
          </text>
        </g>
      )}

      {/* Child trajectory line */}
      {childLinePath && (
        <path d={childLinePath} fill="none" stroke="#2E8B6E" strokeWidth={2.5} />
      )}

      {/* Child data points */}
      {filteredLogs.map((log) => {
        const val = metric === 'weight' ? log.weight_kg : log.height_cm;
        const cx = xScale(log.age_months_at_record);
        const cy = yScale(val);
        const isAlert = log.weight_trend_alert && metric === 'weight';
        const isSelected = hoveredLogId === log.id;
        return (
          <g
            key={log.id}
            onMouseEnter={() => setHoveredLogId(log.id)}
            onClick={(e) => {
              e.stopPropagation();
              setHoveredLogId(isSelected ? null : log.id);
            }}
            className="cursor-pointer"
          >
            <circle cx={cx} cy={cy} r={14} fill="transparent" />
            <circle
              cx={cx}
              cy={cy}
              r={isSelected ? 7.5 : isAlert ? 6.5 : 5.5}
              fill={isAlert ? '#DC2626' : '#2E8B6E'}
              stroke="#FFFFFF"
              strokeWidth={2}
            />
          </g>
        );
      })}
    </svg>
  );

  return (
    <div className="relative w-full space-y-2">
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="truncate">
          Ketuk titik untuk Z-Score · Geser di HP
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

      <div className="overflow-x-auto rounded-lg border border-slate-100 bg-white p-1">
        {renderSvg(false)}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-full bg-teal-700" />
            Pengukuran Anak
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-full bg-red-600" />
            Peringatan Tren BB / &lt;-2 SD
          </span>
        </div>
        <div className="text-slate-500">
          Standar Kemenkes RI / WHO ({gender === 'L' ? 'Laki-laki' : 'Perempuan'})
        </div>
      </div>

      {/* Hover/Click Detail Tooltip with Close Button */}
      {hoveredLog && (
        <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-3">
          <div className="font-medium text-slate-900">
            {hoveredLog.recorded_at} · Usia {hoveredLog.age_months_at_record} bln
          </div>
          <div className="font-mono tabular-nums flex flex-wrap items-center gap-4">
            <span>
              BB: <strong>{hoveredLog.weight_kg} kg</strong> (Z: {hoveredLog.z_score_bb_u})
            </span>
            <span>
              {hoveredLog.measurement_position === 'recumbent' ? 'PB' : 'TB'}:{' '}
              <strong>{hoveredLog.height_cm} cm</strong> (Z: {hoveredLog.z_score_pb_tb_u})
            </span>
            <span className="font-sans font-semibold text-teal-800">
              {hoveredLog.status_gizi}
            </span>
            <button
              type="button"
              onClick={() => setHoveredLogId(null)}
              aria-label="Tutup detail titik pertumbuhan"
              className="rounded p-0.5 text-slate-500 hover:bg-white hover:text-slate-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Enlarged Interactive Zoom Modal */}
      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-4 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Tampilan diperbesar kurva pertumbuhan"
          onClick={() => setZoomOpen(false)}
        >
          <div
            className="w-full max-w-5xl rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xl space-y-4 max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 shrink-0">
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-slate-900">
                  Kurva {metric === 'weight' ? 'Berat Badan / Umur' : 'Panjang / Tinggi / Umur'} ({zoomRange} bln)
                </h3>
                <p className="text-xs text-slate-500">
                  Ketuk titik pengukuran pada kurva untuk melihat Z-Score dan status gizi
                </p>
              </div>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                aria-label="Tutup perbesar kurva"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto overflow-x-auto overscroll-contain">{renderSvg(true)}</div>
            {hoveredLog && (
              <div className="rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs text-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>{hoveredLog.recorded_at}</strong> ({hoveredLog.age_months_at_record} bln) ·{' '}
                  BB <strong>{hoveredLog.weight_kg} kg</strong> (Z: {hoveredLog.z_score_bb_u}) ·{' '}
                  {hoveredLog.measurement_position === 'recumbent' ? 'PB' : 'TB'}{' '}
                  <strong>{hoveredLog.height_cm} cm</strong> (Z: {hoveredLog.z_score_pb_tb_u}) ·{' '}
                  <strong>{hoveredLog.status_gizi}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setHoveredLogId(null)}
                  className="text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
