/**
 * What the status row says: the one query that reads its pull requests, the
 * line each branch gets, and the buttons. No I/O, and no `node:` import: the
 * row's module runs outside Node.
 */

const FIELDS = `number url body headRefName headRefOid state isDraft reviewDecision mergeable isInMergeQueue
  autoMergeRequest { enabledAt }
  labels(first: 20) { nodes { name } }
  reviewThreads(last: 50) { nodes { isResolved comments(last: 1) { nodes { author { login } } } } }
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }`

// The loop works in the repos that carry this file, and in no other.
const REPO = 'nameWithOwner loop: object(expression: "HEAD:.claude/workflow.json") { id }'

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
        `b${i}: ${repo(b.repository)} { ${REPO} pullRequests(headRefName: ${JSON.stringify(b.branch)}, first: 1, orderBy: { field: CREATED_AT, direction: DESC }) { nodes { ${FIELDS} } } }`,
    ),
    ...known.map((p, i) => `k${i}: ${repo(p.repository)} { ${REPO} pullRequest(number: ${Number(p.number)}) { ${FIELDS} } }`),
  ]
  return parts.length ? `{ ${parts.join('\n')} }` : null
}

/**
 * What a PR waits on, and whose turn that is: `you` (a person), `wait` (the
 * loop, or GitHub) or `over`. First match wins. Without the loop, what it
 * would have mended is a person's.
 */
export function prState(pr, { hasLoop = true, bot = 'sydevs-bot', lock = 'bot:working', paused = 'paused' } = {}) {
  const you = (says) => ({ says, turn: 'you' })
  const wait = (says) => ({ says, turn: 'wait' })
  const loop = (says, without) => (hasLoop ? wait(says) : you(without))
  const labelled = (name) => pr.labels?.nodes?.some((l) => l.name === name)
  if (pr.state !== 'OPEN') return { says: pr.state.toLowerCase(), turn: 'over' }
  if (pr.isInMergeQueue) return wait('merging')
  if (labelled(lock)) return wait('loop is working')
  if (labelled(paused)) return you('paused')
  if (pr.mergeable === 'CONFLICTING') return loop('loop to fix conflicts', 'has conflicts')
  const checks = pr.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state
  if (checks === 'FAILURE' || checks === 'ERROR') return loop('loop to fix checks', 'checks failed')
  if (checks === 'PENDING' || checks === 'EXPECTED') return wait('checks running')
  if (pr.isDraft) return loop('loop to review', 'draft')
  const open = pr.reviewThreads?.nodes?.filter((t) => !t.isResolved) ?? []
  const answered = open.filter((t) => t.comments.nodes[0]?.author?.login === bot).length
  if (open.length > answered) return loop('loop to answer', 'has open comments')
  if (answered) return you(answered === 1 ? '1 reply to read' : `${answered} replies to read`)
  if (pr.reviewDecision === 'CHANGES_REQUESTED') return loop('loop to make changes', 'changes requested')
  if (pr.reviewDecision === 'APPROVED') return pr.autoMergeRequest ? wait('merging') : you('ready to merge')
  return you('needs review')
}

/** The first preview link in a PR body, or ''. `finalize-pr` writes the section. */
const previewIn = (body) =>
  (body?.split(/^## Preview[ \t]*$/m)[1]?.split(/^## /m)[0].match(/https:\/\/[^\s)>\]]+/g) ?? []).find((u) => !u.startsWith('https://github.com/')) ?? ''

const TURNS = ['you', 'wait', 'over']

/** The answer as rows, each PR once: a person's turn first, so it is never the part cut off. */
export function readPulls(data) {
  const byUrl = new Map()
  for (const repo of Object.values(data ?? {})) {
    for (const pr of repo?.pullRequest ? [repo.pullRequest] : (repo?.pullRequests?.nodes ?? [])) {
      const { number, url, body, headRefName: branch, headRefOid: head } = pr
      byUrl.set(url, { repository: repo.nameWithOwner, number, url, branch, head, preview: previewIn(body), ...prState(pr, { hasLoop: Boolean(repo.loop) }) })
    }
  }
  return byTurn([...byUrl.values()])
}

export const byTurn = (pulls) =>
  [...pulls].sort((a, b) => TURNS.indexOf(a.turn) - TURNS.indexOf(b.turn) || a.repository.localeCompare(b.repository) || a.number - b.number)

export const isOver = (pr) => pr.turn === 'over'

/**
 * A branch whose commits a PR holds is pushed, though its remote branch is
 * gone: GitHub deletes that after a squash merge, and keeps the PR's head.
 */
export const settle = (places, pulls) =>
  places.map((b) => (b.isUnpushed && !b.isDirty && pulls.some((p) => p.repository === b.repository && p.head === b.head) ? { ...b, isUnpushed: false } : b))

const repoName = (slug) => slug.split('/').at(-1)
export const nameOf = (pr) => `${repoName(pr.repository)}#${pr.number}`

/**
 * One line per open PR, then one per branch that has none but holds work or
 * runs a server. A person's turn comes first in each.
 */
export function linesOf({ pulls, places }) {
  const going = pulls.filter((p) => !isOver(p))
  const isFor = (b) => (p) => p.repository === b.repository && p.branch === b.branch
  const alone = places
    .filter((b) => (b.isUnpushed || b.local || b.storybook) && !going.some(isFor(b)))
    .sort((a, b) => Number(b.isUnpushed) - Number(a.isUnpushed))
  return [
    ...going.map((p) => {
      const { local = 0, storybook = 0, isUnpushed = false } = places.find((b) => isFor(b)(p)) ?? {}
      return { name: nameOf(p), url: p.url, says: p.says, turn: p.turn, isAhead: isUnpushed, preview: p.preview, local, storybook }
    }),
    ...alone.map((b) => ({
      name: `${repoName(b.repository)} ${b.branch.replace(/^claude\//, '')}`,
      url: '',
      says: b.isUnpushed ? 'not pushed' : 'running',
      turn: b.isUnpushed ? 'you' : 'wait',
      isAhead: false,
      preview: '',
      local: b.local,
      storybook: b.storybook,
    })),
  ]
}

/** How many things Clean up would take now: servers, and the worktrees and branches whose work is pushed. */
export const leftovers = ({ places, servers }) => servers + places.filter((b) => b.isOurs && !b.isHeld && !b.isUnpushed).length

export const isEmpty = (row) => !linesOf(row).length && !leftovers(row)

/**
 * The commands worth a button now, the next step first. `isNext` marks it.
 * Clean up is the next step only once the session's work is finished.
 */
export function actions({ pulls, places, servers }) {
  const ready = pulls.filter((p) => p.says === 'ready to merge').length
  const isUnpushed = places.some((b) => b.isUnpushed)
  const left = leftovers({ places, servers })
  const isDone = pulls.length > 0 && pulls.every(isOver) && !isUnpushed
  const list = [
    ready && { skill: 'land-prs', label: ready === 1 ? 'Merge' : `Merge (${ready})`, isNext: true },
    isUnpushed && { skill: 'finalize-pr', label: 'Push for review', isNext: !ready },
    left && { skill: 'cleanup', label: `Clean up (${left})`, isNext: isDone },
  ]
  return list.filter(Boolean)
}
