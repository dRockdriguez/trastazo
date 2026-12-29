import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isReadyToClose } from './close-tested-issue.mjs'

const issue = (body, { state = 'open', label = 'por probar' } = {}) => ({ state, body, labels: [{ name: label }] })
const criteria = (...lines) => ['## Qué se comprueba', '', ...lines].join('\n')

test('Se cierra cuando todas las casillas están marcadas', () => {
  assert.equal(isReadyToClose(issue(criteria('1. [x] Suena', '2. [X] **David:** sin retardo'))), true)
})

test('Sigue abierta si queda alguna casilla sin marcar o no hay ninguna', () => {
  assert.equal(isReadyToClose(issue(criteria('1. [x] Suena', '2. [ ] **David:** sin retardo'))), false)
  assert.equal(isReadyToClose(issue('Sin criterios')), false)
})

test('No se toca si el cambio aún no está fusionado o la issue ya está cerrada', () => {
  const allChecked = criteria('1. [x] Suena')
  assert.equal(isReadyToClose(issue(allChecked, { label: 'en progreso' })), false)
  assert.equal(isReadyToClose(issue(allChecked, { state: 'closed' })), false)
})
