// Write the first screen of the review as one static HTML file.
// Usage: node first-screen.mjs <data.js> <out.html>
// The renderer makes the text. This command reads data.js, computes the stamp and writes the file.
// A run that fails leaves no output file, so that an older page cannot be published by mistake.
import { createHash } from 'node:crypto'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { firstScreen, toHtml } from '../crumb-render/render.mjs'

const [dataFile, outFile] = process.argv.slice(2)
// The two files must differ, because a failed run removes the output file.
if (!outFile || resolve(dataFile) === resolve(outFile)) {
  console.error('Usage: node first-screen.mjs <data.js> <out.html>')
  process.exit(2)
}

// data.js is one assignment of a JSON value. The command reads it as text and does not run it.
const PREFIX = 'window.CRUMB_REVIEW = '
function bundle(text) {
  const body = text.trimEnd()
  if (!body.startsWith(PREFIX) || !body.endsWith(';')) return null
  let doc
  try {
    doc = JSON.parse(body.slice(PREFIX.length, -1))
  } catch {
    return null
  }
  const parts = [
    doc,
    doc?.review,
    doc?.evidence,
    doc?.graph,
    doc?.graph?.source,
    doc?.graph?.reader,
  ]
  const whole = parts.every((part) => part && typeof part === 'object')
  return whole && typeof doc.reasons === 'string' ? doc : null
}

const digest = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12)

try {
  const doc = bundle(readFileSync(dataFile, 'utf8'))
  if (!doc) {
    throw Object.assign(new Error('The data file has another shape.'), {
      errors: [`${dataFile} is not a Crumb review bundle.`],
    })
  }
  const { review, reasons, graph, evidence } = doc
  // The stamp says which facts, reasons, code lines and review record made the page.
  const stamp = {
    repo: graph.source.repo,
    base: graph.source.base,
    head: graph.source.head,
    reader: `${graph.reader.name} ${graph.reader.version}`,
    graphDigest: digest(JSON.stringify(graph)),
    reasonsDigest: digest(reasons),
    evidenceDigest: digest(JSON.stringify(evidence)),
    reviewDigest: digest(JSON.stringify(review)),
  }
  const html = toHtml(firstScreen({ graph, reasons, evidence, review, stamp }))
  writeFileSync(outFile, html)
  console.log(
    `${outFile}: ${Buffer.byteLength(html)} bytes, head ${String(stamp.head).slice(0, 8)}, ` +
      `graph ${stamp.graphDigest}, reasons ${stamp.reasonsDigest}, ` +
      `evidence ${stamp.evidenceDigest}, review ${stamp.reviewDigest}`,
  )
} catch (error) {
  rmSync(outFile, { force: true })
  // A fault that the documents explain gives one line for each sentence. Any other error is rethrown.
  if (!error.errors) throw error
  for (const line of error.errors) console.error('error: ' + line)
  process.exit(1)
}
