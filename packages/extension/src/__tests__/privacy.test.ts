import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const srcDir = resolve(process.cwd(), 'src')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      return name === '__tests__' ? [] : sourceFiles(full)
    }
    return /\.(?:ts|tsx|css)$/.test(name) ? [full] : []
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

// Built from parts so this test file does not itself contain the forbidden literals.
const FORBIDDEN = [
  ['fetch', '('],
  ['XMLHttpRequest'],
  ['WebSocket'],
  ['sendBeacon'],
  ['document', '.cookie'],
  ['localStorage'],
  ['sessionStorage'],
  ['indexedDB'],
  ['chrome', '.cookies'],
  ['eval', '('],
  ['new Function'],
  ['innerHTML'],
].map((parts) => parts.join(''))

describe('privacy static checks', () => {
  it('contains no network, storage, dynamic-code or HTML-injection APIs in src/', () => {
    const offenders: string[] = []
    for (const file of sourceFiles(srcDir)) {
      readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
        if (line.trimStart().startsWith('//')) return
        for (const pattern of FORBIDDEN) {
          if (pattern === 'fetch(' && relative(srcDir, file).replace(/\\/g, '/') === 'sidepanel/api/agentClient.ts') continue
          if (line.includes(pattern)) {
            offenders.push(`${file.replace(srcDir, '')}:${index + 1}: ${pattern}`)
          }
        }
      })
    }
    expect(offenders).toEqual([])
  })

  it('never reads a page control value outside select option metadata', () => {
    const offenders: string[] = []
    // The panel's own search input is UI state, not a page control; only the
    // content script and shared messaging code touch page-derived data.
    const boundaryDirs = [resolve(srcDir, 'content'), resolve(srcDir, 'shared')]
    for (const file of boundaryDirs.flatMap(sourceFiles)) {
      const allowedLines = relative(srcDir, file).replace(/\\/g, '/') === 'content/agentContext.ts'
        ? booleanValueReadLines(file)
        : new Set<number>()
      readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
        if (!/\.value\b/.test(line)) return
        if (/\b(?:option|optionEl|optionElement)\.value\b/.test(line)) return
        if (allowedLines.has(index)) return
        offenders.push(`${file.replace(srcDir, '')}:${index + 1}: ${line.trim()}`)
      })
    }
    expect(offenders).toEqual([])
  })
})
