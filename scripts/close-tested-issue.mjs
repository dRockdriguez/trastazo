// Cierra una issue ya fusionada («por probar») cuando todas sus casillas están marcadas.
import { pathToFileURL } from 'node:url'
import { acceptanceCriteria } from './check-acceptance.mjs'

const LABEL = 'por probar'

export function isReadyToClose({ state, labels, body }) {
  const criteria = acceptanceCriteria(body)
  const merged = labels.some(({ name }) => name === LABEL)
  return state === 'open' && merged && criteria.length > 0 && criteria.every(({ checked }) => checked)
}

async function requestGitHub(method, path, body) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env
  const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}` },
    body: body && JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`GitHub responde ${response.status} a ${method} ${path}`)
  return response.json()
}

async function main() {
  const path = `issues/${process.env.ISSUE}`
  // Se lee ahora, y no del evento: puede haber cambiado mientras esperaba.
  const issue = await requestGitHub('GET', path)
  if (!isReadyToClose(issue)) {
    console.log('Aún no se puede cerrar.')
    return
  }
  // En una sola llamada, para que no se quede cerrada con la etiqueta puesta.
  const labels = issue.labels.map(({ name }) => name).filter((name) => name !== LABEL)
  await requestGitHub('PATCH', path, { state: 'closed', state_reason: 'completed', labels })
  console.log('Cerrada.')
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
