import { editorialCoverVariants } from "@/lib/editorial-covers"

type Props = {
  src: string
  alt: string
  hero?: boolean
  priority?: boolean
  sizes?: string
  /** 80〜96px の小さな枠。生成画像の印を、折れずに1行で収まる短い言い方にする */
  small?: boolean
}

export function EditorialCover({ src, alt, hero = false, priority = false, sizes, small = false }: Props) {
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
      <span className={`absolute rounded bg-black/70 text-xs font-medium text-white ${small ? "bottom-1 right-1 px-1.5" : "bottom-2 right-2 px-2 py-0.5"}`}>
        {small ? "AI生成" : "AI生成イメージ"}
      </span>
    )}
    </>
  )
}
