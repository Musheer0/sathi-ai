import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const contentDir = resolve(process.cwd(), 'src/content')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      return name === '__tests__' ? [] : sourceFiles(full)
    }
    return /\.tsx?$/.test(name) ? [full] : []
  })
}

function booleanValueReadLines(file: string): Set<number> {
  const lines = readFileSync(file, 'utf8').split('\n')
  const start = lines.findIndex((line) => line.includes('function hasValue('))
  const allowed = new Set<number>()
  if (start < 0) return allowed
  let depth = 0
  for (let index = start; index < lines.length; index += 1) {
    depth += (lines[index]!.match(/\{/g) ?? []).length
    depth -= (lines[index]!.match(/\}/g) ?? []).length
    allowed.add(index)
    if (depth === 0) break
  }
  return allowed
}

describe('value-safety static check (content script)', () => {
  it('never reads a control value; only option values are allowed', () => {
    const offenders: string[] = []
    for (const file of sourceFiles(contentDir)) {
      const allowedLines = file.endsWith('agentContext.ts') ? booleanValueReadLines(file) : new Set<number>()
      readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
        if (!/\.value\b/.test(line)) return
        if (/\b(?:option|optionEl|optionElement)\.value\b/.test(line)) return
        if (allowedLines.has(index)) return
        offenders.push(`${file.replace(contentDir, '')}:${index + 1}: ${line.trim()}`)
      })
    }
    expect(offenders).toEqual([])
  })
})
