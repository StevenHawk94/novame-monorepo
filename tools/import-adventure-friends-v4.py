"""Import the reviewed V4 workbook locally. No database or bucket access."""
import hashlib, json, re, subprocess, sys
from pathlib import Path
from collections import Counter
from openpyxl import load_workbook
from PIL import Image

root = Path(__file__).resolve().parents[1]
base = Path('apps/api/src/data/adventure-friends')
assets = root / 'apps/mobile/assets/burrow-webp/Gift Collection Webp'
lib = root / 'apps/mobile/src/lib'
book = load_workbook(sys.argv[1], read_only=True)
def rows(sheet):
    return list(book[sheet].values)[5:]
def unique(items, key):
    result = {v[key]:v for v in items}
    assert len(result)==len(items)
    return result
def save(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2)+'\n')
dialogs = unique(rows('对话与选项'),2)
mapping = unique(rows('礼品映射'),2)
intro = unique(rows('初遇'),1)
headings = rows('重逢')
assert len(intro)==15 and len(headings)==120
assert len(dialogs)==480 and dialogs.keys()==mapping.keys()
assert len({v[7] for v in mapping.values()})==480
assert {str(p.relative_to(assets)) for p in assets.rglob('*.webp')}=={v[7].split('/',1)[1] for v in mapping.values()}
# Lock the pre-V4 identity map, independent of the current file order.
previous = [json.loads(subprocess.check_output(['git','show',f'2f40198c7283284ad782e6099869a041af7a2a6a:{base}/{code}.json'],cwd=root))
            for code in sorted({k[:2] for k in mapping})]
keys = {g['sha256']:g['key'] for f in previous for g in f['gifts']}
# File stems are asset identifiers, not necessarily readable gift names.
# Only carry editorial names forward for the exact same design and slot.
current = {p.stem:json.loads(p.read_text()) for p in (root/base).glob('*.json')}
published = [g for f in current.values() for g in f['gifts']]
# The original V4 workbook predates the approved two-pose copy review (391).
# Rebuilding its gifts must not put the original descriptions back. A new
# workbook still supplies its own story and needs a new review.
original_v4 = hashlib.sha256(Path(sys.argv[1]).read_bytes()).hexdigest() == 'dffa81e27dd011d53864d0ea10f5689cc37dae8e39a3c071acc68a15698679fb'
if original_v4:
    current_profiles = json.loads((lib/'adventure-friend-welcome.json').read_text())
published += json.loads((root/base.parent/'adventure-legacy-gifts.json').read_text())
titles = {(g['id'],g['sha256']):g['name'] for g in published}
profiles, legacy, identities, content = {}, [], [], []
for f in previous:
    code = f['code']
    first = mapping[code+'-01']
    name = first[1]
    _,_,species,heading,title,body,action = intro[name]
    assert species==f['species'] and action==('Talk to her' if f['gender']=='she' else 'Talk to him')
    returning = [v[2] for v in headings if v[1]==name]
    assert len(set(returning))==len(returning)==8
    profiles[name]=dict(artName=f['name'],introduction=body,returning=returning,heading=heading,title=title)
    identities.append(dict(id=f['id'],name=name,gender=f['gender']))
    f.update(name=name,role=first[4])
    old = f['gifts']
    if code=='AR':
        legacy=old[32:]
        assert [x['giftId'] for x in legacy]==['AR-G33','AR-G34','AR-G35']
        for g in legacy:
            g['name']=titles.get((g['id'],g['sha256']),g['name'])
    f['gifts'], f['dialogues'] = [], []
    for n,slot in enumerate(old[:32]):
        pool=n>=10
        seq=n-9 if pool else n+1
        key=code+'-'+('P' if pool else '')+f'{seq:02}'
        row=dialogs[key]
        _,person,_,animal,role,category,file,path=mapping[key]
        assert row[1]==name==person and (animal,role,category)==first[3:6]
        assert row[13]==('Pool' if pool else 'Intro') and row[3] and row[4]
        opts=[]
        for j,c in enumerate('abc'):
            label,answer=row[5+2*j:7+2*j]
            if pool and j==2:
                assert not label and not answer
                continue
            assert label and answer
            opts.append(dict(id=c,label=label,reaction=answer.splitlines()))
        assert len(set(c['label'] for c in opts))==len(opts)
        f['dialogues'].append(dict(id=key,friendId=f['id'],phase=row[13],seq=seq,familiarity=row[15],
            type=row[14],scene=row[12],lines=row[3].splitlines(),question=row[4],choices=opts,outro=row[11],giftId=slot['id']))
        rel=path.removeprefix('Gift Collection Webp/')
        assert Path(rel).name==file and (assets/rel).resolve().is_relative_to(assets.resolve())
        raw=(assets/rel).read_bytes()
        digest=hashlib.sha256(raw).hexdigest()
        with Image.open(assets/rel) as im:
            assert im.format=='WEBP' and im.mode=='RGBA'
            bounds=im.getchannel('A').getbbox()
            assert bounds
        title=re.sub(r'^(?:\d+|A|US|Candle|Mug)-\d+-','',Path(file).stem).replace('-',' ')
        if file.startswith(('Candle-','Mug-')): title+=' '+file.split('-')[0]
        title=titles.get((slot['id'],digest),title)
        obj=keys.get(digest,f"burrow/adventure-gifts/v1/{slot['sourceId']}-{digest[:16]}.webp")
        f['gifts'].append(dict(slot,dialogueId=key,name=title,category=category,file=rel,key=obj,
            sha256=digest,bytes=len(raw),width=im.width,height=im.height,bounds=bounds))
    if original_v4 and current[code]['name']==name and name in current_profiles:
        for field in ('introduction','returning'):
            profiles[name][field]=current_profiles[name][field]
        reviewed=unique(current[code]['dialogues'],'id')
        for dialogue in f['dialogues']:
            prior=reviewed[dialogue['id']]
            assert prior['friendId']==dialogue['friendId']
            assert [c['id'] for c in prior['choices']]==[c['id'] for c in dialogue['choices']]
            for field in ('scene','lines','choices'):
                dialogue[field]=prior[field]
    content.append(f)
assert len(profiles)==15 and len(legacy)==3
all_gifts=[g for f in content for g in f['gifts']]
for k in ('id','key','sha256','dialogueId'):
    assert len({g[k] for g in all_gifts})==480
assert set(Counter(g['category'] for g in all_gifts).values())=={32}
if '--apply' in sys.argv:
    for f in content: save(root/base/(f['code']+'.json'),f)
    save(root/base.parent/'adventure-legacy-gifts.json',legacy)
    save(lib/'adventure-friend-identities.json',identities)
    save(lib/'adventure-friend-welcome.json',profiles)
print('Verified',len(dialogs),'dialogues.',sum(len(d['choices']) for f in content for d in f['dialogues']),'choices.',sum(g['sha256'] in keys for g in all_gifts),'reusable keys.')
