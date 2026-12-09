import {
  DonutArcView,
  DonutChartView,
  EquipmentStatusSlice,
  SvgAxisLabel,
  SvgLineCoords,
  SvgSamplePoint,
  TelemetryChartInput,
  TelemetryChartView,
} from './dashboard.models';

export interface WavePaths {
  readonly linePath: string;
  readonly areaPath: string;
}

export function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Formats a Date into Brazilian dd/MM/yyyy and HH:mm:ss strings.
 */
export function formatDateTimeParts(date: Date): {
  dateLabel: string;
  timeLabel: string;
  shortTime: string;
} {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  const year = date.getFullYear();
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());

  return {
    dateLabel: `${day}/${month}/${year}`,
    timeLabel: `${hours}:${minutes}:${seconds}`,
    shortTime: `${hours}:${minutes}`,
  };
}

/**
 * Generates smooth quadratic Bezier SVG line and area paths from a numeric series.
 */
export function buildSmoothWavePaths(
  values: readonly number[],
  width: number,
  height: number,
  topPadding = 8,
  bottomPadding = 6,
): WavePaths {
  if (values.length === 0) {
    return { linePath: '', areaPath: '' };
  }

  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = maxVal - minVal || 1;
  const usableHeight = Math.max(1, height - topPadding - bottomPadding);
  const stepX = values.length > 1 ? width / (values.length - 1) : width;

  const pts = values.map((val, idx) => {
    const normalized = (val - minVal) / span;
    return {
      x: roundCoord(idx * stepX),
      y: roundCoord(height - bottomPadding - normalized * usableHeight),
    };
  });

  if (pts.length === 1) {
    const only = pts[0];
    const linePath = `M0 ${only.y} L${width} ${only.y}`;
    const areaPath = `${linePath} L${width} ${height} L0 ${height} Z`;
    return { linePath, areaPath };
  }

  const segments: string[] = [`M${pts[0].x} ${pts[0].y}`];
  for (let i = 0; i < pts.length - 1; i++) {
    const curr = pts[i];
    const next = pts[i + 1];
    const midX = roundCoord((curr.x + next.x) / 2);
    const midY = roundCoord((curr.y + next.y) / 2);
    if (i === 0) {
      segments.push(`Q${curr.x} ${curr.y} ${midX} ${midY}`);
    } else {
      segments.push(`T${midX} ${midY}`);
    }
  }

  const last = pts[pts.length - 1];
  segments.push(`L${last.x} ${last.y}`);

  const linePath = segments.join(' ');
  const areaPath = `${linePath} L${roundCoord(width)} ${roundCoord(height)} L0 ${roundCoord(height)} Z`;

  return { linePath, areaPath };
}

/**
 * Computes full SVG telemetry chart coordinates, interactive sample hit points,
 * min/avg/max summaries, grid lines, axis labels, and paths.
 */
export function buildTelemetryChartView(input: TelemetryChartInput): TelemetryChartView {
  const svgWidth = 360;
  const svgHeight = 156;
  const gridLeft = 34;
  const gridRight = 348;
  const plotLeft = 36;
  const plotRight = 345;
  const plotTop = 16;
  const plotBottom = 124;
  const plotHeight = plotBottom - plotTop;
  const plotWidth = plotRight - plotLeft;

  const valueToY = (val: number): number => {
    const clamped = Math.min(input.yMax, Math.max(input.yMin, val));
    const ratio = (clamped - input.yMin) / (input.yMax - input.yMin || 1);
    return roundCoord(plotBottom - ratio * plotHeight);
  };

  const horizontalGridLines: SvgLineCoords[] = input.yTicks.map((tick) => {
    const y = valueToY(tick);
    return { x1: gridLeft, y1: y, x2: gridRight, y2: y };
  });

  const yAxisLabels: SvgAxisLabel[] = input.yTicks.map((tick) => ({
    x: input.yLabelX,
    y: roundCoord(valueToY(tick) + 4),
    text: String(tick),
  }));

  const xLabelStart = 44;
  const xLabelStep =
    input.xLabels.length > 1 ? (329 - xLabelStart) / (input.xLabels.length - 1) : 0;

  const xAxisLabels: SvgAxisLabel[] = input.xLabels.map((label, idx) => ({
    x: roundCoord(xLabelStart + idx * xLabelStep),
    y: 146,
    text: label,
  }));

  const verticalGridLines: SvgLineCoords[] = xAxisLabels.map((tick) => ({
    x1: tick.x,
    y1: plotTop,
    x2: tick.x,
    y2: plotBottom,
  }));

  const samples =
    input.samples.length > 0 ? input.samples : [{ timestamp: '00:00', value: input.yMin }];
  const pointsCount = samples.length;
  const stepX = pointsCount > 1 ? plotWidth / (pointsCount - 1) : 0;
  const decimals = input.kind === 'temp' ? 1 : 2;

  const points: SvgSamplePoint[] = samples.map((sample, idx) => {
    const x = roundCoord(plotLeft + idx * stepX);
    const y = valueToY(sample.value);

    let statusLabel = 'Normal';
    let statusTone: 'normal' | 'warning' | 'critical' = 'normal';
    if (sample.value >= input.criticalThreshold) {
      statusLabel = 'Crítico';
      statusTone = 'critical';
    } else if (sample.value >= input.warningThreshold) {
      statusLabel = 'Atenção';
      statusTone = 'warning';
    }

    // Clamp tooltip percentage so it never overflows left or right card edges
    const rawLeftPct = (x / svgWidth) * 100;
    const tooltipLeftPct = roundCoord(Math.min(82, Math.max(18, rawLeftPct)));
    const tooltipTopPct = roundCoord(Math.max(8, ((y - 10) / svgHeight) * 100));

    return {
      index: idx,
      x,
      y,
      value: sample.value,
      formattedValue: `${sample.value.toFixed(decimals)} ${input.unit}`,
      timestamp: sample.timestamp,
      statusLabel,
      statusTone,
      tooltipLeftPct,
      tooltipTopPct,
    };
  });

  const rawValues = samples.map((s) => s.value);
  const minVal = Math.min(...rawValues);
  const maxVal = Math.max(...rawValues);
  const avgVal = rawValues.reduce((acc, v) => acc + v, 0) / rawValues.length;

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt.x} ${pt.y}`)
    .join(' ');

  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const areaPath = `${linePath} L${lastPt.x} ${plotBottom} L${firstPt.x} ${plotBottom} Z`;

  return {
    id: input.id,
    kind: input.kind,
    title: input.title,
    ariaLabel: input.ariaLabel,
    currentValue: input.currentValue,
    unit: input.unit,
    deltaText: input.deltaText,
    deltaTone: input.deltaTone,
    minFormatted: `${minVal.toFixed(1)} ${input.unit}`,
    avgFormatted: `${avgVal.toFixed(1)} ${input.unit}`,
    maxFormatted: `${maxVal.toFixed(1)} ${input.unit}`,
    strokeColor: input.strokeColor,
    areaGradientId: input.areaGradientId,
    areaStartColor: input.areaStartColor,
    areaMidColor: input.areaMidColor,
    glowFilterId: input.glowFilterId,
    dotHaloColor: input.dotHaloColor,
    dotFillColor: input.dotFillColor,
    dotStrokeColor: input.dotStrokeColor,
    horizontalGridLines,
    verticalGridLines,
    yAxisLabels,
    xAxisLabels,
    linePath,
    areaPath,
    points,
    endPoint: lastPt,
  };
}

/**
 * Finds the nearest point index on the telemetry SVG based on mouse X position relative to the SVG element.
 */
export function findNearestPointIndex(
  mouseClientX: number,
  svgRect: DOMRect,
  totalPoints: number,
): number {
  if (totalPoints <= 1 || svgRect.width <= 0) {
    return 0;
  }
  const svgX = ((mouseClientX - svgRect.left) / svgRect.width) * 360;
  const plotLeft = 36;
  const plotWidth = 345 - plotLeft;
  const ratio = Math.min(1, Math.max(0, (svgX - plotLeft) / plotWidth));
  return Math.round(ratio * (totalPoints - 1));
}

/**
 * Computes SVG stroke-dasharray and stroke-dashoffset arcs for the equipment status donut chart.
 */
export function buildDonutChartView(
  slices: readonly EquipmentStatusSlice[],
  radius = 52,
  gapPx = 2.8,
): DonutChartView {
  const circumference = 2 * Math.PI * radius;
  const total = slices.reduce((acc, item) => acc + item.percentage, 0) || 100;

  let cumulativeLength = 0;
  const arcs: DonutArcView[] = slices.map((slice) => {
    const sliceLength = (slice.percentage / total) * circumference;
    const visibleLength =
      slice.percentage > 0 ? Math.max(2, roundCoord(sliceLength - gapPx)) : 0;
    const offset = roundCoord(-cumulativeLength);
    cumulativeLength += sliceLength;

    return {
      id: slice.id,
      label: slice.label,
      count: slice.count,
      percentage: slice.percentage,
      stroke: slice.stroke,
      dashArray: `${visibleLength} ${roundCoord(circumference)}`,
      dashOffset: offset,
      hasGlow: Boolean(slice.hasGlow),
    };
  });

  const primary = slices[0];
  const primaryPct = primary ? primary.percentage : 0;

  return {
    radius,
    centerPercentageText: `${primaryPct}%`,
    ariaLabel: `${primaryPct}% dos equipamentos operacionais`,
    arcs,
  };
}
