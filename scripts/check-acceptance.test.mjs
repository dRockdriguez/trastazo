import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findProblems, linkedIssues } from './check-acceptance.mjs'

const issue = (...criteria) =>
  ['## Qué hace', '', '- [ ] Esto no es un criterio', '', '## Qué se comprueba', '', ...criteria, '', '## Qué queda fuera', '', '- Nada'].join('\n')
const implementing = { number: 7, closes: false }
const closing = { number: 7, closes: true }

test('Encuentra las issues que el pull request implementa o cierra', () => {
  const body = 'Implementa #7\nCloses #8\nImplementa https://github.com/a/b/issues/9\nVer #10\n<!-- Closes #11 -->'
  assert.deepEqual(linkedIssues(body), [
    { number: 7, closes: false },
    { number: 8, closes: true },
    { number: 9, closes: false },
  ])
  assert.deepEqual(linkedIssues(null), [])
})

test('Bloquea si queda sin marcar un criterio de Claude', () => {
  const problems = findProblems(implementing, issue('1. [x] Suena', '2. [ ] No hay cortes'))
  assert.equal(problems.length, 1)
  assert.match(problems[0], /#7.*No hay cortes/)
  assert.deepEqual(findProblems(implementing, issue('1. [x] Suena', '- [X] No hay cortes')), [])
})

test('No bloquea si solo quedan sin marcar criterios de David', () => {
  assert.deepEqual(findProblems(implementing, issue('1. [x] Suena', '2. [ ] **David:** no se nota retardo')), [])
})

test('Bloquea si al fusionar se cerraría una issue con criterios de David sin marcar', () => {
  const pending = issue('1. [x] Suena', '2. [ ] **David:** no se nota retardo')
  assert.match(findProblems(closing, pending).join(), /Implementa #7/)
  assert.deepEqual(findProblems(closing, issue('1. [x] **David:** no se nota retardo')), [])
})

test('Bloquea si la issue que se implementa no tiene criterios con casilla', () => {
  assert.match(findProblems(implementing, 'Sin criterios').join(), /no tiene criterios/)
  assert.match(findProblems(implementing, issue('1. [x] Suena', '2. **David:** sin casilla')).join(), /no tiene casilla/)
})

test('Deja cerrar una issue sin criterios, como la de un error', () => {
  assert.deepEqual(findProblems(closing, 'Al pausar sigue sonando.'), [])
})

test('También cuenta las casillas anidadas', () => {
  assert.equal(findProblems(implementing, issue('1. [x] Suena', '   - [ ] También en bucle')).length, 1)
})
