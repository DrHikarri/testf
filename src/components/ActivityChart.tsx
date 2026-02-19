import { ResponsiveContainer, BarChart, Bar, XAxis, Tooltip, Cell } from 'recharts';
import { useI18n } from '../contexts/I18nContext';

interface ActivityChartProps {
    data: Record<string, number>; // Date -> XP
    days?: number;
}

export const ActivityChart = ({ data, days = 14 }: ActivityChartProps) => {
    const { language } = useI18n();

    // Generate last N days data
    const chartData = [];
    const today = new Date();
    for (let i = days - 1; i >= 0; i--) {
        const d = new Date();
        d.setDate(today.getDate() - i);
        const dateStr = d.toISOString().split('T')[0];
        const dayLabel = d.toLocaleDateString(language, { weekday: 'short' });

        chartData.push({
            date: dateStr,
            day: dayLabel,
            xp: data[dateStr] || 0,
            isToday: i === 0
        });
    }

    return (
        <div className="w-full h-full">
            <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                    <XAxis
                        dataKey="day"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#64748b', fontSize: 12 }}
                        dy={10}
                    />
                    <Tooltip
                        cursor={{ fill: '#334155', opacity: 0.2 }}
                        contentStyle={{
                            backgroundColor: '#0f172a',
                            border: '1px solid #1e293b',
                            borderRadius: '8px',
                            color: '#fff'
                        }}
                        formatter={(value: number | undefined) => [`${value || 0} XP`, ''] as any}
                        labelStyle={{ color: '#94a3b8', marginBottom: '0.25rem' }}
                    />
                    <Bar dataKey="xp" radius={[4, 4, 0, 0]}>
                        {chartData.map((entry, index) => (
                            <Cell
                                key={`cell-${index}`}
                                fill={entry.isToday ? '#8b5cf6' : '#3b82f6'}
                                fillOpacity={entry.isToday ? 1 : 0.6}
                            />
                        ))}
                    </Bar>
                </BarChart>
            </ResponsiveContainer>
        </div>
    );
};
