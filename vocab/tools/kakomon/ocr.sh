#!/bin/bash
# 過去問PDFを1ページずつ 300dpi で画像にして tesseract (eng+jpn) で OCR する。
# 使い方: ocr.sh <PDF> <接頭辞 q|a> <出力フォルダ>
# 出力: <出力フォルダ>/<接頭辞>_001.txt ... （著作物の本文を含むので books/ の下に置き、コミットしない）
# 必要: poppler-utils (pdftoppm, pdfinfo), tesseract-ocr, tesseract-ocr-jpn
set -e
pdf=$1; k=$2; out=$3; mkdir -p "$out"
n=$(pdfinfo "$pdf" | awk '/^Pages:/{print $2}')
for p in $(seq 1 $n); do
  f=$out/${k}_$(printf %03d $p)
  [ -s $f.txt ] && continue
  pdftoppm -f $p -l $p -r 300 -gray -png "$pdf" $f.img
  img=$(ls $f.img*.png | head -1)
  tesseract "$img" $f -l eng+jpn --psm 4 >/dev/null 2>&1
  rm -f "$img"
done
