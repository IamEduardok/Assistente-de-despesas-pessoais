import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCents, totals } from './money.js'

test('interpreta centavos sem arredondamento', () => {
  assert.equal(parseCents('1.234,05'), 123405)
  assert.equal(parseCents('7,5'), 750)
  assert.throws(() => parseCents('1,234'))
})

test('separa entradas e saídas no mesmo dia', () => {
  assert.deepEqual(totals([{ cents: 70000 }, { cents: -12000 }, { cents: -4000 }]),
    { income: 70000, expenses: 16000, balance: 54000 })
})
