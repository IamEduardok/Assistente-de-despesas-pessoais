import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { money, parseCents, totals } from './money.js'
import { DataTools, Imports, Reports, Trail } from './features.jsx'
import './style.css'

const dateLabel = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' })
const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })
const toDate = (day) => new Date(day + 'T12:00:00')
const dateKey = (date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
  String(date.getDate()).padStart(2, '0')].join('-')

async function api(path, method = 'GET', data) {
  const response = await fetch('/api/' + path, {
    method,
    ...(data && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
  })
  if (!response.ok) {
    const problem = await response.json()
    throw new Error(typeof problem.detail === 'string' ? problem.detail : 'Confira os dados informados.')
  }
  if (response.status !== 204) return response.json()
}

function Summary({ entries }) {
  const { income, expenses, balance } = totals(entries)
  return <dl className="summary">
    <div><dt>Entradas</dt><dd>{money(income)}</dd></div>
    <div><dt>Saídas</dt><dd>{money(expenses)}</dd></div>
    <div><dt>Saldo</dt><dd>{money(balance)}</dd></div>
  </dl>
}

function Calendar({ month, selected, entries, select }) {
  const first = toDate(month + '-01')
  const offset = (first.getDay() + 6) % 7
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return <div className="calendar">
    {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map(day => <div className="weekday" key={day}>{day}</div>)}
    {Array.from({ length: offset }, (_, i) => <div key={'empty-' + i} aria-hidden="true" />)}
    {Array.from({ length: days }, (_, i) => {
      const day = month + '-' + String(i + 1).padStart(2, '0')
      const { income, expenses } = totals(entries.filter(entry => entry.day === day))
      return <button className="day" key={day} aria-pressed={day === selected} onClick={() => select(day)}>
        <b>{i + 1}</b>
        {income > 0 && <span className="income">+{money(income)}</span>}
        {expenses > 0 && <span className="expense">−{money(expenses)}</span>}
      </button>
    })}
  </div>
}

function EntryForm({ entry, onSave, close }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    try {
      await onSave(entry.id, {
        day: fields.day, description: fields.description, category: fields.category,
        cents: parseCents(fields.amount) * (fields.type === 'expense' ? -1 : 1),
      })
    } catch (issue) {
      setError(issue.message)
      setBusy(false)
    }
  }

  return <dialog ref={node => { if (node && !node.open) node.showModal() }}
    onCancel={event => { event.preventDefault(); if (!busy) close() }} className="entry-dialog">
    <form onSubmit={submit}>
      <h2>{entry.id ? 'Editar lançamento' : 'Novo lançamento'}</h2>
      <label>Data<input name="day" type="date" required defaultValue={entry.day} /></label>
      <label>Descrição<input name="description" required maxLength={200} defaultValue={entry.description} /></label>
      <label>Tipo<select name="type" defaultValue={entry.cents > 0 ? 'income' : 'expense'}>
        <option value="expense">Despesa</option><option value="income">Receita</option>
      </select></label>
      <label>Valor em reais<input name="amount" inputMode="decimal" required
        defaultValue={entry.cents ? (Math.abs(entry.cents) / 100).toFixed(2).replace('.', ',') : ''} /></label>
      <label>Categoria<input name="category" maxLength={80} defaultValue={entry.category} /></label>
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={close}>Cancelar</button><button disabled={busy} className="primary">Salvar</button></footer>
    </form>
  </dialog>
}

function App() {
  const [selected, select] = useState(() => dateKey(new Date()))
  const [loaded, setLoaded] = useState({ month: '', entries: [] })
  const [revision, reload] = useState(0)
  const [error, setError] = useState('')
  const [view, setView] = useState('overview')
  const [edit, setEdit] = useState(null)
  const [options, setOptions] = useState({ month: '', budgets: {}, subscriptions: [] })
  const month = selected.slice(0, 7)
  const entries = loaded.month === month ? loaded.entries : []
  const dayEntries = entries.filter(entry => entry.day === selected)
  const monthOptions = options.month === month ? options : { budgets: {}, subscriptions: [] }
  const refresh = () => reload(value => value + 1)

  useEffect(() => {
    let active = true
    Promise.all([api('entries?month=' + month), api('month?month=' + month)])
      .then(([entries, options]) => {
        if (!active) return
        setLoaded({ month, entries })
        setOptions({ month, ...options })
        setError('')
      })
      .catch(issue => { if (active) setError(issue.message) })
    return () => { active = false }
  }, [month, revision])

  function moveMonth(direction) {
    const first = toDate(month + '-01')
    first.setMonth(first.getMonth() + direction)
    select(dateKey(first))
  }

  function openDay(day) {
    select(day)
    setView('calendar')
  }

  async function save(id, entry) {
    await api(id ? 'entries/' + id : 'entries', id ? 'PUT' : 'POST', entry)
    setEdit(null)
    select(entry.day)
    reload(value => value + 1)
  }

  async function remove(entry) {
    if (!window.confirm('Excluir o lançamento “' + entry.description + '”?')) return
    try {
      await api('entries/' + entry.id, 'DELETE')
      reload(value => value + 1)
    } catch (issue) { setError(issue.message) }
  }

  return <>
    <header className="bar"><strong>Pulso</strong><nav aria-label="Navegação principal">
      {Object.entries({ overview: 'Painel', calendar: 'Calendário', trail: 'Minha trilha', import: 'Importar', data: 'Meus dados' })
        .map(([key, title]) => <button key={key} aria-pressed={view === key} onClick={() => setView(key)}>{title}</button>)}
    </nav><button className="primary" onClick={() => setEdit({ day: selected })}>+ Novo lançamento</button></header>
    <main>
      {error && <p role="alert">{error}</p>}
      <div className="month"><h1>{monthLabel.format(toDate(month + '-01'))}</h1>
        <div><button onClick={() => moveMonth(-1)} aria-label="Mês anterior">‹</button>
          <button onClick={() => select(dateKey(new Date()))}>Hoje</button>
          <button onClick={() => moveMonth(1)} aria-label="Próximo mês">›</button></div>
      </div>
      {view === 'calendar' ? <div className="layout">
        <Calendar {...{ month, selected, entries, select }} />
        <aside><h2>{dateLabel.format(toDate(selected))}</h2>
          {!dayEntries.length && <p className="muted">Sem lançamentos nesta data.</p>}
          <ul className="entries">{dayEntries.map(entry => <li key={entry.id}>
            <strong>{entry.description}</strong><span className={entry.cents > 0 ? 'income' : 'expense'}>{money(entry.cents)}</span>
            <small>{entry.category} · {entry.source === 'manual' ? 'Manual' : 'Importado'}</small>
            <div><button onClick={() => setEdit(entry)}>Editar</button><button onClick={() => remove(entry)}>Excluir</button></div>
          </li>)}</ul>
          <Summary entries={dayEntries} />
          <button className="primary" onClick={() => setEdit({ day: selected })}>+ Lançar neste dia</button>
        </aside>
      </div> : null}
      {view === 'overview' && <Reports {...{ entries, month, api, refresh, openDay }} options={monthOptions} openView={setView} />}
      {view === 'trail' && <Trail {...{ entries, month, api, refresh }} target={monthOptions.budgets['@meta']} />}
      {view === 'import' && <Imports {...{ api, refresh }} />}
      {view === 'data' && <DataTools {...{ api, refresh }} />}
    </main>
    {edit && <EntryForm entry={edit} onSave={save} close={() => setEdit(null)} />}
  </>
}

createRoot(document.getElementById('root')).render(<App />)
