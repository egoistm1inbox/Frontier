# Run from the repository root with Blender 4.3 (bpy).
import bpy as b, math as m, os
from mathutils import Vector
b.ops.wm.read_factory_settings(use_empty=True)
def mat(name,c,metal=.55,rough=.34,lit=False):
 a=b.data.materials.new(name);a.use_nodes=True;p=a.node_tree.nodes.get('Principled BSDF');color=(*[int(c[i:i+2],16)**2/65025 for i in (0,2,4)],1);p.inputs['Base Color'].default_value=color;p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 if lit:p.inputs['Emission Color'].default_value=color;p.inputs['Emission Strength'].default_value=5
 return a
armor=mat('Storm blue','57758a');edge=mat('Ice blue','92adbb');black=mat('Graphite','17212b');steel=mat('Titanium','405161',.85);silver=mat('Piston','bcd0d2',.92,.2);gold=mat('Ochre','ef9527',.26);led=mat('Arc','6eeaff',0,.2,True);rubber=mat('Seal','0a1017',.1);glass=mat('Optics','134053',.8,.14)
def finish(o,c,v):
 o.name=label+' '+c.name;o.data.materials.append(c)
 if v:
  mod=o.modifiers.new('Machined fillet','BEVEL');mod.width=v;mod.segments=3;mod.harden_normals=True;o.modifiers.new('Panel normals','WEIGHTED_NORMAL')
 return o
def box(x,y,z,w,d,h,c=armor,v=.04,angle=0):
 b.ops.mesh.primitive_cube_add(size=1,location=(x,y,z));o=b.context.object;o.data.transform(__import__('mathutils').Matrix.Diagonal((w,d,h,1)));o.rotation_euler.x=angle;return finish(o,c,v)
def shell(x,w,profile,c=armor,v=.065):
 n=len(profile);verts=[(x+t*w/2,y,z) for t in [-1,1] for y,z in profile];faces=[tuple(range(n)),tuple(reversed(range(n,n*2)))]+[(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)];mesh=b.data.meshes.new('Cast panel');mesh.from_pydata(verts,[],faces);o=b.data.objects.new('Shell',mesh);b.context.collection.objects.link(o);import bmesh;bm=bmesh.new();bm.from_mesh(mesh);bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:]);bm.to_mesh(mesh);bm.free();return finish(o,c,v)
def rod(a,d,r,c=steel,n=24):
 a=Vector(a);d=Vector(d);b.ops.mesh.primitive_cylinder_add(vertices=n,radius=r,depth=(d-a).length,location=(a+d)/2);o=b.context.object;o.rotation_euler=(d-a).to_track_quat('Z','Y').to_euler();return finish(o,c,min(.026,r*.16))
def hub(x,y,z,r,t):
 for k,(size,c) in enumerate([(1,black),(.83,steel),(.65,black),(.52,armor),(.26,steel)]):rod((x+t*k*.044,y,z),(x+t*(k+1)*.044,y,z),r*size,c)
 for j in range(8):
  a=m.pi*j/4;u=y+.73*r*m.cos(a);v=z+.73*r*m.sin(a);rod((x+t*.086,u,v),(x+t*.113,u,v),r*.055,silver,6)
label='Pelvis';box(0,0,3.46,2.14,1.53,.79,black,.17)
for i in range(6):rod((0,0,3.67+i*.126),(0,0,3.79+i*.126),.94-.09*(i%2),steel if i%2 else black,48)
for t in [-1,1]:
 label='Port' if t<0 else 'Starboard';x=t*1.54;shift=.62*t
 # Splayed reverse knees with independent toe pads.
 ankle=(t*1.91,shift,.59);knee=(x,-.73+shift,2.15);hip=(t*1.06,.42,3.46)
 rod(hip,knee,.42,black);rod(knee,ankle,.29,steel)
 for j in [-1,1]:
  toe=box(ankle[0]+j*.255,shift-.33,.18,.49,1.64,.34,black,.09);toe.rotation_euler.z=j*.08
  box(ankle[0]+j*.255,shift-.76,.37,.42,.65,.19,armor,.045,-.15)
 box(ankle[0],shift+.51,.24,.83,.64,.47,steel,.08)
 shell(ankle[0],.82,[(shift-.6,.33),(shift-.27,.94),(shift+.24,.91),(shift+.48,.33)],armor)
 shell(t*1.78,.66,[(shift-.38,.74),(shift-1,1.96),(shift-.43,2.11),(shift+.24,.97),(shift+.12,.71)],armor)
 shell(x,.98,[(shift-1.15,2.1),(shift-.92,2.77),(.14,3.89),(.88,3.78),(.92,3.19),(shift-.21,2.18)],armor,.11)
 shell(t*2.04,.105,[(shift-.89,2.54),(.14,3.68),(.64,3.6),(.49,3.26),(shift-.39,2.55)],edge,.035)
 for j in range(4):box(t*2.102,.14-j*.047,3.16-j*.103,.04,.38,.046,black,.009)
 box(x,shift-1.08,2.2,.7,.35,.74,steel,.08,.28)
 for j in range(3):box(x,shift-1.268+j*.026,2.12+j*.094,.46,.04,.037,gold if j==2 else rubber,.008,.28)
 for p,r,k in [(knee,.36,2.02),(ankle,.23,2.29),(hip,.46,2.02)]:rod(p,(t*k,p[1],p[2]),r,steel)
 for p,r,k in [(knee,.45,2.02),(ankle,.29,2.29),(hip,.52,2.02)]:hub(t*k,p[1],p[2],r,t)
 for dx in [-.22,.22]:
  a=Vector((ankle[0]+dx,shift+.2,.82));d=Vector((x+dx,.55,3.32));rod(a,d,.081,silver);rod(a,a.lerp(d,.6),.139,black);rod(a.lerp(d,.54),a.lerp(d,.59),.149,gold)
 box(t*2.13,shift-.31,1.21,.066,.34,.16,gold,.01,.43)
label='Cab';shell(0,2.69,[(-2.02,4.68),(-1.97,5.13),(-.67,5.98),(.95,5.92),(1.51,5.39),(1.37,4.4),(-1.16,4.18)],black,.16)
shell(0,2.41,[(-2.12,5.05),(-.76,6.06),(.65,6.12),(1.31,5.72),(.8,5.48),(-.54,5.67),(-1.68,4.96)],armor,.105)
box(0,-1.45,5.65,1.55,1.21,.12,edge,.045,.63);box(0,-2.025,4.89,1.88,.15,.42,glass,.06);box(0,-2.119,4.96,1.03,.06,.07,led,.015)
box(0,-1.79,4.48,1.38,.37,.29,steel,.06)
for t in [-1,1]:
 label='Shoulder';x=t*2.36;rod((t*1.1,0,5.27),(x,0,5.27),.62,steel)
 shell(x,1.47,[(-1.24,5.2),(-1.24,6.02),(-.98,6.32),(1.27,6.32),(1.57,5.88),(1.57,5.13),(.97,4.92),(-.85,4.92)],armor,.11)
 box(x,-1.245,5.64,1.27,.115,1.04,black,.08);box(x,-1.33,5.66,1.12,.12,.88,steel,.05)
 for j in range(6):box(x,-1.412,5.37+j*.117,.85,.07,.055,rubber,.014)
 for j in range(3):box(x-t*.5,-1.428,5.56+j*.154,.127,.07,.083,led,.016)
 box(x,.02,6.34,1.14,1.95,.09,edge,.035);box(x+t*.34,.02,6.396,.14,1.73,.025,gold,.006)
 shell(t*3.14,.155,[(-1,5.26),(-.99,5.96),(-.66,6.16),(1.1,6.16),(1.36,5.71),(1.18,5.17),(-.67,5.17)],steel)
 hub(t*3.2,.36,5.59,.39,t)
 for j in range(4):box(t*3.23,-.8+j*.14,5.61,.05,.073,.43,black,.01,-.25)
 box(t*1.1,-1.92,5.07,.34,.23,.13,led,.025);box(t*.73,1.44,5,.83,.54,1.26,steel,.09)
 for j in range(7):box(t*.73,1.73,4.6+j*.13,.71,.13,.064,black,.013)
 rod((t*.96,.86,5.83),(t*1.18,1.12,7.24),.027,steel)
 for j in range(5):box(t*1.381,-.56+j*.18,4.86,.095,.08,.54,steel,.01,-.28)
 for j in range(3):
  pts=[(t*1.17,.59,4.68),(t*1.64,.41,4.11-j*.085),(t*2.29,.42,4.23-j*.066),(x,.58,5.12)]
  for a,d in zip(pts,pts[1:]):rod(a,d,.045,black,12)
label='Sensor';box(0,-.17,6.22,.91,.94,.37,steel,.09);rod((0,-.61,6.22),(0,-.76,6.22),.161,black);rod((0,-.76,6.22),(0,-.78,6.22),.115,led)
b.ops.wm.save_as_mainfile(filepath=os.path.abspath('models/Atlas.blend'),compress=True)
b.ops.export_scene.gltf(filepath=os.path.abspath('public/atlas.glb'),export_apply=True,export_cameras=False,export_lights=False)
