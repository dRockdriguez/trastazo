import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findProblems, linkedIssues, startsSpecChange } from './check-acceptance.mjs'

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

test('Reconoce los enlaces escritos de otras formas', () => {
  const numbers = (body) => linkedIssues(body).map(({ number }) => number)
  assert.deepEqual(numbers('Implementa la issue #7'), [7])
  assert.deepEqual(numbers('Implementa **#7** y #8. Sigue a #9'), [7, 8])
  assert.deepEqual(numbers('Implementa [#7](https://github.com/a/b/issues/7)'), [7])
  assert.deepEqual(linkedIssues('Closes a/b#7'), [{ number: 7, closes: true }])
})

test('Reconoce el título de la lista con otro nivel o con dos puntos', () => {
  for (const title of ['### Qué se comprueba', '## Qué se comprueba:']) {
    assert.equal(findProblems(closing, `${title}\n\n1. [ ] Suena`).length, 1)
  }
})

test('Admite detalles sin casilla debajo de un criterio', () => {
  assert.deepEqual(findProblems(implementing, issue('1. [x] No se corta:', '   - al pausar')), [])
})

test('Reconoce los criterios de David con los dos puntos fuera de la negrita', () => {
  assert.deepEqual(findProblems(implementing, issue('1. [ ] **David**: no se nota retardo')), [])
})

test('Distingue un cambio de OpenSpec nuevo de uno que se archiva o se corrige', () => {
  const file = (status, filename) => [{ status, filename }]
  assert.equal(startsSpecChange(file('added', 'openspec/changes/grabar-video/proposal.md')), true)
  assert.equal(startsSpecChange(file('renamed', 'openspec/changes/archive/2026-grabar-video/proposal.md')), false)
  assert.equal(startsSpecChange(file('added', 'openspec/changes/archive/2026-grabar-video/proposal.md')), false)
  assert.equal(startsSpecChange(file('modified', 'openspec/changes/grabar-video/tasks.md')), false)
})
