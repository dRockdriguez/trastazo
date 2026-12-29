// Impide fusionar un pull request si a su issue le quedan criterios de aceptación sin marcar.
// Los que empiezan por «David:» solo los puede probar David: no bloquean, pero la issue sigue abierta.
import { pathToFileURL } from 'node:url'

// Desde el verbo hasta el final de la frase, para admitir «Implementa la issue #7 y #8».
const LINK = /\b(implementa|close[sd]?|fix(?:es|ed)?|resolve[sd]?)\b(.*?)(?:[.;]\s|$)/gim
const ISSUE_NUMBER = /(?:#|\/issues\/)(\d+)/g

export function linkedIssues(pullRequestBody) {
  const visible = (pullRequestBody ?? '').replaceAll('\r', '').replace(/<!--[\s\S]*?-->/g, '')
  const closesByNumber = new Map()
  for (const [, verb, rest] of visible.matchAll(LINK)) {
    for (const [, digits] of rest.matchAll(ISSUE_NUMBER)) {
      const number = Number(digits)
      closesByNumber.set(number, closesByNumber.get(number) || verb.toLowerCase() !== 'implementa')
    }
  }
  return [...closesByNumber].map(([number, closes]) => ({ number, closes }))
}

export function startsSpecChange(files) {
  return files.some(({ status, filename }) => status === 'added' && /^openspec\/changes\/(?!archive\/)[^/]+\//.test(filename))
}

export function acceptanceCriteria(issueBody) {
  const [, section = ''] = (issueBody ?? '').replaceAll('\r', '').split(/^#{2,} Qué se comprueba:?[ \t]*$/m)
  return section
    .split(/^#{1,2} /m)[0]
    .split('\n')
    .map((line) => line.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/))
    // Lo que cuelga de un criterio y no tiene casilla es un detalle suyo.
    .filter((match) => match && (match[1] === '' || match[2] !== undefined))
    .map(([, , box, text]) => ({
      text,
      hasBox: box !== undefined,
      checked: box?.toLowerCase() === 'x',
      forDavid: /^\W*David\W*:/.test(text),
    }))
}

export function findProblems({ number, closes }, issueBody) {
  const criteria = acceptanceCriteria(issueBody)
  if (!closes && criteria.length === 0) {
    return [`#${number}: no tiene criterios en «Qué se comprueba».`]
  }
  const pending = criteria.filter(({ checked }) => !checked)
  const problems = pending
    .filter(({ hasBox, forDavid }) => !hasBox || !forDavid)
    .map(({ hasBox, text }) => `#${number}: ${hasBox ? 'falta por marcar' : 'no tiene casilla'} «${text}».`)
  if (closes && pending.some(({ forDavid }) => forDavid)) {
    problems.push(`#${number}: a David le quedan pruebas. Escribe «Implementa #${number}» para que la issue siga abierta.`)
  }
  return problems
}

// Se leen en el momento, y no del evento, para que al repetir el trabajo cuente lo marcado después.
async function fetchFromGitHub(path) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env
  const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/${path}`, {
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}` },
  })
  if (!response.ok) throw new Error(`GitHub responde ${response.status} al leer ${path}`)
  return response.json()
}

async function fetchFiles(pullRequest) {
  const files = []
  for (let page = 1; ; page++) {
    const batch = await fetchFromGitHub(`pulls/${pullRequest}/files?per_page=100&page=${page}`)
    files.push(...batch)
    if (batch.length < 100) return files
  }
}

async function main() {
  const pullRequest = process.env.PULL_REQUEST
  const issues = linkedIssues((await fetchFromGitHub(`pulls/${pullRequest}`)).body)
  const problems = []
  for (const issue of issues) {
    problems.push(...findProblems(issue, (await fetchFromGitHub(`issues/${issue.number}`)).body))
  }
  if (issues.length === 0 && startsSpecChange(await fetchFiles(pullRequest))) {
    problems.push('Trae un cambio de OpenSpec nuevo y no dice qué issue implementa. Escribe «Implementa #número».')
  }
  for (const problem of problems) console.log(`::error::${problem}`)
  if (problems.length > 0) process.exitCode = 1
  else console.log(`Criterios en regla. Issues miradas: ${issues.map(({ number }) => `#${number}`).join(', ') || 'ninguna'}.`)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
