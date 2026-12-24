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

// `?? ''` so an unparseable payload stringifies to something no arm matches.
if (LINK.test(JSON.stringify(readInput()?.tool_input ?? ''))) {
  deny(
    'A URL in a question can be neither clicked nor copied. Put each one, in full, in your message ' +
      'text right before the question, then ask again without it.',
  )
}

process.exit(0)
