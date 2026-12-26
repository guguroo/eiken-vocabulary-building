# 過去問の語彙頻度（派生データ）

英検の過去問から数えた、見出し語ごとの出現回数です。問題文そのものはここにも、アプリにも入れません。

## ファイル

| ファイル | 内容 |
| --- | --- |
| g3_freq.csv | 3級 過去6回（2022年度第3回〜2024年度第2回）の見出し語ごとの出現回数。1,068 語 |
| pre2_freq.csv | 準2級 過去6回（同じ回）の見出し語ごとの出現回数。1,765 語 |
| report_g3.md | g3_freq.csv と MVP 500 語（words.csv）の突き合わせ結果 |
| report_pre2.md | pre2_freq.csv と MVP 500 語の突き合わせ結果 |
| g3_diagnostic_a1.csv | 初回診断の候補。MVP 500 語に無い A1 の内容語のうち、3級の大問1の選択肢に出たか2回以上の回に出た 506 語。priority 1＝大問1の選択肢に出た（127語）、2＝4回以上の回に出た（218語）、3＝2〜3回の回に出た（161語） |

## 列（*_freq.csv）

| 列 | 意味 |
| --- | --- |
| lemma | 見出し語（spaCy で原形にし、CEFR-J の見出し語に寄せた。clothes、pants などは複数形のまま） |
| count | 全体の出現回数 |
| count_written | 問題編から数えた回数（一次の筆記、リスニングの印刷された選択肢、二次の問題カードと質問） |
| count_listening | 別冊から数えた回数（リスニングの放送文と、第1部の選択肢） |
| exams | 6回のうち何回に出たか |
| choice_part1 | 大問1（語い・文法。2024年度から15問、それまでの準2級は20問）の選択肢に出た回数。正解かどうかは区別しない |
| cefr_j / band | candidates.csv の CEFR-J の級と帯（複数の品詞で級が違うときは / でつなぐ） |
| in_mvp500 / mvp_band | words.csv にある語ならその id と帯 |

## 数え方

1. books/ の PDF（スキャン 200dpi。コミットしない）を 300dpi で画像にし、tesseract 5（eng+jpn）で OCR した。3級の PDF に付いていた OCR の文字は同じ語が二重に入っているところが多く、使っていない
2. 問題編は日本語が2割をこえる行を捨て、英語の行だけを使った
3. 別冊は、リスニングのページから英語だけの行が続くかたまりを拾った。1行だけのかたまりは解説の中の引用とみなして捨てた（「Question:」を含む行と、話者記号の付いた行は残す）。第1部の例題（毎回同じ）は除いた。各回の「Question:」が20問分そろうことを確かめている（準2級の2回だけ19問）
4. 数えないもの: 人名・地名などの固有名詞、旺文社の予想問題と解説、二次試験の解答例、「Question:」「No.」などの見出し
5. CEFR-J にも無く、一般の頻度（wordfreq の Zipf）が 3 未満の語は OCR の読み違いとして捨てた

OCR の読み違いが少し残っているので、1〜2回の語は目安です。

## 作り直し方

```
# 1. OCR（Linux / WSL。poppler-utils、tesseract-ocr、tesseract-ocr-jpn が必要）
bash vocab/tools/kakomon/ocr.sh books/英検3級過去問.pdf   q books/ocr_g3
bash vocab/tools/kakomon/ocr.sh books/英検3級別冊解答.pdf a books/ocr_g3
# 2. 英文の抜き出し（ページ表は本ごとに作る）
python vocab/tools/kakomon/extract.py books/ocr_g3 vocab/tools/kakomon/g3_pages.json books/g3_extracted.json
# 3. 集計（pip install spacy lemminflect wordfreq と en_core_web_sm が必要）
python vocab/tools/kakomon/freq.py books/g3_extracted.json vocab vocab/kakomon/g3_freq.csv
```

準2級は g3 を pre2 に読みかえる。準2級の問題編はスキャンで34〜187ページが見開きの左右逆になっているので、並べ直した books/英検準2級過去問_ページ順修正_1.pdf（1〜115ページ）と _2.pdf（116〜194ページ）を使う。ファイルの受け渡しの上限（25MB）のため2つに分けている。pre2_pages.json のページ番号は2つを続けたときの通し番号（_2 の1ページ目が116）。

OCR の結果と抜き出した英文は問題文を含むので、books/ の下に置きます（.gitignore 済み）。
