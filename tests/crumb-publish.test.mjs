import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

// No test here calls GitHub. Each run of publish.sh finds a stand-in for gh first on PATH.
const script = fileURLToPath(new URL('../prototypes/crumb-publish/publish.sh', import.meta.url))
const SHA = '0123456789abcdef0123456789abcdef01234567'
const LIST = 'repos/o/r/pulls/7/artifacts'
const ARTIFACT = `${LIST}/crumb`
const VERSION = 'X-GitHub-Api-Version: 2026-03-10'
const remove = (target) => `gh api -X DELETE ${target} -H '${VERSION}'`
const PAGE = '<!doctype html>\n<p>a page</p>\n'

// The stand-in for gh writes each call to the file `calls`. It answers the read-back from the
// file `reply.json`, and it fails when that file is missing. The PUT fails when the file
// `put-fails` exists. The list of artifacts gives the number 3 for each name. It fails when the
// file `list-fails` exists, and it gives no number when the file `no-number` exists.
const STAND_IN = `#!/bin/sh
here="$(dirname "$0")"
echo "$*" >>"$here/calls"
case "$*" in
  *"--jq .head.sha"*) echo ${SHA} ;;
  *"-X PUT"*) [ ! -e "$here/put-fails" ] ;;
  *"select(.name"*) [ ! -e "$here/list-fails" ] && { [ -e "$here/no-number" ] || echo 3; } ;;
  *) cat "$here/reply.json" ;;
esac
`

// Run `work` in a new folder that holds the stand-in. The folder is removed at the end.
function inFolder(work) {
  const dir = mkdtempSync(join(tmpdir(), 'crumb-publish-'))
  try {
    program(dir, 'gh', STAND_IN)
    return work(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function program(dir, name, text) {
  writeFileSync(join(dir, name), text)
  chmodSync(join(dir, name), 0o755)
}

// Run publish.sh in the folder. The script also puts its own temporary folder there.
function publish(dir, args, env = {}) {
  return spawnSync('bash', [script, ...args], {
    cwd: dir,
    encoding: 'utf8',
    env: { PATH: `${dir}:${process.env.PATH}`, TMPDIR: dir, ...env },
  })
}

// Write a page and check it with --dry-run. The file name is relative to the folder.
function dryRun(dir, name, text, env) {
  writeFileSync(join(dir, name), text)
  return publish(dir, ['--dry-run', name, 'o/r', '7', 'crumb'], env)
}

function calls(dir) {
  const file = join(dir, 'calls')
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n') : []
}

// A refusal exits with 1, prints one line that matches, and does not call gh.
function refused(dir, run, pattern) {
  assert.equal(run.status, 1, run.stdout + run.stderr)
  assert.match(run.stderr, pattern)
  assert.equal(run.stderr.trim().split('\n').length, 1, run.stderr)
  assert.deepEqual(calls(dir), [])
}

test('a page that loads no other file passes, and --dry-run sends nothing', () =>
  inFolder((dir) => {
    const pages = {
      'data.html': '<img src="data:image/png;base64,AAAA">\n<video poster = \'DATA:image/png,a\'>',
      'script.html': '<script>document.title = "a"</script>\n<style>p { color: red }</style>',
      'text.html':
        '<meta charset="utf-8">' +
        '<pre>img src&#61;"x" and &lt;link rel&#61;"a"&gt; and http-equiv&#61;"b"</pre>',
      'links.html': '<a href="https://example.com/">a link</a>',
      'svg.html':
        '<svg><g id="a"/><use href="#a"/><image xlink:href="data:image/png,a"/></svg>' +
        '<a href="https://example.com/">a link after the picture</a>',
      '-dash.html': PAGE,
    }
    for (const [name, text] of Object.entries(pages)) {
      const run = dryRun(dir, name, text)
      assert.equal(run.status, 0, name + ': ' + run.stderr)
      assert.match(run.stdout, /passes the checks\. Nothing was sent\./)
      assert.ok(run.stdout.includes(`gh api -X PUT ${ARTIFACT} -H '${VERSION}'`), name)
    }
    assert.deepEqual(calls(dir), [])
  }))

test('a page that loads another file is refused', () =>
  inFolder((dir) => {
    const attribute = /a src, srcset, poster or background that is not a data: address/
    const image = /an <image> or <feImage> element with an href that is not a data: address/
    const pages = [
      ['link.html', '<link rel="stylesheet" href="a.css">', /a <link> element/],
      ['link-lines.html', '<p>a</p><LINK\nrel="stylesheet"\nhref="a.css">', /a <link> element/],
      ['base.html', '<base href="https://example.com/">', /a <base> element/],
      ['object.html', '<object data="a.svg"></object>', /a <object> element/],
      ['embed.html', '<embed type="image/svg+xml">', /a <embed> element/],
      ['iframe.html', '<iframe srcdoc="a"></iframe>', /a <iframe> element/],
      ['frame.html', '<frameset><frame name="a"></frameset>', /a <frame> element/],
      [
        'meta.html',
        '<meta http-equiv="refresh" content="0;url=https://example.com/">',
        /a <meta> element with http-equiv/,
      ],
      [
        'meta-lines.html',
        '<meta content="a>b"\nhttp-equiv\n=\n"refresh">',
        /a <meta> element with http-equiv/,
      ],
      ['-x.html', '<script src="https://example.com/x.js"></script>', attribute],
      ['src-line.html', '<img src\n="https://example.com/a.png">', attribute],
      ['src-bare.html', '<IMG SRC = a.png>', attribute],
      ['srcset.html', '<img srcset="https://example.com/a.png 1x">', attribute],
      ['poster.html', "<video poster='a.png'></video>", attribute],
      ['background.html', '<body background="a.png">', attribute],
      ['image.html', '<svg><image href="https://example.com/a.png"/></svg>', image],
      ['image-quote.html', '<svg><image aria-label="a>b"\nxlink:href="a.png"/></svg>', image],
      ['feimage.html', '<svg><filter><feImage href="a.png"/></filter></svg>', image],
      [
        'use.html',
        '<svg><use href="a#b"/></svg>',
        /a <use> element with an href that does not start with #/,
      ],
    ]
    for (const [name, text, pattern] of pages) {
      refused(dir, dryRun(dir, name, text), pattern)
    }
    // A byte that is not UTF-8 hides nothing from the checks, in any locale.
    const bytes = Buffer.from('<meta a="\xff" http-equiv="refresh">', 'latin1')
    refused(
      dir,
      dryRun(dir, 'bytes.html', bytes, { LC_ALL: 'C.UTF-8' }),
      /a <meta> element with http-equiv/,
    )
    // Without --dry-run, a refused page stops the script before the first call of gh.
    refused(dir, publish(dir, ['link.html', 'o/r', '7', 'crumb']), /a <link> element/)
  }))

test('a script element with an href is refused', () =>
  inFolder((dir) => {
    // In SVG, a script element loads the file that its href names.
    const pattern = /a <script> element with an href, so it can load another file/
    const pages = [
      ['script-href.html', '<svg><script href="a.js"/></svg>'],
      ['script-xlink.html', '<svg><SCRIPT type="a>b"\nxlink:href = \'a.js\'></SCRIPT></svg>'],
    ]
    for (const [name, text] of pages) {
      refused(dir, dryRun(dir, name, text), pattern)
    }
    // An inline script that holds the word href stays allowed.
    const inline = '<script type="module">location.href = "#a"</script>'
    const run = dryRun(dir, 'script-inline.html', inline)
    assert.equal(run.status, 0, run.stderr)
  }))

test('a grep error stops the script', () =>
  inFolder((dir) => {
    program(dir, 'grep', '#!/bin/sh\nexit 2\n')
    refused(dir, dryRun(dir, 'page.html', PAGE), /grep failed with status 2/)
  }))

test('the size bound is a number of bytes in base 10', () =>
  inFolder((dir) => {
    refused(
      dir,
      dryRun(dir, 'big.html', 'x'.repeat(1000001)),
      /big\.html has 1000001 bytes, and the bound is 1000000/,
    )
    const text = 'x'.repeat(80)
    assert.equal(dryRun(dir, 'small.html', text, { CRUMB_MAX_BYTES: '80' }).status, 0)
    refused(
      dir,
      dryRun(dir, 'small.html', text, { CRUMB_MAX_BYTES: '79' }),
      /small\.html has 80 bytes, and the bound is 79/,
    )
    // The shell reads 0100 as 64 and cannot read 08. Each of them is refused by name.
    for (const max of ['0100', '08', '1e3', '-1', '9'.repeat(19)]) {
      refused(
        dir,
        dryRun(dir, 'small.html', text, { CRUMB_MAX_BYTES: max }),
        /CRUMB_MAX_BYTES must be a number of bytes in base 10, with no leading zero/,
      )
    }
  }))

test('a bad argument is refused', () =>
  inFolder((dir) => {
    writeFileSync(join(dir, 'page.html'), PAGE)
    const bad = [
      [['page.html', 'a/b;c', '7', 'crumb'], /the repository must be owner\/name/],
      [['page.html', 'owner', '7', 'crumb'], /the repository must be owner\/name/],
      [['page.html', 'o/r', '7a', 'crumb'], /the pull request number must be digits/],
      [['page.html', 'o/r', '7', 'my page'], /the artifact name must be letters/],
      [['page.html', 'o/r', '7', '../crumb'], /the artifact name must be letters/],
      [['missing.html', 'o/r', '7', 'crumb'], /cannot read the file missing\.html/],
      [['page.html', 'o/r', '7'], /usage: publish\.sh/],
    ]
    for (const [args, pattern] of bad) {
      refused(dir, publish(dir, ['--dry-run', ...args]), pattern)
      refused(dir, publish(dir, args), pattern)
    }
  }))

// Run publish.sh without --dry-run against the stand-in. `reply` is the reply to the read-back.
function send(dir, reply, name = 'page.html') {
  writeFileSync(join(dir, name), PAGE)
  rmSync(join(dir, 'calls'), { force: true })
  if (reply !== undefined) writeFileSync(join(dir, 'reply.json'), JSON.stringify(reply))
  return publish(dir, [name, 'o/r', '7', 'crumb'])
}

// After the PUT, a failure says that the artifact is published and how to remove it.
function publishedBut(run, pattern, target = `${LIST}/3`) {
  assert.equal(run.status, 1, run.stdout + run.stderr)
  assert.match(run.stdout, /the artifact crumb is now published on pull request 7 of o\/r/)
  assert.match(run.stderr, /the artifact crumb IS published on pull request 7 of o\/r, but /)
  assert.match(run.stderr, pattern)
  assert.ok(run.stderr.includes(`to remove it, run: ${remove(target)}\n`), run.stderr)
  assert.doesNotMatch(run.stdout, /read back artifact/)
}

test('the read-back passes when the stored text equals the file', () =>
  inFolder((dir) => {
    const run = send(dir, { artifact: { number: 3, body: PAGE } })
    assert.equal(run.status, 0, run.stderr)
    assert.equal(run.stderr, '')
    assert.deepEqual(run.stdout.trim().split('\n'), [
      'the artifact crumb is now published on pull request 7 of o/r, at commit 01234567',
      'read back artifact 3 (crumb) of o/r#7: the stored text equals page.html, 30 bytes',
    ])
    // GitHub reads one artifact by its number, so the read-back does not use the name.
    assert.deepEqual(calls(dir), [
      'api repos/o/r/pulls/7 --jq .head.sha',
      `api -X PUT ${ARTIFACT} -H ${VERSION} -f type=embedded_html -F body=@page.html -f commit_oid=${SHA}`,
      `api ${LIST} -H ${VERSION} --jq .[] | select(.name == "crumb") | .number`,
      `api ${LIST}/3 -H ${VERSION}`,
    ])

    // gh gets ./ before a file name that starts with a dash.
    const dash = send(dir, { artifact: { number: 3, body: PAGE } }, '-page.html')
    assert.equal(dash.status, 0, dash.stderr)
    assert.match(calls(dir)[1], / -F body=@\.\/-page\.html /)
  }))

test('a list of artifacts without the number says that the artifact is published', () =>
  inFolder((dir) => {
    // Before the number is known, the command that removes the artifact names it by name.
    writeFileSync(join(dir, 'no-number'), '')
    const none = send(dir, { artifact: { number: 3, body: PAGE } })
    publishedBut(none, /but the list of artifacts does not hold the name crumb\n/, ARTIFACT)
    assert.equal(calls(dir).length, 3)

    writeFileSync(join(dir, 'list-fails'), '')
    const failed = send(dir, { artifact: { number: 3, body: PAGE } })
    publishedBut(failed, /but the request that lists the artifacts failed\n/, ARTIFACT)
    assert.equal(calls(dir).length, 3)
  }))

test('a failed PUT does not say that the artifact is published', () =>
  inFolder((dir) => {
    writeFileSync(join(dir, 'put-fails'), '')
    const run = send(dir, { artifact: { number: 3, body: PAGE } })
    assert.notEqual(run.status, 0)
    assert.doesNotMatch(run.stdout + run.stderr, /published/)
    assert.equal(calls(dir).length, 2)
  }))

test('a failed read-back request says that the artifact is published', () =>
  inFolder((dir) => {
    const run = send(dir, undefined)
    publishedBut(run, /but the request that reads it back failed\n/)
    assert.doesNotMatch(run.stderr, /no text body|differs/)
  }))

test('a reply with no text body is not reported as changed text', () =>
  inFolder((dir) => {
    for (const reply of [{ artifact: { number: 3 } }, { artifact: { body: null } }, {}]) {
      const run = send(dir, reply)
      publishedBut(run, /but the reply to the read-back has no text body\n/)
      assert.doesNotMatch(run.stderr, /differs/)
    }
  }))

test('changed text is reported with the two byte counts', () =>
  inFolder((dir) => {
    // GitHub could cut the last line end. Then the stored text is one byte shorter.
    const run = send(dir, { artifact: { number: 3, body: PAGE.trimEnd() } })
    publishedBut(
      run,
      /but the stored text differs from page\.html: the file has 30 bytes and the stored text has 29 bytes\n/,
    )
    assert.doesNotMatch(run.stderr, /no text body/)
    // An empty body is a string, so it counts as changed text.
    publishedBut(send(dir, { artifact: { body: '' } }), /the stored text has 0 bytes\n/)
  }))
