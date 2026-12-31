import { useEffect, useRef, useState } from 'react'
import { money, parseCents, totals } from './money.js'
import mountain from './mountain.webp'
import route from './trail.json'

export function Reports({ entries, month, options, api, refresh, openView }) {
  const [error, setError] = useState('')
  const spendingByCategory = new Map()
  for (const entry of entries) {
    if (entry.cents >= 0) continue
    const previousTotal = spendingByCategory.get(entry.category) || 0
    spendingByCategory.set(entry.category, previousTotal - entry.cents)
  }
  const configuredLimits = Object.keys(options.budgets).filter(category => category !== '@meta')
  const categories = new Set([...spendingByCategory.keys(), ...configuredLimits])
  async function limit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    try {
      await api('month?month=' + month, 'PUT', { [fields.get('category')]: parseCents(fields.get('amount')) })
      setError('')
      refresh()
    } catch (issue) { setError(issue.message) }
  }
  const { income, expenses, balance } = totals(entries)
  const target = options.budgets['@meta']
  const progress = target ? Math.max(0, Math.min(100, Math.floor(balance / target * 100))) : 0
  const chartDays = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()
  const daily = Array(chartDays).fill(0)
  for (const entry of entries) {
    if (entry.cents >= 0) continue
    const dayIndex = Number(entry.day.slice(8)) - 1
    daily[dayIndex] -= entry.cents
  }
  let cumulative = 0
  const steps = daily.map(value => {
    cumulative += value
    return cumulative
  })
  return <section className="report">
    <div className="chart">
      <p>Despesas acumuladas</p><strong>{money(expenses)}</strong>
      <div className="chart-bars" aria-label="Despesas acumuladas por dia">
        {steps.map((value, i) => <div key={i} title={'Dia ' + (i + 1) + ' · ' + money(value)}
          style={{ height: (expenses ? value / expenses * 100 : 0) + '%' }} />)}
      </div>
      <div className="axis"><span>Dia 1</span><span>Dia {chartDays}</span></div>
      <div className="overview-details">
        <div><h3>Saldo do mês</h3><b>{money(balance)}</b><p>Receitas de {money(income)}</p></div>
        <div><h3>Minha trilha</h3><b>{target ? progress + '%' : 'Meta em aberto'}</b>
          <p><button onClick={() => openView('trail')}>{target ? 'Ver trilha' : 'Definir meta'}</button></p></div>
        <div><h3>Assinaturas</h3>
          {options.subscriptions.length
            ? options.subscriptions.map(entry => <p key={entry.id}>{entry.description} · {money(-entry.cents)}</p>)
            : <p className="muted">Nenhuma cobrança recorrente detectada.</p>}
        </div>
      </div>
    </div>
    <div>
      <h2>Gastos por categoria</h2>
      {[...categories].map(category => {
        const spent = spendingByCategory.get(category) || 0
        const budget = options.budgets[category]
        return <div className="category" key={category}><b>{category}</b><span>{money(spent)}</span>
          <progress value={spent} max={Math.max(expenses, 1)} aria-label={category} />
          {budget && <p className={spent >= budget * .8 ? 'expense' : 'muted'}>
            {spent >= budget ? 'Limite atingido' : 'Restam ' + money(budget - spent) + ' no limite'}
          </p>}
        </div>
      })}
      <form onSubmit={limit} className="settings">
        <h3>Limite por categoria</h3>
        <label>Categoria<input name="category" required maxLength={80} pattern="[^@].*" /></label>
        <label>Limite em reais<input name="amount" required inputMode="decimal" /></label>
        <button>Salvar limite</button>
      </form>
      {error && <p role="alert">{error}</p>}
    </div>
    <footer className="tools"><a href={'/api/export.csv?month=' + month}>Exportar CSV</a>
      <button onClick={() => window.print()}>Imprimir / salvar PDF</button></footer>
  </section>
}

export function Trail({ entries, target, month, api, refresh }) {
  const [error, setError] = useState('')
  const balance = totals(entries).balance
  const percent = target ? Math.max(0, Math.min(100, Math.floor(balance / target * 100))) : 0
  const [left, top] = route[percent]
  const marker = useRef(null)
  const previousPercent = useRef(0)
  useEffect(() => {
    const start = previousPercent.current
    previousPercent.current = percent
    if (start === percent || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const positions = route.slice(Math.min(start, percent), Math.max(start, percent) + 1)
    if (start > percent) positions.reverse()
    const keyframes = positions.map(([x, y]) => ({ left: x + '%', top: y + '%' }))
    const duration = Math.min(2200, 250 + Math.abs(start - percent) * 22)
    const animation = marker.current.animate(keyframes, { duration, easing: 'ease-in-out' })
    return () => animation.cancel()
  }, [percent])
  async function submit(event) {
    event.preventDefault()
    try {
      const amount = new FormData(event.currentTarget).get('amount')
      await api('month?month=' + month, 'PUT', { '@meta': parseCents(amount) })
      setError('')
      refresh()
    } catch (issue) { setError(issue.message) }
  }
  return <section>
    <h2>Minha trilha</h2>
    <div className="mountain"><img src={mountain} alt="Trilha na montanha com uma bandeira no topo" />
      <span ref={marker} className="marker" style={{ left: left + '%', top: top + '%' }} />
    </div>
    <div className="trail-caption"><strong>{percent}%</strong><span>{
      !target ? 'Defina o valor da sua meta mensal.' :
        balance >= target ? 'Meta concluída!' : 'Faltam ' + money(target - balance) + ' para a meta.'
    }</span></div>
    <form className="settings" onSubmit={submit}>
      <label>Meta em reais<input name="amount" inputMode="decimal" required placeholder={target ? money(target) : '1.000,00'} /></label>
      <button className="primary">Salvar meta</button>
    </form>
    {error && <p role="alert">{error}</p>}
  </section>
}

export function Imports({ api, refresh }) {
  const [preview, setPreview] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [inbox, setInbox] = useState({ enabled: false, files: [] })
  useEffect(() => {
    let active = true
    const load = () => api('inbox').then(result => { if (active) setInbox(result) }).catch(() => {})
    load()
    const timer = window.setInterval(load, 3000)
    return () => { active = false; window.clearInterval(timer) }
  }, [api])
  async function inspect(content) {
    setBusy(true)
    try {
      setPreview({ content, rows: await api('import', 'POST', { content }) })
      setMessage('')
    } catch (issue) { setPreview(null); setMessage(issue.message) }
    finally { setBusy(false) }
  }
  async function commit() {
    setBusy(true)
    try {
      const rows = await api('import?commit=true', 'POST', { content: preview.content })
      setMessage(rows.filter(row => !row.duplicate).length + ' lançamentos importados.')
      setPreview(null)
      refresh()
    } catch (issue) { setMessage(issue.message) }
    finally { setBusy(false) }
  }
  return <section>
    <h2>Importar CSV</h2>
    <p>Use as colunas data, descrição e valor. Categoria é opcional. Informe despesas com sinal negativo.</p>
    <input aria-label="Escolher CSV" type="file" accept=".csv,text/csv" disabled={busy}
      onChange={async event => {
        const file = event.target.files[0]
        if (!file) return
        if (file.size > 2_000_000) { setPreview(null); setMessage('Use um CSV de até 2 MB.'); return }
        const bytes = await file.arrayBuffer()
        let content
        try { content = new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
        catch { content = new TextDecoder('windows-1252').decode(bytes) }
        await inspect(content)
      }} />
    <section>
      <h3>Pasta monitorada</h3>
      {!inbox.enabled ? <p className="muted">Pasta desativada. Defina PULSO_INBOX ao iniciar o servidor para autorizar uma pasta.</p>
        : inbox.files.length ? <ul>{inbox.files.map(name => <li key={name}>
        <button disabled={busy} onClick={async () => {
          setBusy(true)
          try { await inspect((await api('inbox/file?name=' + encodeURIComponent(name))).content) }
          catch (issue) { setPreview(null); setMessage(issue.message); setBusy(false) }
        }}>{name}</button>
      </li>)}</ul> : <p className="muted">Nenhum CSV na pasta autorizada.</p>}
    </section>
    {preview && <>
      <ul className="entries">{preview.rows.map((row, i) => <li key={i}>
        <strong>{row.description}</strong><span>{money(row.cents)}</span>
        <small>{row.day} · {row.category}</small><span>{row.duplicate ? 'Possível duplicata' : 'Novo'}</span>
      </li>)}</ul>
      <button className="primary" disabled={busy || preview.rows.every(row => row.duplicate)} onClick={commit}>Importar novos</button>
    </>}
    {message && <p role="status">{message}</p>}
  </section>
}

export function DataTools({ api, refresh }) {
  const [message, setMessage] = useState('')
  async function clear() {
    if (!window.confirm('Excluir todos os lançamentos, metas, limites e correções salvos no Pulso?')) return
    try {
      await api('data', 'DELETE')
      refresh()
      setMessage('Dados excluídos.')
    } catch (issue) { setMessage(issue.message) }
  }
  return <section><h2>Meus dados</h2><p><a href="/api/backup">Baixar backup do SQLite</a></p>
    <button onClick={clear}>Excluir dados do aplicativo</button>
    {message && <p role="status">{message}</p>}
  </section>
}
