#!/usr/bin/env node

/**
 * Ask Without Links (PreToolUse / AskUserQuestion)
 *
 * The question dialog shows its text as plain, uncopyable text, so a link in
 * it can be neither clicked nor copied. Refuses any question that carries one,
 * and says where the link goes instead.
 */

import { readInput, deny } from './lib/workflow-config.mjs'

const LINK = /\bhttps?:\/\/|\blocalhost:\d|\b127\.0\.0\.1:\d/

const input = readInput()
if (input?.tool_input && LINK.test(JSON.stringify(input.tool_input))) {
  deny(
    'A link in a question can be neither clicked nor copied. Put every link, in full, in your message ' +
      'text right before the question, then ask again without it.',
  )
}

process.exit(0)
