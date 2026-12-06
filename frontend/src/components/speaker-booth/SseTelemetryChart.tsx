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
                <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.34} />
                <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="clarityAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#34d399" stopOpacity={0.34} />
                <stop offset="95%" stopColor="#34d399" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#252f40" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="stage"
              stroke="#93a2b8"
              tick={{ fill: '#93a2b8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
              tickLine={false}
              axisLine={false}
              padding={{ left: 10, right: 14 }}
            />
            <YAxis
              stroke="#93a2b8"
              tick={{ fill: '#93a2b8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
              tickLine={false}
              axisLine={false}
              domain={[0, 200]}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#090a0f',
                border: '1px solid #3c4b66',
                borderRadius: '8px',
                fontFamily: 'JetBrains Mono, monospace',
                fontSize: '12px',
                color: '#f4f6fa',
              }}
              labelStyle={{ color: '#b7c3d6', marginBottom: '4px' }}
            />
            <Area
              type="monotone"
              dataKey="wpm"
              name="WPM"
              stroke="#f59e0b"
              strokeWidth={2}
              dot={{ r: data.length === 1 ? 5 : 3, fill: '#f59e0b', strokeWidth: 0 }}
              activeDot={{ r: 5, fill: '#fbbf24' }}
              fill="url(#wpmAreaGrad)"
              isAnimationActive={!reducedMotion}
              animationDuration={260}
            />
            <Area
              type="monotone"
              dataKey="clarity"
              name="Clarity %"
              stroke="#34d399"
              strokeWidth={2}
              dot={{ r: data.length === 1 ? 5 : 3, fill: '#34d399', strokeWidth: 0 }}
              activeDot={{ r: 5, fill: '#6ee7b7' }}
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
