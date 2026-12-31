const format = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function money(cents) { return format.format(cents / 100) }

export function parseCents(text) {
  const value = text.trim()
  const brazilian = /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/
  if (!brazilian.test(value)) throw new Error('Informe um valor como 25,90.')
  const [whole, fraction = ''] = value.replaceAll('.', '').split(',')
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > 100_000_000_000) {
    throw new Error('Informe um valor positivo dentro do limite.')
  }
  return cents
}

export function totals(entries) {
  const income = entries.reduce((sum, entry) => sum + Math.max(entry.cents, 0), 0)
  const expenses = entries.reduce((sum, entry) => sum + Math.max(-entry.cents, 0), 0)
  return { income, expenses, balance: income - expenses }
}
