import re,sys
data=open(sys.argv[1],'rb').read()
for m in re.finditer(rb'(?:[\x20-\x7e]\x00){6,}', data):
    sys.stdout.write(m.group().decode('utf-16le')+'\n')
