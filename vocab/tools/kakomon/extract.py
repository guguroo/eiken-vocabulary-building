# OCR 結果から英文の行だけを抜き出す（問題編: 英語の行すべて／別冊: リスニングの放送文と第1部の選択肢）。
# 使い方: python extract.py <OCRフォルダ> <ページ表.json> <出力.json>
# 出力 JSON は問題文を含むので books/ の下に置き、コミットしない。
import re, json, sys
OCR, PAGES, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
JP=re.compile(r'[぀-ヿ㐀-鿿＀-￯「」『』、。]')
def page(k,p):
    return open(f'{OCR}/{k}_{p:03d}.txt',encoding='utf-8').read().splitlines()
CONF=json.load(open(PAGES,encoding='utf-8'))
EXAMS=[(e['exam'],e['q_from'],e['q_to'],e['a_from'],e['a_to']) for e in CONF['exams']]
PART1={e['exam']:e.get('part1_items',15) for e in CONF['exams']}
WORD=re.compile(r"[A-Za-z]+(?:['’][A-Za-z]+)?")
def eng_part(line):
    jp=len(JP.findall(line)); 
    s=re.sub(r'\s','',line)
    return jp, s
out={}
for ex,q0,q1,a0,a1 in EXAMS:
    # question book: section by heading
    qlines=[]
    for p in range(q0,q1+1):
        for l in page('q',p):
            jp,s=eng_part(l)
            if not s: continue
            if jp/len(s)>0.2: continue
            l=JP.sub(' ',l)
            if len(WORD.findall(l))>=2: qlines.append(l)
    # answer book listening scripts: 英語だけの行が続くかたまり（ブロック）を拾う。
    # 1行だけのブロックは解説の引用とみなして捨てる（Question: を含むもの、話者記号つきの行は残す）。
    alines=[]; blocks=[]; cur=[]; ex_block=False
    def flush():
        global cur
        if cur: blocks.append(cur)
        cur=[]
    for p in range(a0,a1+1):
        for l in page('a',p):
            ns=re.sub(r'\s','',l)
            if re.search(r'(二次試験|次試験・面|面接)',ns) and p>=a1-1: break
            if '例題' in ns: ex_block=True; flush(); continue
            if ex_block:
                if re.search(r'No\.?\s*\d+',l): ex_block=False
                continue
            mm=re.search(r'放\s*送\s*(英\s*)?文\s*\)?',l)
            if mm and not re.search(r'放送(英)?文の(訳|記)',ns): l=l[mm.end():]
            if re.match(r'\s*No\.?\s*\d+',l) and len(JP.findall(l))<=6 and len(WORD.findall(re.sub(r'No\.?\s*\d+','',l)))<3:
                flush(); continue
            jp=len(JP.findall(l))
            words=WORD.findall(JP.sub(' ',l))
            if jp<=2 and len(words)>=2 and sum(len(w) for w in words)>=6:
                cur.append(JP.sub(' ',l))
            elif ns: flush()
        flush()
    for bl in blocks:
        txt=' '.join(bl)
        if len(bl)>=2 or 'Question' in txt or re.match(r'\W*[A-Za-z%&*]{0,4}\s*:',bl[0]):
            alines.extend(bl)
    out[ex]={'written_etc':qlines,'listening_script':alines,'part1_items':PART1[ex]}
json.dump(out,open(OUT,'w',encoding='utf-8'),ensure_ascii=False,indent=0)
for ex in out: print(ex,len(out[ex]['written_etc']),len(out[ex]['listening_script']))
