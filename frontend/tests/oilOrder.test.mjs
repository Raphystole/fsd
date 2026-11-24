import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeVisibleOilOrder, moveOil, oilPositions } from '../src/data/oilOrder.js'

test('inserting a container shifts the intervening containers in order', () => {
  const ids = ['a', 'b', 'c', 'd']
  assert.deepEqual(moveOil(ids, 'a', 2), ['b', 'c', 'a', 'd'])
  assert.deepEqual(moveOil(ids, 'd', 0), ['d', 'a', 'b', 'c'])
  assert.deepEqual(ids, ['a', 'b', 'c', 'd'])
  assert.equal(moveOil(ids, 'a', -1), ids)
  assert.equal(moveOil(ids, 'd', 9), ids)
})

test('reordering search results preserves hidden containers and stock data', () => {
  const oils = ['a', 'hidden', 'b', 'c'].map((id, quantity) => ({ id, quantity }))
  const result = mergeVisibleOilOrder(oils, ['a', 'b', 'c'], ['b', 'c', 'a'])
  assert.deepEqual(result.map(oil => oil.id), ['b', 'hidden', 'c', 'a'])
  assert.equal(result[1], oils[1])
  assert.deepEqual(result.map(oil => oil.quantity), [2, 1, 3, 0])
  assert.deepEqual(oils.map(oil => oil.id), ['a', 'hidden', 'b', 'c'])
})

test('incomplete, duplicate or obsolete references cannot replace the full order', () => {
  const oils = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  for (const ids of [['a'], ['a', 'a'], ['a', 'c'], ['a', 'missing']]) {
    assert.equal(mergeVisibleOilOrder(oils, ['a', 'b'], ids), null)
  }
})

test('preview spacing follows each container width rather than fixed-size slots', () => {
  const positions = oilPositions(['large', 'medium', 'small'], new Map([
    ['small', 70.5], ['medium', 84], ['large', 140.5],
  ]), 4, 2)
  assert.deepEqual([...positions], [['large', 2], ['medium', 146.5], ['small', 234.5]])
})
