import test from 'node:test'
import assert from 'node:assert/strict'
import { dailySpending } from './spending.js'

test('agrupa despesas do mês em centavos e calcula o acumulado', () => {
  const points = dailySpending([
    { day: '2028-02-01', cents: -1250 },
    { day: '2028-02-01', cents: -199 },
    { day: '2028-02-02', cents: 70000 },
    { day: '2028-02-29', cents: -530 },
    { day: '2028-03-01', cents: -100 },
  ], '2028-02')

  assert.equal(points.length, 29)
  assert.deepEqual(points[0], { day: '2028-02-01', spent: 1449, accumulated: 1449 })
  assert.deepEqual(points[1], { day: '2028-02-02', spent: 0, accumulated: 1449 })
  assert.deepEqual(points.at(-1), { day: '2028-02-29', spent: 530, accumulated: 1979 })
})

test('um mês sem lançamentos mantém a série zerada', () => {
  const points = dailySpending([], '2027-02')
  assert.equal(points.length, 28)
  assert.ok(points.every(point => point.spent === 0 && point.accumulated === 0))
})
