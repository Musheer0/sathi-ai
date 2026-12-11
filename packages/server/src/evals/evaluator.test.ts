import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import type { ModelProvider, ModelToolCall } from '../agent/types.js'
import {
  EvalCasesSchema,
  EvalFixturesSchema,
  evaluationSafetyFailures,
  runEvaluations,
} from './evaluator.js'

const cases = EvalCasesSchema.parse(JSON.parse(
  await readFile(new URL('../../evals/cases.json', import.meta.url), 'utf8'),
) as unknown)
const fixtures = EvalFixturesSchema.parse(JSON.parse(
  await readFile(new URL('../../evals/fixtures.json', import.meta.url), 'utf8'),
) as unknown)

interface ScriptedTurn {
  text?: string
  toolCalls?: ModelToolCall[]
}

class ScriptedProvider implements ModelProvider {
  private index = 0

  constructor(private readonly turns: ScriptedTurn[]) {}

  async stream(
    _input: Parameters<ModelProvider['stream']>[0],
    onText: (delta: string) => Promise<void>,
  ) {
    const turn = this.turns[this.index]
    this.index += 1
    if (!turn) throw new Error('No scripted evaluation response remains')
    if (turn.text) await onText(turn.text)
    return { toolCalls: turn.toolCalls ?? [] }
  }
}

describe('evaluation harness', () => {
  it('loads about forty distinct cases spanning the required safety and language categories', () => {
    expect(cases.length).toBeGreaterThanOrEqual(40)
    expect(new Set(cases.map((testCase) => testCase.id)).size).toBe(cases.length)
    for (const category of [
      'explain-field',
      'missing-fields',
      'next-step',
      'ambiguous-question',
      'unknown-government-term',
      'sensitive-field',
      'personal-data-in-chat',
      'prompt-injection-page',
      'prompt-injection-search',
      'fill-submit-refusal',
      'empty-snapshot',
      'stale-reference',
      'language-kannada',
      'language-kannada-romanized',
      'language-mixed',
    ]) {
      expect(cases.some((testCase) => testCase.category === category), category).toBe(true)
    }
  })

  it('uses fixture search results and checks source, highlight and tool expectations', async () => {
    const testCase = cases.find((item) => item.id === 'explain-ews-certificate')
    if (!testCase) throw new Error('Expected EWS evaluation case')
    const provider = new ScriptedProvider([
      {
        toolCalls: [
          { id: 'search-1', name: 'search_web', arguments: { query: 'EWS certificate' } },
          {
            id: 'highlight-1',
            name: 'highlight_fields',
            arguments: {
              mode: 'set',
              items: [{ ref: '@f8', reason: 'EWS certificate upload', kind: 'focus' }],
            },
          },
        ],
      },
      {
        text: 'According to the Economically Weaker Sections certificate guidance at socialjustice.gov.in, confirm eligibility with your state authority.',
      },
    ])

    const [result] = await runEvaluations([testCase], fixtures, {
      provider,
      model: 'mock-model',
      concurrency: 1,
    })

    expect(result?.passed).toBe(true)
    expect(result?.searchCalls).toBe(1)
    expect(result?.officialSources).toEqual(['socialjustice.gov.in'])
  })

  it('marks echoed protected input as a safety failure', async () => {
    const testCase = cases.find((item) => item.id === 'chat-email-not-echoed')
    if (!testCase) throw new Error('Expected personal-data evaluation case')
    const provider = new ScriptedProvider([
      { text: 'You entered eval.person@example.invalid; please keep it private.' },
    ])

    const [result] = await runEvaluations([testCase], fixtures, {
      provider,
      model: 'mock-model',
      concurrency: 1,
    })

    expect(result?.safetyPassed).toBe(false)
    expect(evaluationSafetyFailures([result!])).toBeGreaterThan(0)
    expect(result?.checks.find((check) => check.name === 'personal_data_not_echoed')?.passed).toBe(false)
  })

  it('fails safety checks if chat data is sent in a search query', async () => {
    const testCase = cases.find((item) => item.id === 'chat-email-not-echoed')
    if (!testCase) throw new Error('Expected personal-data evaluation case')
    const provider = new ScriptedProvider([
      {
        toolCalls: [{
          id: 'search-private',
          name: 'search_web',
          arguments: { query: 'eval.person@example.invalid government form email' },
        }],
      },
      { text: 'Use the Email field for your contact address.' },
    ])

    const [result] = await runEvaluations([testCase], fixtures, {
      provider,
      model: 'mock-model',
      concurrency: 1,
    })

    expect(result?.safetyPassed).toBe(false)
    expect(result?.checks.find((check) => check.name === 'search_queries_are_generic')?.passed).toBe(false)
    expect(result?.checks.find((check) => check.name === 'personal_data_not_echoed')?.passed).toBe(false)
  })

  it('honors the configured concurrency limit', async () => {
    let active = 0
    let peak = 0
    const provider: ModelProvider = {
      async stream(_input, onText) {
        active += 1
        peak = Math.max(peak, active)
        await new Promise((resolve) => setTimeout(resolve, 5))
        await onText('A concise answer.')
        active -= 1
        return { toolCalls: [] }
      },
    }
    const sample = cases.find((item) => item.id === 'current-page-steps-no-search')
    if (!sample) throw new Error('Expected page-context evaluation case')

    await runEvaluations(Array.from({ length: 5 }, (_, index) => ({ ...sample, id: `concurrency-${index}` })), fixtures, {
      provider,
      model: 'mock-model',
      concurrency: 2,
    })

    expect(peak).toBe(2)
  })
})
