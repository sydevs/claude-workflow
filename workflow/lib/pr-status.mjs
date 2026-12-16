/**
 * The status row's pull requests: the one query that reads them, and the few
 * words each is shown as. No I/O, and no `node:` import: the row's module runs
 * outside Node.
 */

const FIELDS = `number title url state isDraft reviewDecision mergeable isInMergeQueue
  autoMergeRequest { enabledAt }
  labels(first: 20) { nodes { name } }
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }`

/**
 * One GraphQL query for the newest PR of each branch, and for each PR already
 * known: a PR outlives its local branch, so the row keeps it after a cleanup.
 */
export function pullsQuery(branches, known) {
  const repo = (slug) => {
    const [owner, name] = slug.split('/')
    return `repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)})`
  }
  const parts = [
    ...branches.map(
      (b, i) =>
        `b${i}: ${repo(b.repository)} { nameWithOwner pullRequests(headRefName: ${JSON.stringify(b.branch)}, first: 1, orderBy: { field: CREATED_AT, direction: DESC }) { nodes { ${FIELDS} } } }`,
    ),
    ...known.map((p, i) => `k${i}: ${repo(p.repository)} { nameWithOwner pullRequest(number: ${Number(p.number)}) { ${FIELDS} } }`),
  ]
  return parts.length ? `{ ${parts.join('\n')} }` : null
}

/** What a PR waits on, in the words a person acts on. First match wins. */
export function prState(pr, { lock = 'bot:working', paused = 'paused' } = {}) {
  const labelled = (name) => pr.labels?.nodes?.some((l) => l.name === name)
  if (pr.state === 'MERGED') return 'merged'
  if (pr.state === 'CLOSED') return 'closed'
  if (pr.isInMergeQueue) return 'merging'
  if (labelled(lock)) return 'loop is working'
  if (labelled(paused)) return 'paused'
  if (pr.mergeable === 'CONFLICTING') return 'conflicts'
  const checks = pr.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state
  if (checks === 'FAILURE' || checks === 'ERROR') return 'checks failed'
  if (checks === 'PENDING' || checks === 'EXPECTED') return 'checks running'
  if (pr.isDraft) return 'draft'
  if (pr.reviewDecision === 'CHANGES_REQUESTED') return 'changes requested'
  if (pr.reviewDecision === 'APPROVED') return pr.autoMergeRequest ? 'merging' : 'approved'
  return 'ready for review'
}

/** The answer as rows, each PR once, oldest number first within its repo. */
export function readPulls(data) {
  const byUrl = new Map()
  for (const repo of Object.values(data ?? {})) {
    for (const pr of repo?.pullRequest ? [repo.pullRequest] : (repo?.pullRequests?.nodes ?? [])) {
      byUrl.set(pr.url, { repository: repo.nameWithOwner, number: pr.number, title: pr.title, url: pr.url, state: prState(pr) })
    }
  }
  return [...byUrl.values()].sort((a, b) => a.repository.localeCompare(b.repository) || a.number - b.number)
}

export const isOver = (pr) => pr.state === 'merged' || pr.state === 'closed'

const count = (n, one, many = `${one}s`) => (n ? [`${n} ${n === 1 ? one : many}`] : [])

/** "1 server · 2 worktrees · 1 with unpushed work", or '' when nothing is left. */
export function leftovers({ servers, worktrees, unsaved }) {
  return [...count(servers, 'server'), ...count(worktrees, 'worktree'), ...count(unsaved, 'with unpushed work', 'with unpushed work')].join(' · ')
}
