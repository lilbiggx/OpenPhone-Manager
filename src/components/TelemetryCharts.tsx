import React, {memo, useMemo} from 'react';

interface RadialGaugeProps {
  value: number;
  max: number;
  unit: string;
}

const TOTAL_TICKS = 36;

export const RadialGauge: React.FC<RadialGaugeProps> = memo(({value, max, unit}) => {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const filled = Math.round((pct / 100) * TOTAL_TICKS);

  const ticks = useMemo(() => {
    const items: Array<{x1: string; y1: string; x2: string; y2: string}> = [];
    for (let i = 0; i < TOTAL_TICKS; i++) {
      const angle = (i / TOTAL_TICKS) * 360 - 90;
      const rad = (angle * Math.PI) / 180;
      items.push({
        x1: (66 + Math.cos(rad) * 44).toFixed(1),
        y1: (66 + Math.sin(rad) * 44).toFixed(1),
        x2: (66 + Math.cos(rad) * 58).toFixed(1),
        y2: (66 + Math.sin(rad) * 58).toFixed(1),
      });
    }
    return items;
  }, []);

  return (
    <div className="relative w-[132px] h-[132px] flex items-center justify-center">
      <svg width="132" height="132" viewBox="0 0 132 132" aria-hidden="true">
        {ticks.map((t, i) => {
          let stroke = 'var(--seg-off)';
          if (i < filled) {
            stroke = i >= filled - 2 ? 'var(--green)' : 'var(--seg-on)';
          }
          return (
            <line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={stroke}
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div className="absolute w-[68px] h-[68px] rounded-full bg-[#141714] dark:bg-[#232823] text-white flex flex-col items-center justify-center leading-tight">
        <span className="font-mono-tabular text-base font-bold">{Math.round(value)}</span>
        <small className="text-[10px] font-medium text-[#94a394]">{unit}</small>
      </div>
    </div>
  );
});

RadialGauge.displayName = 'RadialGauge';

interface DotMeterProps {
  ratio: number;
  count?: number;
  darkSurface?: boolean;
}

export const DotMeter: React.FC<DotMeterProps> = memo(({ratio, count = 14, darkSurface = false}) => {
  const onCount = Math.round(Math.max(0, Math.min(1, ratio)) * count);
  return (
    <div
      className="grid gap-1"
      style={{gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`}}
      aria-hidden="true">
      {Array.from({length: count}, (_, i) => {
        const isOn = i < onCount;
        return (
          <span
            key={i}
            className="aspect-square rounded-full transition-colors duration-150"
            style={{
              backgroundColor: isOn
                ? darkSurface
                  ? 'var(--green)'
                  : 'var(--seg-on)'
                : darkSurface
                  ? '#2a2f2a'
                  : 'var(--seg-off)',
            }}
          />
        );
      })}
    </div>
  );
});

DotMeter.displayName = 'DotMeter';

interface FpsHistoryChartProps {
  history: number[];
  maxObservedFps: number;
}

const CHART_LABELS = ['-7s', '-6s', '-5s', '-4s', '-3s', '-2s', '-1s', 'now'];
const DOT_ROWS = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

export const FpsHistoryChart: React.FC<FpsHistoryChartProps> = memo(({history, maxObservedFps}) => {
  const maxRef = Math.max(60, maxObservedFps);
  const peak = Math.max(...history);
  const peakIdx = history.indexOf(peak);

  return (
    <div className="grid grid-cols-8 gap-1.5 items-end pt-7">
      {history.map((val, idx) => {
        const activeDots = val > 0 ? Math.max(1, Math.min(10, Math.round((val / maxRef) * 10))) : 0;
        const isPeak = idx === peakIdx && peak > 0;

        return (
          <div key={CHART_LABELS[idx]} className="relative flex flex-col items-center gap-1.5">
            {isPeak && (
              <span className="font-mono-tabular absolute -top-6 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#141714] text-white dark:bg-[var(--green)] dark:text-[#072011] whitespace-nowrap">
                {val}
              </span>
            )}
            {DOT_ROWS.map((row) => {
              const active = row <= activeDots;
              return (
                <span
                  key={row}
                  className="w-[7px] h-[7px] rounded-full transition-colors duration-150"
                  style={{
                    backgroundColor: active
                      ? isPeak
                        ? 'var(--green)'
                        : 'var(--seg-on)'
                      : 'var(--seg-off)',
                  }}
                />
              );
            })}
            <span
              className={`font-mono-tabular text-[11px] mt-1 ${
                isPeak ? 'font-bold text-[var(--text)]' : 'text-[var(--text-muted)]'
              }`}>
              {CHART_LABELS[idx]}
            </span>
          </div>
        );
      })}
    </div>
  );
});

FpsHistoryChart.displayName = 'FpsHistoryChart';
