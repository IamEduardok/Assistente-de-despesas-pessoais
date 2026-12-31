export function dailySpending(entries, month) {
  const [year, number] = month.split('-').map(Number)
  const days = new Date(year, number, 0).getDate()
  const daily = Array(days).fill(0)

  for (const entry of entries) {
    if (entry.cents >= 0 || !entry.day.startsWith(month + '-')) continue
    daily[Number(entry.day.slice(8)) - 1] -= entry.cents
  }

  let accumulated = 0
  return daily.map((spent, index) => {
    accumulated += spent
    const day = month + '-' + String(index + 1).padStart(2, '0')
    return { day, spent, accumulated }
  })
}
