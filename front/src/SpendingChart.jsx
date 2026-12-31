import { useState } from 'react'
import { dailySpending } from './spending.js'
import { money } from './money.js'

const dateLabel = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' })
const axisLabel = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const plot = { left: 70, right: 680, top: 16, bottom: 218 }
const gridLines = 4

function tickSize(maximum) {
  const rawStep = Math.max(1, maximum / gridLines)
  const magnitude = 10 ** Math.floor(Math.log10(rawStep))
  return [1, 2, 2.5, 5, 10].find(step => step * magnitude >= rawStep) * magnitude
}

export function SpendingChart({ entries, month, onDay }) {
  const [mode, setMode] = useState('accumulated')
  const [selectedDay, selectDay] = useState(null)
  const days = dailySpending(entries, month)
  const latestExpense = days.findLastIndex(day => day.spent > 0)
  const tick = tickSize(Math.max(...days.map(day => day[mode])))
  const points = days.map((day, index) => ({
    ...day,
    x: plot.left + index / (days.length - 1) * (plot.right - plot.left),
    y: plot.bottom - day[mode] / (tick * gridLines) * (plot.bottom - plot.top),
  }))
  const selected = selectedDay ?? Math.max(0, latestExpense)
  const current = points[selected]
  const line = points.map(({ x, y }) => x + ',' + y).join(' ')
  const area = plot.left + ',' + plot.bottom + ' ' + line + ' ' + plot.right + ',' + plot.bottom
  const date = dateLabel.format(new Date(current.day + 'T12:00:00'))
  const caption = mode === 'spent' ? 'Gasto no dia' : 'Acumulado até o dia'

  return <section className="spending-chart" aria-label="Evolução das despesas">
    <div className="chart-heading">
      <div><h2>Despesas do mês</h2><strong>{money(days.at(-1).accumulated)}</strong></div>
      <div className="chart-modes" role="group" aria-label="Modo do gráfico">
        <button aria-pressed={mode === 'accumulated'} onClick={() => setMode('accumulated')}>Acumulado</button>
        <button aria-pressed={mode === 'spent'} onClick={() => setMode('spent')}>Por dia</button>
      </div>
    </div>

    <svg viewBox="0 0 700 253" aria-hidden="true">
      <defs>
        <linearGradient id="spending-fill" x2="0" y2="1">
          <stop stopColor="#e79c6b" stopOpacity=".42" />
          <stop offset="100%" stopColor="#e79c6b" stopOpacity=".06" />
        </linearGradient>
      </defs>
      {Array.from({ length: gridLines + 1 }, (_, index) => {
        const y = plot.bottom - index / gridLines * (plot.bottom - plot.top)
        return <g key={index}>
          <line x1={plot.left} x2={plot.right} y1={y} y2={y} className="chart-grid" />
          <text textAnchor="end" x={plot.left - 9} y={y + 4}>{axisLabel.format(index * tick / 100)}</text>
        </g>
      })}
      <polygon points={area} fill="url(#spending-fill)" />
      <polyline points={line} className="chart-line" />
      <line x1={current.x} x2={current.x} y1={plot.top} y2={plot.bottom} className="chart-guide" />
      {points.map((point, index) => <g key={point.day}>
        <circle cx={point.x} cy={point.y} r={index === selected ? 5.5 : 2.6}
          className={index === selected ? 'chart-point chart-point-active' : 'chart-point'} />
        {(index % 5 === 0 || index === points.length - 1) && (
          <text x={point.x} y={plot.bottom + 22} textAnchor="middle">{index + 1}</text>
        )}
      </g>)}
      {points.map((point, index) => {
        const halfStep = (plot.right - plot.left) / (points.length - 1) / 2
        return <rect key={point.day} x={point.x - halfStep} y={plot.top - 8}
          width={halfStep * 2} height={plot.bottom - plot.top + 26}
          className="chart-hit" onPointerEnter={() => selectDay(index)} onClick={() => onDay(point.day)} />
      })}
    </svg>

    <div className="chart-readout">
      <label>Dia <input type="range" min="1" max={days.length} value={selected + 1}
        aria-valuetext={date + ' · ' + caption + ' ' + money(current[mode])}
        onChange={event => selectDay(Number(event.target.value) - 1)} /></label>
      <p><b>{date}</b> <span>{caption} · {money(current[mode])}</span></p>
      <button onClick={() => onDay(current.day)}>Ver no calendário</button>
    </div>
    {latestExpense < 0 && <p className="muted">Nenhuma despesa registrada neste mês.</p>}
  </section>
}
