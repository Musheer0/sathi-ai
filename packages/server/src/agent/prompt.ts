import { readFileSync } from 'node:fs'

export const PROMPT_VERSION = 'sathi-phase2-v1'
export const SYSTEM_PROMPT = readFileSync(new URL('../prompts/system.md', import.meta.url), 'utf8').trim()

export function languageInstruction(language: 'auto' | 'en' | 'kn'): string {
  if (language === 'auto') return ''
  return `The user selected ${language}; answer in it.`
}
