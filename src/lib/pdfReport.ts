import { jsPDF } from 'jspdf';
import type { ReportType, SharedReportSummaryPayload } from '../types/kia';

function formatShortDate(iso: string): string {
  const d = iso.slice(0, 10);
  if (d.length === 10) {
    return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  }
  return d;
}

export function downloadMedicalReportPdf(
  payload: SharedReportSummaryPayload,
  reportType: ReportType
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > 278) {
      doc.addPage();
      y = 16;
      return true;
    }
    return false;
  };

  // Header (#2E8B6E)
  doc.setFillColor(46, 139, 110);
  doc.rect(0, 0, pageWidth, 25, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.text('SiKecil - Laporan Kesehatan Anak', margin, 11.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${payload.report_title}  |  Dicetak: ${payload.generated_label}`, margin, 18.5);

  y = 33;
  doc.setTextColor(30, 41, 59);

  // Child Identity Box
  const boxInnerWidth = contentWidth - 8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  const allergyText = `Gol. Darah: ${payload.blood_type}   |   Alergi: ${
    payload.allergies.length ? payload.allergies.join(', ') : 'Tidak ada catatan alergi'
  }`;
  const allergyLines = doc.splitTextToSize(allergyText, boxInnerWidth);
  const immText = `Imunisasi Tercatat (${payload.immunizations_completed.length}): ${
    payload.immunizations_completed.length
      ? payload.immunizations_completed.join(', ')
      : 'Belum ada catatan imunisasi'
  }`;
  const immLines = doc.splitTextToSize(immText, boxInnerWidth);

  const boxHeight = 15.5 + allergyLines.length * 4.1 + immLines.length * 4.1 + 3.5;

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, contentWidth, boxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`Nama Anak: ${payload.child_name}`, margin + 4, y + 6.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `Jenis Kelamin: ${
      payload.gender === 'L' ? 'Laki-laki (L)' : 'Perempuan (P)'
    }   |   Tgl Lahir: ${formatShortDate(payload.birth_date)} (${payload.age_label})`,
    margin + 4,
    y + 12
  );
  doc.setFontSize(8.8);
  let textY = y + 17.2;
  doc.text(allergyLines, margin + 4, textY);
  textY += allergyLines.length * 4.1 + 0.8;
  doc.text(immLines, margin + 4, textY);

  y += boxHeight + 7;

  // Section: Growth & KIA
  if ((reportType === 'growth_kia' || reportType === 'all_in_one') && payload.growth_summary) {
    ensureSpace(26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(46, 139, 110);
    doc.text('Riwayat Tumbuh Kembang & Z-Score (Standar Kemenkes RI / WHO)', margin, y);
    y += 4.5;

    const gCols = [margin + 2, margin + 27, margin + 45, margin + 64, margin + 86, margin + 105, margin + 124];
    const drawGrowthHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin, y, contentWidth, 6.5, 'FD');
      doc.setTextColor(30, 41, 59);
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.text('Tanggal', gCols[0], y + 4.4);
      doc.text('Usia', gCols[1], y + 4.4);
      doc.text('BB (kg)', gCols[2], y + 4.4);
      doc.text('PB/TB', gCols[3], y + 4.4);
      doc.text('Z BB/U', gCols[4], y + 4.4);
      doc.text('Z PB/U', gCols[5], y + 4.4);
      doc.text('Status Gizi', gCols[6], y + 4.4);
      y += 6.5;
    };

    if (payload.growth_summary.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text('Belum ada catatan pengukuran anak.', margin, y + 4);
      y += 9;
    } else {
      drawGrowthHeader();
      payload.growth_summary.slice(0, 15).forEach((row, idx) => {
        if (ensureSpace(6.5)) {
          drawGrowthHeader();
        }
        if (idx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(margin, y, contentWidth, 5.8, 'F');
        }
        doc.setDrawColor(226, 232, 240);
        doc.line(margin, y + 5.8, margin + contentWidth, y + 5.8);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        doc.setTextColor(30, 41, 59);
        doc.text(formatShortDate(row.recorded_at), gCols[0], y + 4.1);
        doc.text(`${row.age_months} bln`, gCols[1], y + 4.1);
        doc.text(row.weight_kg.toFixed(2), gCols[2], y + 4.1);
        doc.text(`${row.height_cm.toFixed(1)} cm`, gCols[3], y + 4.1);
        doc.text(row.z_bb_u.toFixed(2), gCols[4], y + 4.1);
        doc.text(row.z_pb_u.toFixed(2), gCols[5], y + 4.1);

        if (row.trend_alert) {
          doc.setTextColor(180, 83, 9);
          doc.setFont('helvetica', 'bold');
        } else {
          doc.setTextColor(15, 118, 110);
          doc.setFont('helvetica', 'normal');
        }
        const statusStr = row.trend_alert ? `${row.status_gizi} (!)` : row.status_gizi;
        doc.text(statusStr.slice(0, 32), gCols[6], y + 4.1);
        y += 5.8;
      });
      y += 4;
    }

    if (payload.latest_kpsp) {
      ensureSpace(10);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `Skrining KPSP Terakhir (${formatShortDate(payload.latest_kpsp.checked_at)}, ${payload.latest_kpsp.age_group_months} bln): ${payload.latest_kpsp.result_status} (${payload.latest_kpsp.yes_count}/${payload.latest_kpsp.total_count} Ya)`,
        margin,
        y
      );
      y += 6;
    }

    if (payload.nutrition_advice) {
      ensureSpace(14);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(51, 65, 85);
      const lines = doc.splitTextToSize(
        `Rekomendasi PMBA / Gizi: ${payload.nutrition_advice}`,
        contentWidth
      );
      doc.text(lines, margin, y);
      y += lines.length * 4.2 + 5;
    }
  }

  // Section: Illness Episode & Vitals
  if ((reportType === 'illness_episode' || reportType === 'all_in_one') && payload.episode_summary) {
    const ep = payload.episode_summary;
    ensureSpace(34);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(46, 139, 110);
    doc.text(`Rekaman Suhu & Gejala: ${ep.title}`, margin, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(71, 85, 105);
    const windowLabel = ep.window_days ? `   |   Rentang: ${ep.window_days} hari terakhir` : '';
    doc.text(
      `Mulai: ${formatShortDate(ep.started_at)}   |   Status: ${
        ep.status === 'active' ? 'Masih Berlangsung' : 'Selesai'
      }${windowLabel}`,
      margin,
      y
    );
    y += 5.5;

    if (ep.red_flags.length > 0) {
      ensureSpace(12);
      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(252, 165, 165);
      const rfLines = doc.splitTextToSize(
        `Tanda Bahaya (Red Flags) Terdeteksi: ${ep.red_flags.join('; ')}`,
        contentWidth - 6
      );
      const rfH = rfLines.length * 4.2 + 4;
      doc.roundedRect(margin, y, contentWidth, rfH, 1.5, 1.5, 'FD');
      doc.setTextColor(185, 28, 28);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text(rfLines, margin + 3, y + 4.5);
      y += rfH + 4.5;
    }

    // Executive Clinical Summary KPIs (4 Boxes)
    if (ep.vitals.length > 0) {
      ensureSpace(20);
      let maxV = ep.vitals[0];
      for (const v of ep.vitals) {
        if (v.temperature_c > maxV.temperature_c) maxV = v;
      }
      const latestV = ep.vitals[0];
      const latestMedV = ep.vitals.find((v) => Boolean(v.med));

      const gap = 3;
      const cardW = (contentWidth - gap * 3) / 4;
      const cardH = 15;
      const kpis = [
        {
          label: 'SUHU TERTINGGI',
          val: `${maxV.temperature_c.toFixed(1)} C`,
          sub: `${formatShortDate(maxV.logged_at)} ${maxV.logged_at.slice(11, 16)}`,
          red: maxV.temperature_c >= 38.5,
        },
        {
          label: 'SUHU TERAKHIR',
          val: `${latestV.temperature_c.toFixed(1)} C`,
          sub: `${formatShortDate(latestV.logged_at)} ${latestV.logged_at.slice(11, 16)}`,
          red: latestV.temperature_c >= 38.5,
        },
        {
          label: 'OBAT TERAKHIR',
          val: latestMedV?.med ? latestMedV.med.slice(0, 18) : 'Belum ada',
          sub: latestMedV
            ? `${formatShortDate(latestMedV.logged_at)} ${latestMedV.logged_at.slice(11, 16)}`
            : '-',
          red: false,
        },
        {
          label: 'TANDA BAHAYA',
          val: ep.red_flags.length > 0 ? `${ep.red_flags.length} Peringatan` : 'Aman',
          sub: `${ep.vitals.length} log tercatat`,
          red: ep.red_flags.length > 0,
        },
      ];

      kpis.forEach((k, idx) => {
        const kx = margin + idx * (cardW + gap);
        doc.setDrawColor(203, 213, 225);
        doc.setFillColor(k.red ? 254 : 248, k.red ? 242 : 250, k.red ? 242 : 252);
        doc.roundedRect(kx, y, cardW, cardH, 1.5, 1.5, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(100, 116, 139);
        doc.text(k.label, kx + 2.5, y + 4.2);

        doc.setFontSize(idx === 2 ? 8 : 9.5);
        doc.setTextColor(k.red ? 185 : 15, k.red ? 28 : 23, k.red ? 28 : 42);
        doc.text(k.val, kx + 2.5, y + 9.2);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(71, 85, 105);
        doc.text(k.sub, kx + 2.5, y + 13);
      });

      y += cardH + 5.5;
    }

    // Hourly Temperature Curve Vector Chart inside PDF with Fever-Zone Shading
    if (ep.vitals.length > 0) {
      const sortedVitals = [...ep.vitals].sort((a, b) =>
        a.logged_at.localeCompare(b.logged_at)
      );
      ensureSpace(62);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(30, 41, 59);
      doc.text('Kurva Suhu Anak Sesuai Jam (°C)', margin, y);

      // Inline mini legend on the right of chart heading
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setFillColor(22, 163, 74);
      doc.circle(margin + 98, y - 1, 1, 'F');
      doc.setTextColor(71, 85, 105);
      doc.text('Normal <37.5', margin + 100.5, y);

      doc.setFillColor(217, 119, 6);
      doc.circle(margin + 121, y - 1, 1, 'F');
      doc.text('Subfebris 37.5-38.4', margin + 123.5, y);

      doc.setFillColor(220, 38, 38);
      doc.circle(margin + 151, y - 1, 1, 'F');
      doc.text('Demam >=38.5', margin + 153.5, y);

      y += 2.5;

      const boxX = margin;
      const boxY = y;
      const boxW = contentWidth;
      const boxH = 50;
      const padL = 12;
      const padR = 7;
      const padT = 8.5;
      const padB = 8.5;
      const plotW = boxW - padL - padR;
      const plotH = boxH - padT - padB;
      const minT = 35.5;
      const maxT = 41.0;

      doc.setDrawColor(203, 213, 225);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(boxX, boxY, boxW, boxH, 1.5, 1.5, 'FD');

      const innerPadX = 5;
      const usableW = Math.max(20, plotW - innerPadX * 2);
      const xFor = (i: number) =>
        sortedVitals.length === 1
          ? boxX + padL + plotW / 2
          : boxX + padL + innerPadX + (i / (sortedVitals.length - 1)) * usableW;
      const yFor = (val: number) =>
        boxY +
        padT +
        plotH -
        ((Math.max(minT, Math.min(maxT, val)) - minT) / (maxT - minT)) * plotH;

      // Soft fever-zone bands
      const y385 = yFor(38.5);
      const y375 = yFor(37.5);
      doc.setFillColor(254, 242, 242);
      doc.rect(boxX + padL, boxY + padT, plotW, y385 - (boxY + padT), 'F');
      doc.setFillColor(255, 251, 235);
      doc.rect(boxX + padL, y385, plotW, y375 - y385, 'F');
      doc.setFillColor(240, 253, 244);
      doc.rect(boxX + padL, y375, plotW, boxY + padT + plotH - y375, 'F');

      // Group day spans for TOP date headers
      const dayGroups: Array<{
        dateIso: string;
        label: string;
        startIdx: number;
        endIdx: number;
      }> = [];
      sortedVitals.forEach((v, idx) => {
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
          gIdx === 0
            ? boxX + padL
            : (xFor(grp.startIdx - 1) + xFor(grp.startIdx)) / 2;
        const xEnd =
          gIdx === dayGroups.length - 1
            ? boxX + boxW - padR
            : (xFor(grp.endIdx) + xFor(grp.endIdx + 1)) / 2;
        if (gIdx > 0) {
          doc.setDrawColor(203, 213, 225);
          doc.line(xStart, boxY + 1.5, xStart, boxY + boxH - padB);
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.setTextColor(15, 118, 110);
        doc.text(grp.label, (xStart + xEnd) / 2, boxY + 5, { align: 'center' });
      });

      // Grid lines
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      for (const refT of [36.5, 37.5, 38.5, 39.5]) {
        const gy = yFor(refT);
        if (refT >= 38.5) doc.setDrawColor(248, 113, 113);
        else if (refT === 37.5) doc.setDrawColor(251, 191, 36);
        else doc.setDrawColor(226, 232, 240);
        doc.line(boxX + padL, gy, boxX + boxW - padR, gy);
        doc.setTextColor(100, 116, 139);
        doc.text(`${refT.toFixed(1)}`, boxX + 2, gy + 1.5);
      }

      // Trajectory line colored per fever zone (split smoothly at 37.5°C and 38.5°C crossings)
      if (sortedVitals.length > 1) {
        doc.setLineWidth(0.75);
        const setSegmentColor = (midTemp: number) => {
          if (midTemp >= 38.5) doc.setDrawColor(220, 38, 38);
          else if (midTemp >= 37.5) doc.setDrawColor(217, 119, 6);
          else doc.setDrawColor(22, 163, 74);
        };

        for (let i = 0; i < sortedVitals.length - 1; i++) {
          const t1 = sortedVitals[i].temperature_c;
          const t2 = sortedVitals[i + 1].temperature_c;
          const x1 = xFor(i);
          const x2 = xFor(i + 1);

          const breaks: number[] = [0, 1];
          if (t1 !== t2) {
            for (const thr of [37.5, 38.5]) {
              const frac = (thr - t1) / (t2 - t1);
              if (frac > 0 && frac < 1) breaks.push(frac);
            }
          }
          breaks.sort((a, b) => a - b);

          for (let b = 0; b < breaks.length - 1; b++) {
            const fA = breaks[b];
            const fB = breaks[b + 1];
            const fMid = (fA + fB) / 2;
            const segTempA = t1 + (t2 - t1) * fA;
            const segTempB = t1 + (t2 - t1) * fB;
            const segTempMid = t1 + (t2 - t1) * fMid;
            setSegmentColor(segTempMid);
            doc.line(
              x1 + (x2 - x1) * fA,
              yFor(segTempA),
              x1 + (x2 - x1) * fB,
              yFor(segTempB)
            );
          }
        }
        doc.setLineWidth(0.2);
      }

      const labelStep = sortedVitals.length > 12 ? Math.ceil(sortedVitals.length / 10) : 1;
      for (let i = 0; i < sortedVitals.length; i++) {
        const v = sortedVitals[i];
        const px = xFor(i);
        const py = yFor(v.temperature_c);
        if (v.temperature_c >= 38.5) doc.setFillColor(220, 38, 38);
        else if (v.temperature_c >= 37.5) doc.setFillColor(217, 119, 6);
        else doc.setFillColor(22, 163, 74);

        doc.circle(px, py, sortedVitals.length > 16 ? 1.0 : 1.3, 'F');

        const showLabel = i === 0 || i === sortedVitals.length - 1 || i % labelStep === 0;
        if (showLabel) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.2);
          doc.setTextColor(30, 41, 59);
          doc.text(`${v.temperature_c.toFixed(1)}`, px, Math.max(boxY + padT + 2, py - 2.0), {
            align: 'center',
          });

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(5.8);
          doc.setTextColor(100, 116, 139);
          const hourStr = v.logged_at.slice(11, 16) || v.logged_at.slice(5, 10);
          doc.text(hourStr, px, boxY + boxH - 2.2, { align: 'center' });
        }
      }

      y += boxH + 6;
    }

    // Structured Clinical Table Grouped by Date
    const colWidths = {
      time: 14,
      temp: 26,
      symptoms: 42,
      med: 34,
      details: contentWidth - (14 + 26 + 42 + 34), // 64mm
    };
    const xCols = {
      time: margin,
      temp: margin + colWidths.time,
      symptoms: margin + colWidths.time + colWidths.temp,
      med: margin + colWidths.time + colWidths.temp + colWidths.symptoms,
      details: margin + colWidths.time + colWidths.temp + colWidths.symptoms + colWidths.med,
    };

    const drawVitalsTableHeader = () => {
      doc.setFillColor(226, 232, 240);
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin, y, contentWidth, 6.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(30, 41, 59);
      doc.text('Jam', xCols.time + 2, y + 4.4);
      doc.text('Suhu / Napas', xCols.temp + 2, y + 4.4);
      doc.text('Gejala', xCols.symptoms + 2, y + 4.4);
      doc.text('Obat', xCols.med + 2, y + 4.4);
      doc.text('Hidrasi, Eliminasi & Catatan', xCols.details + 2, y + 4.4);
      y += 6.5;
    };

    ensureSpace(16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Tabel Rekaman Suhu & Gejala (${ep.vitals.length} Catatan)`, margin, y);
    y += 3.5;

    if (ep.vitals.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(100, 116, 139);
      doc.text('Belum ada catatan suhu pada rentang waktu ini.', margin, y + 4);
    } else {
      drawVitalsTableHeader();
      let lastDate = '';
      ep.vitals.slice(0, 50).forEach((v, idx) => {
        const dateIso = v.logged_at.slice(0, 10);
        if (dateIso !== lastDate) {
          if (ensureSpace(13)) {
            drawVitalsTableHeader();
          }
          lastDate = dateIso;
          doc.setFillColor(236, 253, 245);
          doc.setDrawColor(167, 243, 208);
          doc.rect(margin, y, contentWidth, 5.6, 'FD');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.8);
          doc.setTextColor(6, 95, 70);
          doc.text(`Tanggal: ${formatShortDate(dateIso)}`, margin + 2.5, y + 3.9);
          y += 5.6;
        }

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.6);
        const symLines = doc.splitTextToSize(
          v.symptoms.length ? v.symptoms.join(', ') : '-',
          colWidths.symptoms - 4
        );
        const medLines = doc.splitTextToSize(v.med || '-', colWidths.med - 4);
        const detailCombined = [v.hydration, v.notes ? `Catatan: ${v.notes}` : '']
          .filter(Boolean)
          .join(' | ');
        const detLines = doc.splitTextToSize(detailCombined || '-', colWidths.details - 4);

        const maxLines = Math.max(
          symLines.length,
          medLines.length,
          detLines.length,
          v.rr_bpm > 0 ? 2 : 1
        );
        const rowH = Math.max(7.2, maxLines * 3.6 + 3.2);

        if (ensureSpace(rowH)) {
          drawVitalsTableHeader();
        }

        if (idx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(margin, y, contentWidth, rowH, 'F');
        }

        doc.setDrawColor(226, 232, 240);
        doc.rect(margin, y, contentWidth, rowH, 'S');
        [xCols.temp, xCols.symptoms, xCols.med, xCols.details].forEach((cx) => {
          doc.line(cx, y, cx, y + rowH);
        });

        // Jam
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(15, 23, 42);
        doc.text(v.logged_at.slice(11, 16) || '-', xCols.time + 2, y + 4.2);

        // Suhu & Napas
        if (v.temperature_c >= 38.5) doc.setTextColor(220, 38, 38);
        else if (v.temperature_c >= 37.5) doc.setTextColor(217, 119, 6);
        else doc.setTextColor(22, 163, 74);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.text(`${v.temperature_c.toFixed(1)} C`, xCols.temp + 2, y + 4.2);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(100, 116, 139);
        const siteRr = v.rr_bpm > 0 ? `${v.site}, ${v.rr_bpm}x/m` : v.site || '';
        if (siteRr) {
          doc.text(siteRr.slice(0, 18), xCols.temp + 2, y + 7.5);
        }

        // Columns
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.6);
        doc.setTextColor(51, 65, 85);
        doc.text(symLines, xCols.symptoms + 2, y + 4.2);
        doc.text(medLines, xCols.med + 2, y + 4.2);
        doc.text(detLines, xCols.details + 2, y + 4.2);

        y += rowH;
      });
    }
  }

  const safeName = payload.child_name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`laporan-sikecil-${safeName}.pdf`);
}
