import json,re,sys,glob,os
for f in sorted(glob.glob(os.path.join(sys.argv[1],'*.hlsl'))):
    m=re.search(r'/\*\*\s*SHADERDATA\s*(\{.*?\})\s*\*/',open(f).read(),re.S)
    if not m: print(os.path.basename(f),'no data'); continue
    d=json.loads(m.group(1))
    print(d['uid'], '|', d['title'], '|', '; '.join(f"{i['fieldName']}:{i.get('type')}={i.get('defaultValue')}{' '+str(i['values']) if 'values' in i else ''}" for i in d.get('inputs',[])))
