import type { ReportType, SharedReportSummaryPayload } from '../types/kia';

export interface GeneratedSymptomImage {
  blob: Blob;
  dataUrl: string;
  filename: string;
  whatsappText: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  if (!text.trim()) return [];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatShortDate(iso: string): string {
  const d = iso.slice(0, 10);
  if (d.length === 10) {
    return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  }
  return d;
}

export async function generateSymptomShareImage(
  payload: SharedReportSummaryPayload,
  windowDays: 1 | 3 | 7,
  reportType: ReportType = 'illness_episode'
): Promise<GeneratedSymptomImage> {
  const width = 1000;
  const padX = 36;
  const contentW = width - padX * 2;
  const dpr = 2;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('Browser tidak mendukung pembuatan gambar canvas.');
  }

  const ep = payload.episode_summary;
  const includeGrowth =
    (reportType === 'growth_kia' || reportType === 'all_in_one') &&
    Boolean(payload.growth_summary);
  const includeIllness =
    reportType === 'illness_episode' || reportType === 'all_in_one' || Boolean(ep);

  const vitalsNewestFirst = ep?.vitals || [];
  const vitalsChrono = [...vitalsNewestFirst].sort((a, b) =>
    a.logged_at.localeCompare(b.logged_at)
  );

  // Measure child identity card
  mCtx.font = '500 13px system-ui, -apple-system, sans-serif';
  const allergyText = payload.allergies.length
    ? payload.allergies.join(', ')
    : 'Tidak ada catatan alergi';
  const childLine2 = `Kelamin: ${payload.gender === 'L' ? 'Laki-laki (L)' : 'Perempuan (P)'}  ·  Usia: ${payload.age_label}  ·  Gol. Darah: ${payload.blood_type}  ·  Alergi: ${allergyText}`;
  const childLine2Wrapped = wrapText(mCtx, childLine2, contentW - 36);

  const immText = `Imunisasi (${payload.immunizations_completed.length}): ${
    payload.immunizations_completed.length
      ? payload.immunizations_completed.join(', ')
      : 'Belum ada catatan'
  }`;
  const immWrapped = includeGrowth
    ? wrapText(mCtx, immText, contentW - 36)
    : [];

  const redFlagsWrapped =
    includeIllness && ep && ep.red_flags.length > 0
      ? wrapText(
          mCtx,
          `Tanda Bahaya Terdeteksi: ${ep.red_flags.join('; ')}`,
          contentW - 44
        )
      : [];

  // Executive Clinical Snapshot metrics for Illness
  let maxVital = vitalsNewestFirst[0] || null;
  for (const v of vitalsNewestFirst) {
    if (!maxVital || v.temperature_c > maxVital.temperature_c) {
      maxVital = v;
    }
  }
  const latestVital = vitalsNewestFirst[0] || null;
  const latestMedVital = vitalsNewestFirst.find((v) => Boolean(v.med)) || null;

  // Table column widths for compact Vital Logs table
  // Total = contentW (928px)
  const colW = {
    time: 78,
    temp: 108,
    symptoms: 214,
    med: 162,
    hydration: 204,
    notes: contentW - (78 + 108 + 214 + 162 + 204), // 162
  };

  interface MeasuredVitalRow {
    kind: 'date' | 'row';
    dateLabel?: string;
    timeStr?: string;
    tempLabel?: string;
    tempColor?: string;
    siteRrLabel?: string;
    symptomLines?: string[];
    medLines?: string[];
    hydrationLines?: string[];
    noteLines?: string[];
    rowIndex?: number;
    height: number;
  }

  const measuredRows: MeasuredVitalRow[] = [];
  if (includeIllness && vitalsNewestFirst.length > 0) {
    let lastDate = '';
    let zebra = 0;
    for (const v of vitalsNewestFirst) {
      const dateIso = v.logged_at.slice(0, 10);
      if (dateIso !== lastDate) {
        lastDate = dateIso;
        measuredRows.push({
          kind: 'date',
          dateLabel: formatShortDate(dateIso),
          height: 28,
        });
      }

      const timeStr = (v.logged_at.split('T')[1] || '').slice(0, 5) || '-';
      const tempColor =
        v.temperature_c >= 38.5
          ? '#DC2626'
          : v.temperature_c >= 37.5
          ? '#D97706'
          : '#16A34A';

      mCtx.font = '400 12px system-ui, -apple-system, sans-serif';
      const symptomLines = wrapText(
        mCtx,
        v.symptoms.length > 0 ? v.symptoms.join(', ') : '-',
        colW.symptoms - 14
      );
      const medLines = wrapText(mCtx, v.med || '-', colW.med - 14);
      const hydrationLines = wrapText(
        mCtx,
        v.hydration || '-',
        colW.hydration - 14
      );
      const noteLines = wrapText(mCtx, v.notes || '-', colW.notes - 14);

      const maxLines = Math.max(
        symptomLines.length,
        medLines.length,
        hydrationLines.length,
        noteLines.length,
        v.rr_bpm > 0 ? 2 : 1
      );
      const rowH = Math.max(32, maxLines * 15 + 14);

      measuredRows.push({
        kind: 'row',
        timeStr,
        tempLabel: `${v.temperature_c.toFixed(1)}°C`,
        tempColor,
        siteRrLabel:
          v.rr_bpm > 0 ? `${v.site} · ${v.rr_bpm}x/m` : v.site || '',
        symptomLines,
        medLines,
        hydrationLines,
        noteLines,
        rowIndex: zebra++,
        height: rowH,
      });
    }
  }

  // Growth summary section measurements
  const growthRows = includeGrowth ? (payload.growth_summary || []).slice(0, 10) : [];
  mCtx.font = '400 12.5px system-ui, -apple-system, sans-serif';
  const nutLines =
    includeGrowth && payload.nutrition_advice
      ? wrapText(mCtx, `Rekomendasi Gizi/PMBA: ${payload.nutrition_advice}`, contentW - 32)
      : [];

  // Calculate layout heights dynamically
  const headerH = 84;
  const childCardH =
    52 +
    childLine2Wrapped.length * 18 +
    (immWrapped.length > 0 ? immWrapped.length * 18 + 4 : 0) +
    (includeIllness && ep ? 26 : 0);

  const redFlagCardH =
    redFlagsWrapped.length > 0 ? 24 + redFlagsWrapped.length * 17 + 12 : 0;

  // Growth block height
  const growthRowH = 30;
  const growthBlockH = includeGrowth
    ? 44 +
      (growthRows.length > 0 ? 30 + growthRows.length * growthRowH : 44) +
      (payload.latest_kpsp ? 32 : 0) +
      (nutLines.length > 0 ? nutLines.length * 17 + 18 : 0) +
      14
    : 0;

  // Illness block heights
  const kpiStripH = includeIllness && vitalsChrono.length > 0 ? 78 : 0;
  const chartSectionH = includeIllness ? (vitalsChrono.length > 0 ? 290 : 96) : 0;
  const tableHeaderBarH = 30;
  const tableTitleH = 34;
  const tableBodyH =
    measuredRows.length > 0
      ? tableHeaderBarH + measuredRows.reduce((s, r) => s + r.height, 0)
      : 54;
  const illnessTableSectionH = includeIllness ? tableTitleH + tableBodyH : 0;

  const footerH = 44;

  const totalH =
    headerH +
    18 +
    childCardH +
    14 +
    (redFlagCardH > 0 ? redFlagCardH + 14 : 0) +
    (growthBlockH > 0 ? growthBlockH + 16 : 0) +
    (kpiStripH > 0 ? kpiStripH + 14 : 0) +
    (chartSectionH > 0 ? chartSectionH + 16 : 0) +
    (illnessTableSectionH > 0 ? illnessTableSectionH + 12 : 0) +
    footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = totalH * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal menginisialisasi kanvas gambar.');
  }
  ctx.scale(dpr, dpr);

  // Page Background
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, width, totalH);

  // Header
  ctx.fillStyle = '#2E8B6E';
  ctx.fillRect(0, 0, width, headerH);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 21px system-ui, -apple-system, sans-serif';
  const mainHeaderTitle =
    reportType === 'growth_kia'
      ? 'SiKecil — Laporan Tumbuh Kembang & Gizi Anak'
      : reportType === 'all_in_one'
      ? 'SiKecil — Ringkasan Kesehatan Anak Lengkap'
      : 'SiKecil — Rekaman Suhu & Gejala Anak';
  ctx.fillText(mainHeaderTitle, padX, 36);

  ctx.fillStyle = '#D1FAE5';
  ctx.font = '600 12.5px system-ui, -apple-system, sans-serif';
  const subHeader =
    reportType === 'growth_kia'
      ? `Standar Kemenkes RI / WHO  ·  Dicetak: ${new Date().toLocaleString('id-ID')}`
      : `Rentang Suhu: ${windowDays} Hari Terakhir  ·  Dicetak: ${new Date().toLocaleString('id-ID')}`;
  ctx.fillText(subHeader, padX, 60);

  let y = headerH + 18;

  // Child Identity Card
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, padX, y, contentW, childCardH, 12);
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 17px system-ui, -apple-system, sans-serif';
  ctx.fillText(payload.child_name, padX + 18, y + 28);

  ctx.fillStyle = '#475569';
  ctx.font = '500 13px system-ui, -apple-system, sans-serif';
  let cy = y + 50;
  childLine2Wrapped.forEach((line) => {
    ctx.fillText(line, padX + 18, cy);
    cy += 18;
  });

  if (immWrapped.length > 0) {
    cy += 4;
    ctx.fillStyle = '#334155';
    immWrapped.forEach((line) => {
      ctx.fillText(line, padX + 18, cy);
      cy += 18;
    });
  }

  if (includeIllness && ep) {
    ctx.fillStyle = '#0F766E';
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    const statusTxt = ep.status === 'active' ? 'Masih Berlangsung' : 'Selesai';
    ctx.fillText(
      `Keluhan: ${ep.title}  ·  Status: ${statusTxt}  ·  ${vitalsNewestFirst.length} catatan`,
      padX + 18,
      cy + 6
    );
  }

  y += childCardH + 14;

  // Red Flags Banner
  if (redFlagCardH > 0) {
    ctx.fillStyle = '#FEF2F2';
    drawRoundedRect(ctx, padX, y, contentW, redFlagCardH, 10);
    ctx.fill();
    ctx.strokeStyle = '#FCA5A5';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#991B1B';
    ctx.font = '700 12.5px system-ui, -apple-system, sans-serif';
    let ry = y + 22;
    redFlagsWrapped.forEach((line) => {
      ctx.fillText(line, padX + 18, ry);
      ry += 17;
    });
    y += redFlagCardH + 14;
  }

  // Growth & KIA Section (for growth_kia / all_in_one)
  if (includeGrowth) {
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, padX, y, contentW, growthBlockH, 12);
    ctx.fill();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 14.5px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      'Ringkasan Tumbuh Kembang & Z-Score (Kemenkes RI / WHO)',
      padX + 18,
      y + 27
    );

    let gy = y + 42;
    if (growthRows.length === 0) {
      ctx.fillStyle = '#64748B';
      ctx.font = '400 13px system-ui, -apple-system, sans-serif';
      ctx.fillText('Belum ada catatan pengukuran anak.', padX + 18, gy + 18);
      gy += 44;
    } else {
      const gxCols = [
        padX + 18,
        padX + 132,
        padX + 218,
        padX + 318,
        padX + 422,
        padX + 522,
        padX + 628,
      ];

      ctx.fillStyle = '#F1F5F9';
      ctx.fillRect(padX + 12, gy, contentW - 24, 28);
      ctx.fillStyle = '#334155';
      ctx.font = '700 11.5px system-ui, -apple-system, sans-serif';
      ctx.fillText('Tanggal', gxCols[0], gy + 18);
      ctx.fillText('Usia', gxCols[1], gy + 18);
      ctx.fillText('BB (kg)', gxCols[2], gy + 18);
      ctx.fillText('PB/TB (cm)', gxCols[3], gy + 18);
      ctx.fillText('Z BB/U', gxCols[4], gy + 18);
      ctx.fillText('Z PB/U', gxCols[5], gy + 18);
      ctx.fillText('Status Gizi', gxCols[6], gy + 18);
      gy += 30;

      growthRows.forEach((row, idx) => {
        if (idx % 2 === 1) {
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(padX + 12, gy, contentW - 24, growthRowH);
        }
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(padX + 12, gy + growthRowH);
        ctx.lineTo(padX + contentW - 12, gy + growthRowH);
        ctx.stroke();

        ctx.fillStyle = '#0F172A';
        ctx.font = '600 12px ui-monospace, monospace';
        ctx.fillText(formatShortDate(row.recorded_at), gxCols[0], gy + 19);
        ctx.font = '500 12px ui-monospace, monospace';
        ctx.fillStyle = '#334155';
        ctx.fillText(`${row.age_months} bln`, gxCols[1], gy + 19);
        ctx.fillText(row.weight_kg.toFixed(2), gxCols[2], gy + 19);
        ctx.fillText(row.height_cm.toFixed(1), gxCols[3], gy + 19);
        ctx.fillText(row.z_bb_u.toFixed(2), gxCols[4], gy + 19);
        ctx.fillText(row.z_pb_u.toFixed(2), gxCols[5], gy + 19);

        ctx.fillStyle = row.trend_alert ? '#B45309' : '#0F766E';
        ctx.font = '600 12px system-ui, -apple-system, sans-serif';
        const statusLabel = row.trend_alert
          ? `${row.status_gizi} (!)`
          : row.status_gizi;
        ctx.fillText(statusLabel.slice(0, 32), gxCols[6], gy + 19);
        gy += growthRowH;
      });
    }

    if (payload.latest_kpsp) {
      gy += 10;
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 12.5px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        `KPSP Terakhir (${formatShortDate(payload.latest_kpsp.checked_at)} · Usia ${payload.latest_kpsp.age_group_months} bln): ${payload.latest_kpsp.result_status} (${payload.latest_kpsp.yes_count}/${payload.latest_kpsp.total_count} Ya)`,
        padX + 18,
        gy + 12
      );
      gy += 22;
    }

    if (nutLines.length > 0) {
      gy += 8;
      ctx.fillStyle = '#334155';
      ctx.font = '400 12.5px system-ui, -apple-system, sans-serif';
      nutLines.forEach((line) => {
        ctx.fillText(line, padX + 18, gy + 12);
        gy += 17;
      });
    }

    y += growthBlockH + 16;
  }

  // Executive Clinical Snapshot KPI Strip (4 Quick Boxes)
  if (includeIllness && vitalsChrono.length > 0) {
    const gap = 12;
    const cardW = (contentW - gap * 3) / 4;

    const kpis = [
      {
        label: 'SUHU TERTINGGI',
        value: maxVital ? `${maxVital.temperature_c.toFixed(1)}°C` : '-',
        sub: maxVital
          ? `${formatShortDate(maxVital.logged_at)} ${(maxVital.logged_at.split('T')[1] || '').slice(0, 5)}`
          : '',
        accent:
          maxVital && maxVital.temperature_c >= 38.5
            ? '#DC2626'
            : maxVital && maxVital.temperature_c >= 37.5
            ? '#D97706'
            : '#16A34A',
        bg: maxVital && maxVital.temperature_c >= 38.5 ? '#FEF2F2' : '#FFFFFF',
      },
      {
        label: 'SUHU TERAKHIR',
        value: latestVital ? `${latestVital.temperature_c.toFixed(1)}°C` : '-',
        sub: latestVital
          ? `${formatShortDate(latestVital.logged_at)} ${(latestVital.logged_at.split('T')[1] || '').slice(0, 5)}`
          : '',
        accent:
          latestVital && latestVital.temperature_c >= 38.5
            ? '#DC2626'
            : latestVital && latestVital.temperature_c >= 37.5
            ? '#D97706'
            : '#16A34A',
        bg: '#FFFFFF',
      },
      {
        label: 'OBAT TERAKHIR',
        value: latestMedVital?.med ? latestMedVital.med.slice(0, 22) : 'Belum ada',
        sub: latestMedVital
          ? `${formatShortDate(latestMedVital.logged_at)} ${(latestMedVital.logged_at.split('T')[1] || '').slice(0, 5)}`
          : 'Tidak ada catatan obat',
        accent: '#0F172A',
        bg: '#FFFFFF',
      },
      {
        label: 'TANDA BAHAYA',
        value:
          ep && ep.red_flags.length > 0
            ? `${ep.red_flags.length} Peringatan`
            : 'Aman',
        sub:
          ep && ep.red_flags.length > 0
            ? 'Perlu evaluasi dokter'
            : `${vitalsNewestFirst.length} log dalam ${windowDays} hari`,
        accent: ep && ep.red_flags.length > 0 ? '#DC2626' : '#0F766E',
        bg: ep && ep.red_flags.length > 0 ? '#FEF2F2' : '#F0FDF4',
      },
    ];

    kpis.forEach((k, idx) => {
      const kx = padX + idx * (cardW + gap);
      ctx.fillStyle = k.bg;
      drawRoundedRect(ctx, kx, y, cardW, kpiStripH, 10);
      ctx.fill();
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.font = '700 10.5px system-ui, -apple-system, sans-serif';
      ctx.fillText(k.label, kx + 14, y + 20);

      ctx.fillStyle = k.accent;
      ctx.font =
        idx === 2
          ? '700 14px system-ui, -apple-system, sans-serif'
          : '800 19px ui-monospace, monospace';
      ctx.fillText(k.value, kx + 14, y + 46);

      ctx.fillStyle = '#475569';
      ctx.font = '500 11px system-ui, -apple-system, sans-serif';
      ctx.fillText(k.sub.slice(0, 30), kx + 14, y + 65);
    });

    y += kpiStripH + 14;
  }

  // Temperature Curve Section with Soft Fever-Zone Background Bands
  if (includeIllness) {
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, padX, y, contentW, chartSectionH, 12);
    ctx.fill();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 14.5px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `Kurva Suhu Anak Sesuai Jam (${windowDays} Hari Terakhir)`,
      padX + 18,
      y + 26
    );

    if (vitalsChrono.length === 0) {
      ctx.fillStyle = '#64748B';
      ctx.font = '400 13px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        `Belum ada catatan suhu pada rentang ${windowDays} hari terakhir.`,
        padX + 18,
        y + 62
      );
    } else {
      const plotX = padX + 56;
      const plotY = y + 60;
      const plotW = contentW - 78;
      const innerPadX = 24;
      const usableW = Math.max(60, plotW - innerPadX * 2);
      const plotH = 158;
      const minT = 35.5;
      const maxT = 41.0;

      const xFor = (i: number) =>
        vitalsChrono.length === 1
          ? plotX + plotW / 2
          : plotX + innerPadX + (i / (vitalsChrono.length - 1)) * usableW;
      const yFor = (t: number) =>
        plotY +
        plotH -
        ((Math.max(minT, Math.min(maxT, t)) - minT) / (maxT - minT)) * plotH;

      // Fever-zone background bands
      const y385 = yFor(38.5);
      const y375 = yFor(37.5);
      // High fever (>=38.5)
      ctx.fillStyle = 'rgba(254, 226, 226, 0.55)';
      ctx.fillRect(plotX, plotY, plotW, y385 - plotY);
      // Subfebris (37.5 - 38.4)
      ctx.fillStyle = 'rgba(254, 243, 199, 0.55)';
      ctx.fillRect(plotX, y385, plotW, y375 - y385);
      // Normal (<37.5)
      ctx.fillStyle = 'rgba(220, 252, 231, 0.45)';
      ctx.fillRect(plotX, y375, plotW, plotY + plotH - y375);

      // Day group top date headers
      const dayGroups: Array<{
        dateIso: string;
        label: string;
        startIdx: number;
        endIdx: number;
      }> = [];
      vitalsChrono.forEach((v, idx) => {
        const dateIso = v.logged_at.slice(0, 10);
        const prev = dayGroups[dayGroups.length - 1];
        if (!prev || prev.dateIso !== dateIso) {
          dayGroups.push({
            dateIso,
            label: `${dateIso.slice(8, 10)}/${dateIso.slice(5, 7)}`,
            startIdx: idx,
            endIdx: idx,
          });
        } else {
          prev.endIdx = idx;
        }
      });

      dayGroups.forEach((grp, gIdx) => {
        const xStart =
          gIdx === 0 ? plotX : (xFor(grp.startIdx - 1) + xFor(grp.startIdx)) / 2;
        const xEnd =
          gIdx === dayGroups.length - 1
            ? plotX + plotW
            : (xFor(grp.endIdx) + xFor(grp.endIdx + 1)) / 2;

        if (gIdx > 0) {
          ctx.strokeStyle = '#CBD5E1';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(xStart, plotY - 20);
          ctx.lineTo(xStart, plotY + plotH);
          ctx.stroke();
        }
        ctx.fillStyle = '#0F766E';
        ctx.font = '700 11.5px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(grp.label, (xStart + xEnd) / 2, plotY - 6);
      });
      ctx.textAlign = 'left';

      // Gridlines
      [36.5, 37.5, 38.5, 39.5, 40.5].forEach((val) => {
        const gy = yFor(val);
        ctx.save();
        if (val >= 38.5) {
          ctx.strokeStyle = '#F87171';
          ctx.setLineDash([4, 4]);
        } else if (val >= 37.5) {
          ctx.strokeStyle = '#FBBF24';
          ctx.setLineDash([4, 4]);
        } else {
          ctx.strokeStyle = '#CBD5E1';
        }
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(plotX, gy);
        ctx.lineTo(plotX + plotW, gy);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#475569';
        ctx.font = '600 11px ui-monospace, monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${val.toFixed(1)}°`, plotX - 8, gy + 4);
      });
      ctx.textAlign = 'left';

      // Polyline colored by fever zone gradient
      if (vitalsChrono.length > 1) {
        const grad = ctx.createLinearGradient(0, plotY, 0, plotY + plotH);
        grad.addColorStop(0, '#DC2626');
        grad.addColorStop(0.44, '#DC2626');
        grad.addColorStop(0.465, '#D97706');
        grad.addColorStop(0.625, '#D97706');
        grad.addColorStop(0.65, '#16A34A');
        grad.addColorStop(1, '#16A34A');

        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.8;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        vitalsChrono.forEach((v, idx) => {
          const px = xFor(idx);
          const py = yFor(v.temperature_c);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }

      const labelStep =
        vitalsChrono.length > 24 ? 3 : vitalsChrono.length > 14 ? 2 : 1;

      vitalsChrono.forEach((v, idx) => {
        const px = xFor(idx);
        const py = yFor(v.temperature_c);
        const dotColor =
          v.temperature_c >= 38.5
            ? '#DC2626'
            : v.temperature_c >= 37.5
            ? '#D97706'
            : '#16A34A';

        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        const showTempLabel =
          vitalsChrono.length <= 18 ||
          idx === 0 ||
          idx === vitalsChrono.length - 1 ||
          idx % 2 === 0;
        if (showTempLabel) {
          ctx.fillStyle = dotColor;
          ctx.font = '700 10.5px ui-monospace, monospace';
          ctx.textAlign = 'center';
          const offsetY = idx % 2 === 1 && vitalsChrono.length > 12 ? 15 : -8;
          ctx.fillText(`${v.temperature_c.toFixed(1)}°`, px, py + offsetY);
        }

        const showHourLabel =
          idx === 0 || idx === vitalsChrono.length - 1 || idx % labelStep === 0;
        if (showHourLabel) {
          ctx.fillStyle = '#475569';
          ctx.font = '500 10.5px ui-monospace, monospace';
          ctx.textAlign = 'center';
          const hourStr = v.logged_at.split('T')[1]?.slice(0, 5) || '';
          ctx.fillText(hourStr, px, plotY + plotH + 16);
        }
      });
      ctx.textAlign = 'left';

      // Legend
      const legendY = y + chartSectionH - 18;
      const legends = [
        { label: 'Zona Normal (<37.5°C)', color: '#16A34A', x: padX + 18 },
        { label: 'Subfebris (37.5–38.4°C)', color: '#D97706', x: padX + 195 },
        { label: 'Demam Tinggi (≥38.5°C)', color: '#DC2626', x: padX + 395 },
      ];
      legends.forEach((lg) => {
        ctx.fillStyle = lg.color;
        ctx.beginPath();
        ctx.arc(lg.x + 5, legendY - 4, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#334155';
        ctx.font = '500 11.5px system-ui, -apple-system, sans-serif';
        ctx.fillText(lg.label, lg.x + 14, legendY);
      });
    }

    y += chartSectionH + 16;

    // Compact Structured Clinical Table Grouped by Date
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 14.5px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `Tabel Rekaman Suhu & Gejala (${vitalsNewestFirst.length} Catatan)`,
      padX,
      y + 18
    );
    y += tableTitleH;

    if (measuredRows.length === 0) {
      ctx.fillStyle = '#FFFFFF';
      drawRoundedRect(ctx, padX, y, contentW, 54, 10);
      ctx.fill();
      ctx.strokeStyle = '#CBD5E1';
      ctx.stroke();
      ctx.fillStyle = '#64748B';
      ctx.font = '400 13px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        'Belum ada catatan suhu dan gejala pada rentang waktu ini.',
        padX + 18,
        y + 32
      );
      y += 54;
    } else {
      // Table outer container
      const tableStartY = y;
      ctx.fillStyle = '#FFFFFF';
      drawRoundedRect(ctx, padX, tableStartY, contentW, tableBodyH, 10);
      ctx.fill();

      // Header Row
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(padX, y, contentW, tableHeaderBarH);

      const xTime = padX;
      const xTemp = xTime + colW.time;
      const xSym = xTemp + colW.temp;
      const xMed = xSym + colW.symptoms;
      const xHyd = xMed + colW.med;
      const xNote = xHyd + colW.hydration;

      ctx.fillStyle = '#1E293B';
      ctx.font = '700 11.5px system-ui, -apple-system, sans-serif';
      ctx.fillText('Jam', xTime + 10, y + 19);
      ctx.fillText('Suhu', xTemp + 8, y + 19);
      ctx.fillText('Gejala', xSym + 8, y + 19);
      ctx.fillText('Obat', xMed + 8, y + 19);
      ctx.fillText('Hidrasi & BAK/BAB', xHyd + 8, y + 19);
      ctx.fillText('Catatan', xNote + 8, y + 19);
      y += tableHeaderBarH;

      measuredRows.forEach((row) => {
        if (row.kind === 'date') {
          ctx.fillStyle = '#ECFDF5';
          ctx.fillRect(padX, y, contentW, row.height);
          ctx.fillStyle = '#065F46';
          ctx.font = '700 11.5px ui-monospace, monospace';
          ctx.fillText(`Tanggal: ${row.dateLabel}`, padX + 10, y + 18);
          ctx.strokeStyle = '#A7F3D0';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(padX, y + row.height);
          ctx.lineTo(padX + contentW, y + row.height);
          ctx.stroke();
          y += row.height;
          return;
        }

        // Row zebra shading
        if ((row.rowIndex ?? 0) % 2 === 1) {
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(padX, y, contentW, row.height);
        }

        // Time
        ctx.fillStyle = '#0F172A';
        ctx.font = '700 12px ui-monospace, monospace';
        ctx.fillText(row.timeStr || '-', xTime + 10, y + 19);

        // Temperature + site/RR
        ctx.fillStyle = row.tempColor || '#0F172A';
        ctx.font = '700 12.5px ui-monospace, monospace';
        ctx.fillText(row.tempLabel || '-', xTemp + 8, y + 19);
        if (row.siteRrLabel) {
          ctx.fillStyle = '#64748B';
          ctx.font = '500 10.5px system-ui, -apple-system, sans-serif';
          ctx.fillText(row.siteRrLabel.slice(0, 18), xTemp + 8, y + 34);
        }

        // Columns text
        const drawColLines = (lines: string[] | undefined, colX: number) => {
          ctx.fillStyle = '#334155';
          ctx.font = '400 12px system-ui, -apple-system, sans-serif';
          let ly = y + 19;
          (lines || ['-']).forEach((ln) => {
            ctx.fillText(ln, colX + 8, ly);
            ly += 15;
          });
        };

        drawColLines(row.symptomLines, xSym);
        drawColLines(row.medLines, xMed);
        drawColLines(row.hydrationLines, xHyd);
        drawColLines(row.noteLines, xNote);

        // Row bottom hairline
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(padX, y + row.height);
        ctx.lineTo(padX + contentW, y + row.height);
        ctx.stroke();

        y += row.height;
      });

      // Vertical column dividers & outer border
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1;
      drawRoundedRect(ctx, padX, tableStartY, contentW, tableBodyH, 10);
      ctx.stroke();

      [xTemp, xSym, xMed, xHyd, xNote].forEach((cx) => {
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(cx, tableStartY);
        ctx.lineTo(cx, tableStartY + tableBodyH);
        ctx.stroke();
      });
    }

    y += 12;
  }

  // Footer
  ctx.fillStyle = '#64748B';
  ctx.font = '500 12px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    'SiKecil · Pemantau Tumbuh Kembang & Kesehatan Anak',
    padX,
    totalH - 16
  );

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Gagal membuat file gambar PNG.'));
    }, 'image/png');
  });

  const safeName = payload.child_name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const filenamePrefix =
    reportType === 'growth_kia'
      ? 'SiKecil_Tumbuh_Kembang'
      : reportType === 'all_in_one'
      ? 'SiKecil_Ringkas_Kesehatan'
      : `SiKecil_Suhu_Gejala_${windowDays}Hari`;
  const filename = `${filenamePrefix}_${safeName}.png`;

  const whatsappText = [
    `*${mainHeaderTitle}*`,
    `Anak: ${payload.child_name} (${payload.age_label})`,
    includeIllness && ep ? `Keluhan: ${ep.title}` : '',
    includeIllness && maxVital
      ? `Suhu tertinggi: ${maxVital.temperature_c.toFixed(1)}°C`
      : '',
    includeIllness && latestVital
      ? `Suhu terakhir: ${latestVital.temperature_c.toFixed(1)}°C (${latestVital.logged_at.replace('T', ' ')})`
      : '',
    includeGrowth && payload.growth_summary?.[0]
      ? `Ukuran terakhir: BB ${payload.growth_summary[0].weight_kg.toFixed(1)} kg · TB ${payload.growth_summary[0].height_cm.toFixed(1)} cm (${payload.growth_summary[0].status_gizi})`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return { blob, dataUrl, filename, whatsappText };
}
