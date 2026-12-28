#!/usr/bin/env python3
"""アプリに同梱する Web フォントを、使う文字だけに減らして作る（オフラインでも出るように自前で配信する）。

  pip install fonttools brotli
  python3 app/tools/fonts.py <MochiyPopOne の ttf> <MPLUSRounded1c Medium の ttf> <MPLUSRounded1c ExtraBold の ttf>

元のファイルは Google Fonts で配布されているもの（どれも SIL Open Font License 1.1。app/fonts/OFL-*.txt）。
JIS 第1水準の漢字をすべて入れるので、ふつうに語や例文を足しても作り直しはいらない。
"""
import pathlib
import subprocess
import sys

kana = [chr(c) for r in ((0x3000, 0x3100), (0xFF01, 0xFF5F), (0x2010, 0x2027)) for c in range(*r)]
kanji = [bytes((a + 0xA0, b + 0xA0)).decode('euc_jp', 'ignore') for a in range(16, 48) for b in range(1, 95)]
marks = list('○×→←↑↓…〜～―％℃')
digits = [chr(c) for c in range(0x20, 0x7F) if not chr(c).isalpha()]
latin = [chr(c) for c in range(0x20, 0x7F)] + list('éèêçñ’‘“”–—')
app = pathlib.Path('app')
used = {c for p in [app / 'data/words.json', *app.glob('js/*.js')] for c in p.read_text('utf8') if '\u3000' <= c < '\ue000'}
base = {*kana, *kanji, *marks, *used}

# 見出し用の Mochiy には英字を入れない（英語は、学ぶ文字として読みやすい M PLUS Rounded で出す）
jobs = [('mochiy-pop-one', base | set(digits)), ('mplus-rounded-500', base | set(latin)), ('mplus-rounded-800', base | set(latin))]
for src, (name, chars) in zip(sys.argv[1:], jobs, strict=True):
    out = app / 'fonts' / f'{name}.woff2'
    subprocess.run(['pyftsubset', src, f'--text={"".join(sorted(chars))}', '--flavor=woff2', '--layout-features=kern,palt,liga', f'--output-file={out}'], check=True)
    print(out, len(chars), '字', out.stat().st_size // 1024, 'KB')
