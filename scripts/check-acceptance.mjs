// Impide fusionar un pull request si a su issue le quedan criterios de aceptación sin marcar.
// Los que empiezan por «David:» solo los puede probar David: no bloquean, pero la issue sigue abierta.
import { pathToFileURL } from 'node:url'

const LINK = /\b(implementa|close[sd]?|fix(?:es|ed)?|resolve[sd]?):?\s+(?:#|https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/)(\d+)/gi

export function linkedIssues(pullRequestBody) {
  const visible = (pullRequestBody ?? '').replace(/<!--[\s\S]*?-->/g, '')
  return [...visible.matchAll(LINK)].map(([, verb, number]) => ({
    number: Number(number),
    closes: verb.toLowerCase() !== 'implementa',
  }))
}

function acceptanceCriteria(issueBody) {
  const [, section = ''] = (issueBody ?? '').replaceAll('\r', '').split(/^## Qué se comprueba[ \t]*$/m)
  return section
    .split(/^## /m)[0]
    .split('\n')
    .map((line) => line.match(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/))
    .filter(Boolean)
    .map(([, box, text]) => ({
      text,
      hasBox: box !== undefined,
      checked: box?.toLowerCase() === 'x',
      forDavid: /^\W*David:/.test(text),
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
async function fetchBody(path) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env
  const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/${path}`, {
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}` },
  })
  if (!response.ok) throw new Error(`GitHub responde ${response.status} al leer ${path}`)
  return (await response.json()).body
}

async function main() {
  const issues = linkedIssues(await fetchBody(`pulls/${process.env.PULL_REQUEST}`))
  if (issues.length === 0) console.log('El pull request no implementa ninguna issue: no hay criterios que mirar.')
  for (const issue of issues) {
    const problems = findProblems(issue, await fetchBody(`issues/${issue.number}`))
    for (const problem of problems) console.log(`::error::${problem}`)
    if (problems.length > 0) process.exitCode = 1
    else console.log(`#${issue.number}: criterios en regla.`)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
