"""Builds ui/emoji.ttf: a font whose private-use characters U+E000..U+E3FF are blank
glyphs exactly one em wide. The editor writes one of these characters for each custom
emoji and paints the picture over it, so caret and selection stay aligned with the text."""
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

UPM = 1000
fb = FontBuilder(UPM, isTTF=True)
order = [".notdef", "blank"]
fb.setupGlyphOrder(order)
fb.setupCharacterMap({cp: "blank" for cp in range(0xE000, 0xE400)})
empty = TTGlyphPen(None).glyph()
fb.setupGlyf({".notdef": empty, "blank": empty})
fb.setupHorizontalMetrics({".notdef": (UPM, 0), "blank": (UPM, 0)})
fb.setupHorizontalHeader(ascent=800, descent=-200, lineGap=0)
fb.setupNameTable({"familyName": "YadEmoji", "styleName": "Regular"})
fb.setupOS2(sTypoAscender=800, sTypoDescender=-200, sTypoLineGap=0, usWinAscent=800, usWinDescent=200)
fb.setupPost()
fb.save("ui/emoji.ttf")
