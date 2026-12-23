import type { ComponentProps, Ref } from "react"

interface LayerPhotoProps extends Omit<ComponentProps<"img">, "src" | "srcSet" | "alt"> {
  name: "hedge" | "car"
  imgRef?: Ref<HTMLImageElement>
}

/** 道の写真に重ねる、背景の透けた写真。AVIF を読めるブラウザには、4割ほど軽い方を渡す(picture は display: contents にして使う) */
export function LayerPhoto({ name, imgRef, ...rest }: LayerPhotoProps) {
  return (
    <picture style={{ display: "contents" }}>
      <source srcSet={`/images/lp/six/${name}.avif`} type="image/avif" />
      {/* 最適化を通さない写真(next.config.mjs の images.unoptimized) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={imgRef} src={`/images/lp/six/${name}.webp`} alt="" draggable={false} {...rest} />
    </picture>
  )
}
