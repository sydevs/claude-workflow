/**
 * Is this PR only translations? `translationOnly.repos` in loop-config.json
 * names, per repo, the translation schemas, the committed machine translations
 * and the generated types a key addition touches. A PR whose every file is one
 * of those, and whose every change only adds a key or translates one afresh,
 * needs no critic, and a bot's own is approved by Actions as a contract sync is.
 * (why: docs/why.md#a-translation-key-is-approved-by-actions)
 *
 * It reads contents, not just paths: a path check alone would pass a PR that
 * renames a key the consumers read, or adds `maxLength` to a leaf that
 * production data already breaks. Anything it cannot read, or cannot prove
 * an addition, is not translation-only, and gets the full treatment.
 *
 * A `contractSync` copy of another repo's file is written by the sync alone,
 * so it is no translation file on any other branch, whatever a glob says. On
 * the sync's own PR it is, unread: the consumer's CI holds it to what the
 * sync command writes, and the machine text translated for it is what this
 * check reads. (why: docs/why.md#a-contract-flows-from-whichever-repo-owns-the-file,
 * docs/why.md#a-schema-sync-is-translated-as-it-opens)
 */

import { matchesGlob } from 'node:path'
import { isDeepStrictEqual as same } from 'node:util'

/** Marks the translation check's own approval, so only that one is ever dismissed. */
export const TRANSLATION_APPROVAL_MARKER = '<!-- sydevs-translation-check -->'

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/**
 * The repo's rules, with the copies it may not hand-edit, or null when it
 * declares none. `sync`: the PR is the contract sync's own, where a copy counts.
 */
export function translationRules(config, repoName, { sync = false } = {}) {
  const rules = config.translationOnly?.repos?.[repoName]
  return rules ? { ...rules, copies: config.contractSync?.consumers?.[repoName]?.paths || [], sync } : null
}

/** Which kind of translation file a path is, or null. A copy is one only on the sync's own PR. */
export function kindOf(rules, path) {
  if ((rules?.copies || []).includes(path)) return rules.sync ? 'copies' : null
  for (const kind of ['schemas', 'machine', 'generated']) {
    if ((rules?.[kind] || []).some((g) => matchesGlob(path, g))) return kind
  }
  return null
}

const LEAF_KEYS = new Set(['type', 'description', 'default'])
const GROUP_KEYS = new Set(['type', 'description', 'properties', 'additionalProperties'])

/** A schema node a PR may add: a plain string leaf, or a closed group of them. */
function newSchemaNode(n) {
  if (!isObj(n)) return false
  const keys = Object.keys(n)
  if (n.type === 'string') {
    return keys.every((k) => LEAF_KEYS.has(k)) && ['description', 'default'].every((k) => n[k] === undefined || typeof n[k] === 'string')
  }
  if (n.type !== 'object' || !keys.every((k) => GROUP_KEYS.has(k))) return false
  if (n.description !== undefined && typeof n.description !== 'string') return false
  if (n.additionalProperties !== undefined && n.additionalProperties !== false) return false
  const props = Object.values(n.properties || {})
  return props.length > 0 && props.every(newSchemaNode)
}

/**
 * How many keys `head` adds to the schema `base`, or -1 when it changes
 * anything else. A group may gain `properties` and nothing more; every leaf
 * it already had is unchanged, so no `required`, no constraint, no rename.
 */
export function schemaAdds(base, head) {
  if (!(isObj(base) && base.type === 'object' && isObj(base.properties))) return same(base, head) ? 0 : -1
  if (!isObj(head) || !isObj(head.properties)) return -1
  const rest = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'properties'))
  if (!same(rest(base), rest(head))) return -1
  let adds = 0
  for (const [k, v] of Object.entries(head.properties)) {
    if (!Object.hasOwn(base.properties, k)) {
      if (!newSchemaNode(v)) return -1
      adds++
      continue
    }
    const n = schemaAdds(base.properties[k], v)
    if (n < 0) return -1
    adds += n
  }
  return Object.keys(base.properties).every((k) => Object.hasOwn(head.properties, k)) ? adds : -1
}

const isMachineValue = (v) => typeof v === 'string' || (isObj(v) && Object.keys(v).length > 0 && Object.values(v).every((x) => typeof x === 'string'))
const isMachineFile = (f) => isObj(f) && isObj(f.strings) && isObj(f.sources) && Object.keys(f).length === 2

/**
 * How many keys `head` translates afresh against the machine file `base`, or
 * -1 when it drops one, or rewords one whose English did not move. A value
 * may change only beside its `sources` hash, the English it was translated
 * from: that the hash is today's English is SahajCloud's CI to prove.
 */
export function machineChanges(base, head) {
  if (!isMachineFile(base) || !isMachineFile(head)) return -1
  const strings = Object.keys(head.strings)
  if (Object.keys(head.sources).length !== strings.length) return -1
  if (![...Object.keys(base.strings), ...Object.keys(base.sources)].every((k) => Object.hasOwn(head.strings, k))) return -1
  let changes = 0
  for (const k of strings) {
    const source = head.sources[k]
    if (!isMachineValue(head.strings[k]) || typeof source !== 'string' || !source) return -1
    if (!Object.hasOwn(base.strings, k) || base.sources[k] !== source) { changes++; continue }
    if (!same(base.strings[k], head.strings[k])) return -1
  }
  return changes
}

/** The only lines a key addition writes into generated types: doc comments, optional fields, interfaces. */
const GENERATED_LINE = [
  /^\s*$/,
  /^\s*\/\*\*$/,
  /^\s*\*( .*)?$/,
  /^\s*\*\/$/,
  /^\s*[A-Za-z_$][\w$]*\?: [A-Za-z_$][\w$]*( \| null)?;$/,
  /^export interface [A-Za-z_$][\w$]* \{$/,
  /^\s*\}$/,
]

/**
 * A comment delimiter anywhere but alone on its own line. The patterns above
 * carry no lexer state, so a body line that closes the doc comment, calls a
 * function and reopens it still reads as a doc-comment body: all three lines
 * match, and a statement lands at module scope. The generated file is
 * the one translation file that is code, and this check is all that stands
 * between it and an unattended merge, so the guard is separate from the
 * patterns — a pattern added later cannot reopen the hole.
 * (why: docs/why.md#a-translation-key-is-approved-by-actions)
 */
function escapesComment(line) {
  const t = line.trim()
  return t !== '/**' && t !== '*/' && /\/\*|\*\//.test(t)
}

/** Whether a unified diff only adds lines a key addition would generate. A missing patch proves nothing. */
export function generatedAddsOnly(patch) {
  if (typeof patch !== 'string' || !patch) return false
  return patch.split('\n').every((l) => {
    if (l.startsWith('-')) return false
    if (!l.startsWith('+')) return true
    const body = l.slice(1)
    return !escapesComment(body) && GENERATED_LINE.some((re) => re.test(body))
  })
}

/**
 * The verdict for one PR, as `{ ok, reason }`. Pure. `files` is the compare's
 * file list (`filename`, `status`, `patch`); `contents` maps each JSON file's
 * path to `{ base, head }` text.
 */
export function translationVerdict(config, repoName, files, contents, { sync = false } = {}) {
  const no = (reason) => ({ ok: false, reason })
  const rules = translationRules(config, repoName, { sync })
  if (!rules) return no('this repo declares no translation files')
  if (!Array.isArray(files) || !files.length) return no('no file list')
  const max = config.translationOnly?.maxFiles ?? 40
  if (files.length > max) return no(`more than ${max} files`)
  let adds = 0
  for (const f of files) {
    const kind = kindOf(rules, f.filename)
    if (!kind) return no(`${f.filename} is not a translation file`)
    if (f.status !== 'modified') return no(`${f.filename} is ${f.status}, not modified`)
    if (kind === 'generated') {
      if (!generatedAddsOnly(f.patch)) return no(`${f.filename} changes more than added fields`)
      continue
    }
    if (kind === 'copies') continue
    const c = contents?.[f.filename]
    let base, head
    try { base = JSON.parse(c?.base); head = JSON.parse(c?.head) } catch { return no(`${f.filename} could not be read as JSON`) }
    const n = kind === 'schemas' ? schemaAdds(base, head) : machineChanges(base, head)
    if (n < 0) return no(`${f.filename} changes or removes an existing key`)
    adds += n
  }
  return adds ? { ok: true, reason: `adds or translates ${adds} translation key(s) and nothing else` } : no('adds no key')
}

const readRaw = async (gh, { owner, repo }, path, ref) => {
  const { data } = await gh.rest.repos.getContent({ owner, repo, path, ref, mediaType: { format: 'raw' } })
  return typeof data === 'string' ? data : null
}

/** What a translation reads of a schema: everything but its descriptions. */
function translated(node) {
  if (Array.isArray(node)) return node.map(translated)
  if (!isObj(node)) return node
  return Object.fromEntries(Object.entries(node).filter(([k]) => k !== 'description').map(([k, v]) => [k, translated(v)]))
}

/**
 * Whether a sync PR's copies move anything machine text reads: a key, an
 * English, a limit. A description alone moves none. Unread is yes: a failed
 * read costs a session that finds nothing owed, never a missed translation.
 * (why: docs/why.md#a-schema-sync-is-translated-as-it-opens)
 */
export async function syncOwesTranslation(gh, { owner, repo }, pr, paths, config) {
  const copies = (translationRules(config, repo)?.copies || []).filter((p) => paths.includes(p))
  try {
    for (const path of copies) {
      const [base, head] = await Promise.all([pr.base.sha, pr.head.sha].map((ref) => readRaw(gh, { owner, repo }, path, ref)))
      if (!same(translated(JSON.parse(base)), translated(JSON.parse(head)))) return true
    }
    return false
  } catch {
    return true
  }
}

/**
 * Fetch what `translationVerdict` reads, for one open PR, and return its
 * verdict. The file list is the merge base's, so a base that moved on adds
 * nothing. Paths are checked before any content is fetched. Any read that
 * fails is a refusal, never a throw: the PR just gets the full treatment.
 */
export async function translationFacts(gh, { owner, repo }, pr, config, { sync = false } = {}) {
  const rules = translationRules(config, repo, { sync })
  if (!rules) return { ok: false, reason: 'this repo declares no translation files' }
  if ((pr.changed_files ?? Infinity) > (config.translationOnly?.maxFiles ?? 40)) return { ok: false, reason: 'too many files' }
  try {
    const { data: cmp } = await gh.rest.repos.compareCommitsWithBasehead({ owner, repo, basehead: `${pr.base.sha}...${pr.head.sha}` })
    const files = cmp.files || []
    const early = files.find((f) => !kindOf(rules, f.filename))
    if (early) return { ok: false, reason: `${early.filename} is not a translation file` }
    const contents = {}
    for (const f of files) {
      if (['generated', 'copies'].includes(kindOf(rules, f.filename)) || f.status !== 'modified') continue
      const [base, head] = await Promise.all([cmp.merge_base_commit.sha, pr.head.sha].map((ref) => readRaw(gh, { owner, repo }, f.filename, ref)))
      contents[f.filename] = { base, head }
    }
    return translationVerdict(config, repo, files, contents, { sync })
  } catch (e) {
    return { ok: false, reason: `unread: ${e?.status || ''} ${String(e?.message || '').slice(0, 80)}`.trim() }
  }
}
