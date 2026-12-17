# Blender 4.3. Stations measured in the supplied 425 x 640 front photograph.
import bpy as b, bmesh, math as m, os
from mathutils import Vector,Matrix
b.ops.wm.read_factory_settings(use_empty=True)
def material(name,color,metal=0,rough=.52):
 a=b.data.materials.new(name);a.use_nodes=True;p=a.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*[(int(color[i:i+2],16)/255)**2.2 for i in (0,2,4)],1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough;return a
white=material('Ivory ceramic','e2dfd7');warm=material('Blanket','ccc6bd');seam=material('Joint','736e68');tile=material('Thermal edges','363437');glass=material('Glazing','131a22',.42,.15);steel=material('Alloy','68696a',.68);blue=material('Insignia','152456');red=material('Vector','b93230')
def P(x,y,d):return Vector(((x-211)/10,-d/10,(580-y)/10))
def done(o,c,bevel=0):
 o.data.materials.append(c);o.name=label+' | '+c.name
 if bevel:
  mod=o.modifiers.new('Rolled edges','BEVEL');mod.width=bevel/10;mod.segments=4;mod.harden_normals=True;o.modifiers.new('Normals','WEIGHTED_NORMAL')
 return o
def mesh(v,f,c,smooth=True,bevel=0):
 g=b.data.meshes.new(label);g.from_pydata(v,[],f);bm=bmesh.new();bm.from_mesh(g);bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:]);bm.to_mesh(g);bm.free();o=b.data.objects.new(label,g);b.context.collection.objects.link(o)
 for p in g.polygons:p.use_smooth=smooth and len(p.vertices)==4
 return done(o,c,bevel)
def box(x,y,d,w,h,l,c,r=.2):
 b.ops.mesh.primitive_cube_add(size=1,location=P(x,y,d));o=b.context.object;o.data.transform(Matrix.Diagonal((w/10,l/10,h/10,1)));return done(o,c,r)
def path(points,c,r):
 g=b.data.curves.new(label,'CURVE');g.dimensions='3D';g.bevel_depth=r/10;g.bevel_resolution=3;g.use_fill_caps=True;sp=g.splines.new('POLY');sp.points.add(len(points)-1)
 for p,q in zip(sp.points,points):p.co=(*P(*q),1)
 o=b.data.objects.new(label,g);b.context.collection.objects.link(o);return done(o,c)
def interp(rows,y):
 i=next((j for j in range(len(rows)-1) if rows[j+1][0]>=y),len(rows)-2);a,d=rows[i],rows[i+1];prev=rows[max(0,i-1)];nxt=rows[min(len(rows)-1,i+2)];h=d[0]-a[0];t=(y-a[0])/h
 return [a[k]+(d[k]-a[k])*t*t*(3-2*t)+h*t*(1-t)*((1-t)*(d[k]-prev[k])/(d[0]-prev[0])-t*(nxt[k]-a[k])/(nxt[0]-a[0])) for k in range(1,len(a))]
def loft(rows,c,seams=(),power=1):
 N=96
 def station(y,a,pad=0):
  x,d,w,h=interp(rows,y);u=m.sin(a);v=m.cos(a);return (x+(w+pad)*m.copysign(abs(u)**power,u),y,d+(h+pad)*m.copysign(abs(v)**power,v))
 ys=[a[0]+(d[0]-a[0])*j/8 for a,d in zip(rows,rows[1:]) for j in range(8)]+[rows[-1][0]]
 v=[P(*station(y,m.tau*j/N)) for y in ys for j in range(N)];f=[]
 for k in range(len(ys)-1):
  for i in range(N):
   a=k*N+i;d=k*N+(i+1)%N;f.append((a,d,d+N,a+N))
 mesh(v,f+[tuple(range(N)),tuple(range(len(v)-N,len(v)))],c)
 for y in seams:path([station(y,m.tau*j/N,.035) for j in range(N+1)],seam,.225)
 def front(x,y):
  cx,d,w,h=interp(rows,y);return d+h*max(0,1-abs((x-cx)/w)**(2/power))**(power/2)
 return front
def panel(coords,front,c,offset=.22):
 def line(a,d,t):return [v+(w-v)*t for v,w in zip(a,d)]
 v=[];faces=[]
 for j in range(9):
  for i in range(9):
   x,y=line(line(coords[0],coords[1],i/8),line(coords[3],coords[2],i/8),j/8);v.append(P(x,y,front(x,y)+offset))
   k=len(v)-1
   if i*j:faces.append((k-10,k-9,k,k-1) if coords[1][0]<coords[0][0] else (k-1,k,k-9,k-10))
 mesh(v,faces,c);path([(x,y,front(x,y)+offset+.06) for x,y in coords+[coords[0]]],seam,.24)
label='Core • ogive'
core=loft([(55,233,-29,.5,.6),(58,233,-29,4,4),(69,233,-29,12,12),(88,232,-29,21,21),(115,231,-29,31,32),(148,230,-29,39,40),(190,229,-29,43,44),(260,228,-29,44,44),(473,226,-29,44,44),(514,226,-29,40,40)],white,[148,184,259,394,498])
for t in (-1,1):
 label='Lateral lifting body';x=225+54*t
 side=loft([(156,x-t*20,-21,1,2),(172,x-t*13,-21,10,13),(208,x-t*7,-21,18,23),(265,x,-21,29,31),(377,x,-21,29,31),(484,x,-21,29,29),(518,x,-21,27,25)],warm,[264,355,477],.63)
 for y in [177,183,202,311,343]:box(x,y,side(x,y),1.7,2,1,steel)
label='Orbiter • pressure shell'
body=loft([(186,212,52,1,2),(190,212,53,6,6),(202,211,55,12,11),(218,210,58,18,18),(235,210,61,23,23),(254,210,63,27,26),(290,210,64,30,28),(414,210,64,32,29),(482,210,63,34,31),(544,210,61,33,29),(566,210,60,26,24)],white,[203,253,438,530,563],.9)
label='Flight deck'
for t in [-1,1]:
 for points in [[(1,220),(8,219),(11,226),(2,225)],[(9,219),(14,222),(17,230),(12,227)],[(16,225),(19,230),(20,238),(18,237)]]:panel([(210+t*u,y) for u,y in points],body,glass)
 path([(210+t*u,y,body(210+t*u,y)+.17) for u,y in [(19,237),(23,264),(26,301),(28,420),(27,475)]],warm,.19)
 for y in [257,259,269,440,448,532,535]:box(210+t*22,y,body(210+t*22,y),1.16,.82,.71,steel)
panel([(209,194),(215,194),(216,198),(207,198)],body,seam)
# Spanwise sections: curved leading edge, tapering chord, camber and washout.
def wing(t,stations,c):
 N=64;v=[];f=[];edge=[]
 for k in range(81):
  u=stations[0][0]+(stations[-1][0]-stations[0][0])*k/80;lead,trail,d,h=interp(stations,u);x=210+t*u;edge.append((x,lead,d))
  for j in range(N):
   a=m.tau*j/N;frac=(1-m.cos(a))/2;v.append(P(x,lead+(trail-lead)*frac,d+m.sin(a)*h*(1.3-.65*frac)))
  if k:
   for j in range(N):
    i=k*N+j;l=k*N+(j+1)%N;f.append((i,l,l-N,i-N))
 mesh(v,f+[tuple(range(N)),tuple(range(len(v)-N,len(v)))],c);path(edge,tile,.83)
for t in [-1,1]:
 label='Booster delta';wing(t,[(28,189,496,-12,9),(53,266,494,-14,10),(75,368,495,-17,7),(104,413,494,-19,5),(139,454,493,-22,3),(146,470,492,-24,1)],warm)
 label='Orbiter delta';wing(t,[(21,222,551,50,11),(32,270,550,50,10),(45,348,546,48,8),(56,403,544,47,8),(70,425,543,46,8),(110,464,543,42,6),(129,493,549,40,4),(138,523,555,38,2)],white)
 path([(210+t*u,y,d) for u,y,d in [(64,544,46),(110,543,42),(129,549,40),(138,555,38)]],tile,.64)
 label='Aft fairings';loft([(441,210+t*25,71,2,2),(453,210+t*28,71,8,8),(483,210+t*31,71,12,12),(540,210+t*32,70,12,12),(561,210+t*32,70,9,10)],warm,[528],.78)
 for j in range(2):box(210+t*(34+j*3),532+j*3,82,1.9,5,1,tile)
 label='Nozzle';loft([(554,210+t*15,55,6,6),(564,210+t*15,55,7,7),(571,210+t*15,55,11,11)],tile,[563,568]);loft([(512,226+53*t,-22,11,11),(530,226+53*t,-22,20,20)],steel,[521,527])
label='Dorsal stabilizer';wing(1,[(0,443,568,86,3),(3,450,571,88,3),(7,494,574,92,2),(11,535,577,94,1)],warm)
label='Insignia';b.ops.mesh.primitive_cylinder_add(vertices=96,radius=1.26,depth=.045,location=P(142,486,55),rotation=(m.pi/2,0,0));done(b.context.object,blue)
b.ops.object.text_add(location=P(142,486,55.4),rotation=(m.pi/2,0,0));o=b.context.object;o.data.body='NASA';o.data.align_x='CENTER';o.data.align_y='CENTER';o.data.size=.59;o.data.space_character=1.12;o.data.extrude=.008;done(o,white);b.ops.object.convert(target='MESH');path([(131,490,55.8),(144,485,55.9),(156,478,56)],red,.32)
label='Gantry'
for x in [-18,15,40]:
 for d in [-36,16]:box(x,296,d,4,592,4,steel)
for i in range(16):
 y=36*i
 for d in [-36,16]:
  box(11,y,d,63,3,3,steel)
  for x in [-18,13]:path([(x,y,d),(x+28,y+36,d)],steel,1.18);path([(x+28,y,d),(x,y+36,d)],steel,.76)
 for x in [-18,40]:path([(x,y,-36),(x,y+36,16)],steel,1.3)
for y,x,d in [(263,181,51),(320,132,23),(364,163,37)]:
 box(x/2,y,d,x,4,22,steel);box(x/2,y+9,d,x,2,17,tile)
 for i in range(0,x,10):
  path([(i,y+1,d+10),(i+9,y+9,d+10)],steel,.68);box(i,y-5,d+10,.74,11,.74,steel)
 for k in [5,10]:box(x/2,y-k,d+10,x,.56,.61,steel)
 path([(36,y+68,d),(x-13,y+10,d)],steel,1.8)
for x in [37,43,49,55]:path([(x,0,24),(x+7,256,30),(x-12,430,32),(x,585,30)],tile,.74)
box(177,598,0,451,13,201,steel)
for i in range(28):
 x=i*15;box(x,588,102,1,16,1,seam);path([(x,606,92),(x+14,628,92)],steel,1.5)
for y in [581,587,628]:box(204,y,102,413,1,1,seam)

b.ops.wm.save_as_mainfile(filepath=os.path.abspath('models/Shuttle.blend'),compress=True)
b.ops.export_scene.gltf(filepath=os.path.abspath('public/shuttle.glb'),export_apply=True)
