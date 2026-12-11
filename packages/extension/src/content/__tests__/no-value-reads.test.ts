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

describe('value-safety static check (content script)', () => {
  it('never reads a control value; only option values are allowed', () => {
    const offenders: string[] = []
    for (const file of sourceFiles(contentDir)) {
      readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
        if (!/\.value\b/.test(line)) return
        if (/\b(?:option|optionEl|optionElement)\.value\b/.test(line)) return
        offenders.push(`${file.replace(contentDir, '')}:${index + 1}: ${line.trim()}`)
      })
    }
    expect(offenders).toEqual([])
  })
})
