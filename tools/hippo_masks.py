import numpy as np
f=open('hippo.bin','rb');n=int(np.fromfile(f,'I',1)[0]);p=np.fromfile(f,'f',n*7).reshape(-1,7);idx=np.fromfile(f,'I').reshape(-1,3)
from collections import defaultdict
# Select disconnected upper/lower lip surfaces up to the corners by vertex seed.
from PIL import Image,ImageDraw
# Hand painted side-view contours on the 1050 x 470 orthographic wireframe.
# Mirror the same strokes on both sides. Each row specifies the value at
# each painted control point. No distance-to-bone or proximity weighting.
def paint(strokes):
 im=Image.new('L',(4200,1880));brush=ImageDraw.Draw(im)
 for (wa,a),(wb,b) in zip(strokes,strokes[1:]):
  for t in np.linspace(0,1,140):
   coords=np.rint(4*((1-t)*np.array(a)+t*np.array(b))).astype(int)
   brush.polygon([tuple(v) for v in coords],fill=round(wa*(1-t)+wb*t))
 return im

def left(*rows):return paint([(w,[(0,0),*pts,(0,400)]) for w,pts in rows])
skull=left((0,[(370,40),(350,126),(333,199),(314,257),(294,305),(286,370)]),
 (65,[(317,40),(307,126),(293,199),(287,257),(272,305),(265,370)]),
 (150,[(270,40),(263,126),(253,199),(249,257),(239,305),(238,370)]),
 (255,[(214,40),(212,126),(202,199),(194,257),(190,305),(187,370)]))
# Restrict the opening motion to muzzle and jaw; cheek and nape stay with skull.
snout=left((0,[(106,30),(105,108),(108,159),(150,201),(202,270),(232,366)]),
 (82,[(92,30),(91,108),(94,159),(136,201),(178,270),(201,366)]),
 (211,[(78,30),(79,108),(82,159),(119,201),(149,270),(165,366)]),
 (255,[(69,30),(69,108),(71,159),(104,201),(126,270),(133,366)]))
jaw=paint([(w,[(92,370),(92,l),(113,m),(135,r),(166,h),(205,285),(205,370)]) for w,l,m,r,h in [(0,266,235,223,227),(65,277,249,241,248),(155,282,263,259,272),(255,291,277,283,306)]])
front=paint([(w,[(287,447),(301,l),(338,m),(385,r),(421,h),(430,447)]) for w,l,m,r,h in [(0,298,243,233,289),(77,320,282,262,295),(201,340,317,298,316),(255,357,340,332,347)]])
rear=paint([(w,[(750,450),(756,l),(803,m),(852,r),(894,h),(913,450)]) for w,l,m,r,h in [(0,307,211,199,255),(95,322,263,255,276),(205,342,300,291,308),(255,360,328,325,332)]])
tail=paint([(0,[(885,86),(1030,86),(1030,170),(892,170)]),(255,[(939,111),(1030,111),(1030,151),(939,151)])]);
corner=paint([(0,[(35,303),(86,205),(145,208),(210,260),(196,320),(88,339)]),(110,[(54,300),(90,237),(128,237),(164,266),(154,299),(91,320)]),(255,[(82,292),(96,261),(107,260),(115,272),(110,286),(93,295)])])
chin=paint([(0,[(45,356),(66,319),(128,288),(202,313),(246,360)]),(255,[(90,354),(107,333),(134,317),(166,325),(182,353)])])
# Toe shields stay rigid. Ankle and shin stripes are separate on each limb.
shin=paint([(0,[(280,412),(923,409),(923,192),(280,192)]),(255,[(280,346),(923,344),(923,192),(280,192)])])
foot=paint([(0,[(280,357),(927,353),(927,450),(280,450)]),(255,[(280,394),(927,385),(927,450),(280,450)])])
weights=np.zeros((n,10),dtype='B')
for i,(x,y,z,u,v,j,_) in enumerate(p):
 c=round(4*(510+15*x)),round(4*(435-15*y));
 if j==9 or j==42:
  weights[i,:6]=[a.getpixel(c) for a in (skull,snout,jaw,front,rear,tail)]
  if j==42:weights[i,3:]=0
  weights[i,6:]=[a.getpixel(c) for a in (corner,chin,shin,foot)]
  if c[0]<368:weights[i,2]=0
 else:
  weights[i,0]=255
  if j in [5,6,10,11,12,13,14,25,26,27,28,39,40]:weights[i,1]=255
  if 10<=j<=28:weights[i,2]=255
  if j==10:weights[i,1]=255
  if j in (7,8):weights[i,0]=skull.getpixel(c)
# Flood-fill only the two manually selected lip islands inside the painted border.
for j,seed in [(9,10449),(42,10425)]:
 adj=defaultdict(set)
 for face in idx[p[idx[:,0],5]==j]:
  group=[tuple(p[i,:3]) for i in face if p[i,0]<-27.66]
  for v in group:adj[v].update(group)
 q=[tuple(p[seed,:3])];seen=set(q)
 for u in q:
  for a in adj[u]-seen:seen.add(a);q.append(a)
 for i in np.where((p[:,5]==j)&(p[:,0]<-27.66))[0]:weights[i,2]=255 if tuple(p[i,:3]) in seen else 0
assert not np.any((weights[:,0]>0)&(weights[:,3]>0))
weights.tofile('hippo.weights')
