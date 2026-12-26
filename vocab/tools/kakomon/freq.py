# 抜き出した英文を spaCy で見出し語にして数え、candidates.csv / words.csv と突き合わせる。
# 使い方: python freq.py <extract.jsonの出力> <vocabフォルダ> <出力.csv>
# 必要: pip install spacy lemminflect wordfreq と en_core_web_sm
# 固有名詞（大文字始まりで PROPN）、1〜2文字の未知語、CEFR-J にも無く wordfreq の Zipf<3 の語（OCRのゴミ）は除く。
import re, json, csv, collections, spacy, sys, io
from wordfreq import zipf_frequency
nlp=spacy.load('en_core_web_sm')
d=json.load(open(sys.argv[1],encoding='utf-8'))
V=sys.argv[2].rstrip('/\\')+'/'
cand=collections.defaultdict(list)
for r in csv.DictReader(open(V+'candidates.csv',encoding='utf-8')): cand[r['headword'].lower()].append(r)
words={}
for r in csv.DictReader(open(V+'words.csv',encoding='utf-8')): words.setdefault(r['headword'].lower(),[]).append(r)
FIX=[(r'\bTm\b',"I'm"),(r'\bTve\b',"I've"),(r'\b(TI|Tl|T1l|Til|Ill|IIl|I1l)\b',"I'll"),(r'\bTd\b',"I'd"),(r'\bz00\b','zoo'),(r'’',"'"),(r'\bL\b','I')]
def clean(l):
    l=re.sub(r'^[^A-Za-z(]*?[A-Za-z]{0,4}\)?\s*:\s*','',l) if re.match(r'^\W*[A-Za-z%&*()]{0,8}\s*:',l) else l
    l=re.sub(r'^\s*Questions?\s*:?',' ',l); l=re.sub(r'\(\s*\d+\s*\)',' ',l); l=re.sub(r'\bNo\.\s*\d*',' ',l)
    for a,b in FIX: l=re.sub(a,b,l)
    return l
from lemminflect import getAllLemmas
MAP={'clothe':'clothes','pant':'pants'}
def norm(lem,lw):
    lem=MAP.get(lem,lem)
    if lem in cand: return lem
    if lw in cand: return lw
    for v in getAllLemmas(lw).values():
        for x in v:
            if x in cand: return x
    return lem
choice_n=collections.Counter(); choice_items=collections.Counter()
cnt=collections.Counter(); src=collections.defaultdict(collections.Counter); exams=collections.defaultdict(set)
choice=collections.Counter(); surface_lower=set(); caps=collections.Counter()
for ex,v in d.items():
    # 大問1 choices: (n) の後の「1 .. 2 .. 3 .. 4 ..」を最大2行つなげて拾う
    item=0; buf=''
    for l in v['written_etc']:
        P=v.get('part1_items',15); m=re.search(r'\((\d+)\)',l)
        if m and int(m.group(1))>P: item=99
        if item==99 or choice_items[ex]>=P: continue
        if re.match(r'\s*1\s+\S',l): buf=l
        elif buf: buf+=' '+l
        else: continue
        if re.search(r'\s4\s+\S',buf):
            for w in re.split(r'(?:^|\s)[1-4]\s+',' '+buf.strip())[1:]:
                for t in nlp(clean(w.strip())):
                    if t.is_alpha: choice[t.lemma_.lower()]+=1; choice_n[ex]+=0
            choice_items[ex]+=1; buf=''
    for kind in ('written_etc','listening_script'):
        text='\n'.join(clean(l) for l in v[kind])
        text=re.sub(r'-\n(\w)',r'\1',text)
        for t in nlp(text):
            if not re.fullmatch(r"[A-Za-z]+",t.text): continue
            if t.text[0].isupper() and t.pos_=='PROPN' and t.text!='I': continue
            lw=t.text.lower(); lem=t.lemma_.lower()
            lem=norm(lem,lw)
            if t.text[0].islower(): surface_lower.add(lem)
            else: caps[lem]+=1
            cnt[lem]+=1; src[lem][kind]+=1; exams[lem].add(ex)
rows=[]; junk=[]
for lem,c in cnt.items():
    inc = lem in cand
    if not inc and lem not in surface_lower: junk.append((lem,c,'proper_or_caps')); continue   # 固有名詞など
    if len(lem)<=2 and not inc: junk.append((lem,c,'1char')); continue
    if not inc and zipf_frequency(lem,'en')<3.0: junk.append((lem,c,'rare_or_ocr')); continue
    cj=sorted({r['cefr_j'] for r in cand.get(lem,[])}); band=sorted({r['band'] for r in cand.get(lem,[])})
    w=words.get(lem,[])
    rows.append(dict(lemma=lem,count=c,count_written=src[lem]['written_etc'],count_listening=src[lem]['listening_script'],
        exams=len(exams[lem]),choice_part1=choice.get(lem,0),cefr_j='/'.join(cj),band='/'.join(band),
        in_mvp500=';'.join(x['id'] for x in w), mvp_band=';'.join(x['band'] for x in w)))
rows.sort(key=lambda r:(-r['count'],r['lemma']))
cols=['lemma','count','count_written','count_listening','exams','choice_part1','cefr_j','band','in_mvp500','mvp_band']
with open(sys.argv[3],'w',encoding='utf-8',newline='') as fo:
    w=csv.DictWriter(fo,fieldnames=cols,lineterminator='\r\n'); w.writeheader()
    for r in rows: w.writerow({k:r[k] for k in cols})
print(dict(choice_items), len(rows),'lemmas', sum(r['count'] for r in rows),'tokens kept', sum(cnt.values()),'all')
