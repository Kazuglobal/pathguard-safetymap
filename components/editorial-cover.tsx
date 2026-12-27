import { editorialCoverVariants } from "@/lib/editorial-covers"

type Props = {
  src: string
  alt: string
  hero?: boolean
  priority?: boolean
  sizes?: string
}

export function EditorialCover({ src, alt, hero = false, priority = false, sizes }: Props) {
  const eager = hero || priority
  // 生成工程を通したビルドだけで WebP を案内し、開発時も元画像で表示できるようにする。
  const variants = process.env.NEXT_PUBLIC_EDITORIAL_WEBP === "1" ? editorialCoverVariants(src) : []
  const generatedNews = src.startsWith("/images/school-route-news/")
  return (
    <>
    <picture className="absolute inset-0">
      {variants.length > 0 && (
        <source
          type="image/webp"
          sizes={sizes ?? (hero ? "100vw" : "(min-width: 768px) 192px, calc(100vw - 32px)")}
          srcSet={variants.map(v => `${v.src} ${v.width}w`).join(", ")}
        />
      )}
      <img
        src={src}
        alt={alt}
        decoding="async"
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : undefined}
        className={hero ? "size-full object-contain" : "size-full object-cover"}
      />
    </picture>
    {generatedNews && (
      <span className="absolute bottom-1 right-1 max-w-[calc(100%-0.5rem)] rounded bg-black/70 px-1 py-0.5 text-center text-xs font-medium leading-tight text-white text-balance">
        AI生成イメージ
      </span>
    )}
    </>
  )
}
