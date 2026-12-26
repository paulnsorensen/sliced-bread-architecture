// Join the graph, the evidence, the reasons and the review record into data.js for the offline page.
// Usage: node bundle.mjs <graph.json> <evidence.json> <reasons.crumb> <review.json> <data.js>
import { readFileSync, writeFileSync } from 'node:fs'
import Crumb from '../crumb-language/crumb.js'

const [graphFile, evidenceFile, reasonsFile, reviewFile, outFile] = process.argv.slice(2)
if (!outFile) {
  console.error(
    'Usage: node bundle.mjs <graph.json> <evidence.json> <reasons.crumb> <review.json> <data.js>',
  )
  process.exit(2)
}
const graph = JSON.parse(readFileSync(graphFile, 'utf8'))
const evidence = JSON.parse(readFileSync(evidenceFile, 'utf8'))
const reasons = readFileSync(reasonsFile, 'utf8')
const review = JSON.parse(readFileSync(reviewFile, 'utf8'))

// The page needs only the index entries of the files that the reasons name.
// The graph document then states that its index is a part.
const parsed = Crumb.parse(reasons)
const refs = [
  ...parsed.threads.flatMap((thread) => thread.steps),
  ...parsed.cases.flatMap((item) => item.tests),
  ...parsed.terms.filter((term) => term.ref),
]
const named = new Set(refs.map((item) => item.ref.split('::')[0]))
const index = Object.fromEntries(Object.entries(graph.index).filter(([path]) => named.has(path)))
const { format, ...facts } = graph
const part = { format, partial: true, ...facts, index }

const model = Crumb.bind(part, parsed)
const errors = [...model.errors]
for (const id of Object.keys(review.risks)) {
  if (!model.cases.some((item) => item.id === id)) {
    errors.push(`${reviewFile}: a risk names case ${id}, which the reasons do not declare.`)
  }
}
for (const error of errors) console.error('error: ' + error)
if (errors.length) process.exit(1)

const parts = { review, reasons, graph: part, evidence }
const body = Object.entries(parts)
  .map(([key, value]) => `${JSON.stringify(key)}:${JSON.stringify(value)}`)
  .join(',\n')
writeFileSync(outFile, `window.CRUMB_REVIEW = {\n${body}\n};\n`)
const size = (value) => `${Math.round(JSON.stringify(value).length / 1024)} KB`
console.log(
  `${outFile}: graph ${size(part)} with ${named.size} of ${Object.keys(graph.index).length} index files, ` +
    `evidence ${size(evidence)}, reasons ${size(reasons)}`,
)
