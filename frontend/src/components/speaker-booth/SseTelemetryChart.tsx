import { type ReactNode, useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SpeakerBoothStreamEvent } from '../../types/passport';

interface SseTelemetryChartProps {
  readonly events: readonly SpeakerBoothStreamEvent[];
  readonly reducedMotion: boolean;
}

interface TelemetryPoint {
  readonly stage: string;
  readonly wpm: number;
  readonly clarity: number;
  readonly confidence: number;
}

const STANDBY_SERIES: readonly TelemetryPoint[] = [
  { stage: 'Opening', wpm: 128, clarity: 86, confidence: 84 },
  { stage: 'Midpoint', wpm: 138, clarity: 91, confidence: 89 },
  { stage: 'Finish', wpm: 142, clarity: 96, confidence: 94 },
];

export function SseTelemetryChart({ events, reducedMotion }: SseTelemetryChartProps): ReactNode {
  const data = useMemo<readonly TelemetryPoint[]>(() => {
    if (events.length === 0) {
      return STANDBY_SERIES;
    }
    return events.map((ev) => ({
      stage:
        ev.event_type === 'final_summary'
          ? 'Finish'
          : ev.chunk_index === 1
            ? 'Opening'
            : 'Midpoint',
      wpm: ev.wpm,
      clarity: ev.clarity_score,
      confidence: ev.confidence_score,
    }));
  }, [events]);

  const isLive = events.length > 0;

  return (
    <div
      className="sse-chart-card"
      role="region"
      aria-label="Speaking pace and clarity progression chart"
      data-testid="sse-recharts-graph"
    >
      <div className="sse-chart-header">
        <span className="metric-label">
          {isLive ? 'Pace & Clarity Progression' : 'Target Speaking Cadence'}
        </span>
        <span className="sse-chart-legend" aria-hidden="true">
          <span className="legend-dot legend-wpm" /> WPM
          <span className="legend-dot legend-clarity" /> Clarity %
        </span>
      </div>

      <div className="sse-chart-canvas">
        <ResponsiveContainer width="100%" height={152} minWidth={200}>
          <AreaChart data={[...data]} margin={{ top: 8, right: 24, left: -16, bottom: 0 }}>
            <defs>
              <linearGradient id="wpmAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#6033de" stopOpacity={0.26} />
                <stop offset="95%" stopColor="#6033de" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="clarityAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#0b6e4f" stopOpacity={0.26} />
                <stop offset="95%" stopColor="#0b6e4f" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#dfdee4" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="stage"
              stroke="#585666"
              tick={{ fill: '#585666', fontSize: 11, fontFamily: 'Inter, sans-serif' }}
              tickLine={false}
              axisLine={false}
              padding={{ left: 10, right: 14 }}
            />
            <YAxis
              stroke="#585666"
              tick={{ fill: '#585666', fontSize: 11, fontFamily: 'Inter, sans-serif' }}
              tickLine={false}
              axisLine={false}
              domain={[0, 200]}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#ffffff',
                border: '1px solid #c5c2d4',
                borderRadius: '8px',
                fontFamily: 'Inter, sans-serif',
                fontSize: '12px',
                color: '#17161d',
              }}
              labelStyle={{ color: '#484654', marginBottom: '4px', fontWeight: 600 }}
            />
            <Area
              type="monotone"
              dataKey="wpm"
              name="WPM"
              stroke="#6033de"
              strokeWidth={2}
              dot={{ r: data.length === 1 ? 5 : 3, fill: '#6033de', strokeWidth: 0 }}
              activeDot={{ r: 5, fill: '#4e24c6' }}
              fill="url(#wpmAreaGrad)"
              isAnimationActive={!reducedMotion}
              animationDuration={260}
            />
            <Area
              type="monotone"
              dataKey="clarity"
              name="Clarity %"
              stroke="#0b6e4f"
              strokeWidth={2}
              dot={{ r: data.length === 1 ? 5 : 3, fill: '#0b6e4f', strokeWidth: 0 }}
              activeDot={{ r: 5, fill: '#08543c' }}
              fill="url(#clarityAreaGrad)"
              isAnimationActive={!reducedMotion}
              animationDuration={260}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
