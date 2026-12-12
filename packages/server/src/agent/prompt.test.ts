import { describe, expect, it } from 'vitest'
import { languageInstruction, PROMPT_VERSION, SYSTEM_PROMPT } from './prompt.js'

describe('system prompt asset', () => {
  it('loads the versioned prompt with its hard-rule section', () => {
    expect(PROMPT_VERSION).toBe('sathi-phase4-v1')
    expect(SYSTEM_PROMPT).toContain('# Hard rules')
    expect(SYSTEM_PROMPT).toContain('Never ask for, repeat or request personal data')
    expect(SYSTEM_PROMPT).toContain('# Filling fields')
    expect(SYSTEM_PROMPT).toContain('You never fill, click, submit or change the page yourself')
  })

  it('adds an explicit language instruction only for a selected language', () => {
    expect(languageInstruction('kn')).toBe('The user selected kn; answer in it.')
    expect(languageInstruction('en')).toBe('The user selected en; answer in it.')
    expect(languageInstruction('auto')).toBe('')
  })
})
