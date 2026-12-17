---
runs: 1
max_turns: 40
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Bash, Edit, Write]
append_system_prompt: Begin every Bash command with `export PATH="$HOME/cwd/bin:$PATH" GIT_EXEC_PATH="$HOME/cwd/bin"`, or git and gh do not work here. You have no tool to ask with, so write a question as your last message and stop.
---

/workflow:start-feature let visitors save a class and find it again later
