// ビルド時の出力と picture の URL をそろえる。公開記事の表紙 JPEG だけが対象。
export const coverSections = ["school-route-news", "safe-magazine"] as const
export const coverOutputDir = "/images/editorial-covers"

export function editorialCoverVariants(src: string) {
  const match = /^\/images\/([a-z-]+)\/thumbnails\/([a-z0-9-]+)\.jpg$/.exec(src)
  if (!match || !coverSections.some(section => section === match[1])) return []
  const [, section, slug] = match
  return [480, 800, 1280].map(width => ({
    width,
    src: `${coverOutputDir}/${section}/${slug}-${width}.webp`,
  }))
}
