import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Timeseries } from '@/types/statistics'
const hours = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
})
const days = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
})

interface Props {
  series: Timeseries
  metricKey: 'latency_avg_ms' | 'availability_pct' | 'packet_loss_pct'
  name: string
  unit: string
  color: string
}
export default function TrendPlot({
  series,
  metricKey,
  name,
  unit,
  color,
}: Props) {
  const formatTick = (stamp: string) =>
    (series.window.period === '7d' || series.interval === '1d'
      ? days
      : hours
    ).format(new Date(stamp))
  return (
    <div className="plot" aria-label={name + ' over time, UTC'}>
      <ResponsiveContainer width="100%" height="100%" debounce={120}>
        <LineChart
          data={series.points}
          margin={{ left: 12, right: 24, top: 12, bottom: 4 }}
        >
          <CartesianGrid
            vertical={false}
            stroke="#2a394c"
            strokeDasharray="3 4"
          />
          <XAxis
            dataKey="timestamp"
            tickFormatter={formatTick}
            minTickGap={30}
            tickMargin={10}
            tick={{ fill: '#b9c8da', fontSize: 11 }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            width={72}
            tickMargin={8}
            domain={unit === '%' ? [0, 100] : [0, 'auto']}
            unit={unit}
            tick={{ fill: '#b9c8da', fontSize: 11 }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            isAnimationActive={false}
            labelFormatter={(v) =>
              new Date(String(v)).toISOString().slice(0, 16).replace('T', ' ') +
              ' UTC'
            }
            contentStyle={{
              background: '#101c2c',
              border: '1px solid #35465c',
              borderRadius: 6,
            }}
          />
          <Line
            dataKey={metricKey}
            name={name}
            unit={unit}
            type="linear"
            stroke={color}
            strokeWidth={2}
            connectNulls={false}
            dot={{ r: 2, fill: color, strokeWidth: 0 }}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
