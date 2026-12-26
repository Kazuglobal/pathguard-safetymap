import { mkdir, readdir } from "node:fs/promises"
import { join } from "node:path"
import sharp from "sharp"
import { coverOutputDir, coverSections, editorialCoverVariants } from "../lib/editorial-covers"

// Worker から画像変換を呼ばず、通常の静的ファイルとして配信する。
async function prepareCovers() {
  let total = 0
  for (const section of coverSections) {
    const folder = `/images/${section}/thumbnails`
    const entries = await readdir(join("public", folder), { withFileTypes: true })
    await mkdir(join("public", coverOutputDir, section), { recursive: true })
    for (const entry of entries) {
      if (!entry.isFile()) continue
      const src = `${folder}/${entry.name}`
      const variants = editorialCoverVariants(src)
      if (!variants.length) continue
      // 元画像 1 枚の分だけ並列に扱い、ビルドのメモリー使用量を抑える。
      const original = sharp(join("public", src)).autoOrient()
      await Promise.all(variants.map(({ width, src: target }) =>
        original.clone().resize({ width }).webp({ quality: 82, effort: 3 }).toFile(join("public", target)),
      ))
      total += variants.length
    }
  }
  console.log(`Prepared ${total} editorial WebP covers`)
}

prepareCovers().catch(error => {
  console.error(error)
  process.exitCode = 1
})
