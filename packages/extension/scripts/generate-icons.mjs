import { mkdir, readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const source = await readFile(new URL('../public/icons/icon.svg', import.meta.url))
const outDir = new URL('../public/icons/', import.meta.url)

await mkdir(outDir, { recursive: true })

for (const size of [16, 32, 48, 128]) {
  const png = await sharp(source).resize(size, size).png({ compressionLevel: 9 }).toBuffer()
  await writeFile(new URL(`icon${size}.png`, outDir), png)
  console.log(`wrote public/icons/icon${size}.png`)
}
