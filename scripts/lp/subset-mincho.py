"""紹介HP(/lp)の見出しの書体(Shippori Mincho B1・SIL OFL)から、使う文字だけを抜き出す。

使い方:
  pip install fonttools brotli
  npx tsx scripts/lp/print-mincho-glyphs.ts > app/lp/fonts/glyphs.txt
  python scripts/lp/subset-mincho.py <ShipporiMinchoB1-Bold.ttf の場所>
元の書体: https://github.com/google/fonts/tree/main/ofl/shipporiminchob1
"""
import sys
from pathlib import Path

from fontTools import subset

here = Path(__file__).resolve().parents[2] / "app" / "lp" / "fonts"
text = (here / "glyphs.txt").read_text(encoding="utf-8").strip()
options = subset.Options()
options.flavor = "woff2"
options.layout_features = ["palt", "kern"]
options.hinting = False
options.desubroutinize = True
font = subset.load_font(sys.argv[1], options)
sub = subset.Subsetter(options)
sub.populate(text=text)
sub.subset(font)
out = here / "shippori-mincho-b1-lp.woff2"
subset.save_font(font, str(out), options)
missing = [c for c in text if ord(c) not in font.getBestCmap()]
print(out.name, out.stat().st_size, "文字数", len(text), "無い文字", missing)
