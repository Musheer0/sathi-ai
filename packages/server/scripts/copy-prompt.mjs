import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const serverRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const outputDirectory = join(serverRoot, 'dist', 'prompts')
mkdirSync(outputDirectory, { recursive: true })
copyFileSync(
  join(serverRoot, 'src', 'prompts', 'system.md'),
  join(outputDirectory, 'system.md'),
)
