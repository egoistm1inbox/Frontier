"""Run with Blender Python at repository root. One unit = one metre."""
import bpy, random, math, os
from math import sin, pi
bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(1759)
r = random.random
W,H = 80,44
for n in range(9):
    wear = n//3
    holes = [(r()*W,5+r()*35, .7+r()**3*4,1+r()*4) for _ in range(8+wear*7)]
    splits = [(r()*W,2+r()*4,6+r()*26) for _ in range(3+wear*3)]
    cells=set()
    for i in range(W):
        hem=H-1.8*sin(i*.18)**2-r()*1.6
        for x,width,length in splits:
            hem=min(hem,H-length*max(0,1-abs(i-x)/width))
        for j in range(H):
            if j>hem or (j>2 and any(((i-x+.6*sin(j*.6))/a)**2+((j-y)/b)**2<.65+r()*.7 for x,y,a,b in holes)):
                continue
            cells.add((i,j))
    # Discard scraps with no continuous path back to the yard.
    stack=[(0,0)]
    faces=[]; vertices=[]; ids={}
    def corner(i,j):
        if (i,j) not in ids:
            u=(i+(.55*r()-.275 if j else 0))/W
            v=(j+(.55*r()-.275 if j else 0))/H
            fold=sin(pi*v)*(.85+.15*sin(pi*u))+.09*v*sin(46*u+3*v)+.035*v*sin(119*u-v*4)
            ids[i,j]=len(vertices)
            vertices.append(((u-.5)*12*(1+.12*v),-fold*1.45,-6*v+.45*v*sin(pi*u)))
        return ids[i,j]
    while stack:
        i,j=stack.pop()
        if (i,j) not in cells: continue
        cells.remove((i,j))
        stack.extend([(i+1,j),(i-1,j),(i,j+1),(i,j-1)])
        faces.append([corner(i,j),corner(i+1,j),corner(i+1,j+1),corner(i,j+1)])
    mesh=bpy.data.meshes.new('Linen'); mesh.from_pydata(vertices,[],faces);mesh.update()
    for face in mesh.polygons: face.use_smooth=True
    obj=bpy.data.objects.new('Canvas'+str(n),mesh);bpy.context.collection.objects.link(obj)
    obj.location=(16*(n%3),0,9*(n//3))
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('models/Canvas.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath('public/canvas.glb'),export_format='GLB')
