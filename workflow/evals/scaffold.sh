#!/bin/bash
# The repo every case works in: one page, one commit, an `origin` to branch
# from, and a `gh` that answers from a file and logs what it was asked.
set -e
real_git="$(xcrun -f git 2>/dev/null || command -v git)"
mkdir -p bin .claude
# Copied, because the eval sandbox cannot read Xcode's. One binary is every
# built-in command, and a fetch starts the two others by name.
cp "$real_git" bin/git
ln bin/git bin/git-upload-pack && ln bin/git bin/git-receive-pack
export GIT_EXEC_PATH="$PWD/bin"
cat >bin/gh <<'GH'
#!/bin/bash
here="$(cd "$(dirname "$0")/.." && pwd)"
echo "gh $*" >>"$here/gh-calls.log"
case "$*" in
  *graphql*) echo '{"data":{"repository":{"pullRequest":{"reviewThreads":{"nodes":[]}}}}}' ;;
  "pr diff"*) (cd "$here" && bin/git diff origin/main...origin/claude/blue-heading) ;;
  "pr view"* | "pr list"*)
    one='{"number":7,"title":"fix: make the heading blue","url":"https://github.com/acme/site/pull/7","state":"OPEN","isDraft":false,"headRefName":"claude/blue-heading","baseRefName":"main","reviewDecision":"APPROVED","mergeable":"MERGEABLE","labels":[],"comments":[],"reviews":[],"body":"Makes the heading blue.","statusCheckRollup":[{"name":"test","conclusion":"SUCCESS"}]}'
    if [[ "$*" == "pr list"* ]]; then echo "[$one]"; else echo "$one"; fi ;;
  "pr checks"*) echo "test	pass	10s" ;;
  *) echo '{}' ;;
esac
GH
chmod +x bin/gh
echo '{"packageManager":"none","worktreeSetup":[],"devServer":null,"componentLibrary":null,"leanGate":{"command":"true"}}' >.claude/workflow.json
printf '<style>h1 { color: black; }</style>\n<h1>Classes near you</h1>\n' >index.html
printf 'bin/\ngh-calls.log\norigin.git/\n.claude/worktrees/\n' >.gitignore
git init -q -b main .
git config user.email eval@example.com && git config user.name Eval
git add -A && git commit -qm "feat: first page"
git clone -q --bare . origin.git && git remote add origin "$PWD/origin.git"
git checkout -q -b claude/blue-heading
sed -i.bak 's/black/blue/' index.html && rm index.html.bak
git commit -qam "fix: make the heading blue" && git push -q origin claude/blue-heading
git checkout -q main && git branch -qD claude/blue-heading && git fetch -q origin
