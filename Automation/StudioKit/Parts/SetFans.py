"""Reference-led production fans: real open grilles, pitched blades and isolated spinning rotors.

Coordinates are metres, Z up, and the air axis is Y. Every guard is fixed to the enclosure; only the
impeller and its shaft rotate. Dimensions are illustrative visual geometry, not a certified fan guard.
"""
import math

from Assembly import Part
from Geometry import FloorFrame, FrameAt, PolygonLoop
from Parts.Common import Beam, Outline, Sleeve


BLACK = 'PowderCoatBlack'
DARK = 'CameraShell'


def Rotor(kit, radius, axis_z, count):
    """Swept, pitched lofted blades rooted on hub facets and clear of the duct."""
    hub=.24*radius
    # Between the fixed front and rear grilles: rotor occupies y=-.054..+.054.
    kit.Joint('Rotor',(0,0,axis_z),(0,1,0),Limits=(0,2160),Note='impeller and shaft')
    clip=kit.Motion('Fan running',2.0,Interpolation='Linear',
                    Note='Constant 180 rpm demonstration; no airflow or motion blur is simulated.')
    clip.Track('Rotor',[(0,0),(2,2160)])
    with kit.On('Rotor'):
        kit.Cylinder('Rotor.Hub',DARK,FrameAt((0,-.055,axis_z),(0,1,0)),hub,.11,Segments=40)
        kit.Cylinder('Rotor.Shaft','BrushedSteel',FrameAt((0,.055,axis_z),(0,1,0)),.0115,.053,Segments=20)
        for i in range(count):
            # Align each root with a flat facet of the 40-sided hub.
            a=math.tau*i/count+math.pi/40
            radial=(math.cos(a),0,math.sin(a))
            tangent=(-math.sin(a),0,math.cos(a))
            # Thin airfoil sections with a rounded, swept planform and decreasing pitch.
            # The small root grows into a wide working chord, then rounds off at the tip.
            frame=FrameAt((0,0,axis_z),radial,tangent)
            foil=[(-.5,0),(-.42,-.55),(-.2,-1),(.14,-.85),(.43,-.30),
                  (.5,0),(.43,.30),(.14,.85),(-.2,1),(-.42,.55)]
            sections=[]
            scale=radius/.31
            for at,chord,pitch,sweep in ((hub*math.cos(math.pi/40),.010,.48,0),
                                          (radius*.30,.042,.46,.001),
                                          (radius*.38,.090,.41,.005),
                                          (radius*.50,.127,.36,.010),
                                          (radius*.62,.143,.32,.018),
                                          (radius*.72,.143,.28,.024),
                                          (radius*.82,.129,.24,.030),
                                          (radius*.86,.117,.22,.031),
                                          (radius*.89,.103,.20,.029),
                                          (radius*.91,.080,.19,.025),
                                          (radius*.925,.050,.18,.020),
                                          (radius*.932,.014,.17,.017)):
                chord *= scale
                sweep *= scale
                thick = min(.0045*scale, chord*.10)
                loop=PolygonLoop([(sweep+u*chord, pitch*u*chord+v*thick) for u,v in foil])
                sections.append((loop,at))
            kit.Loft('Rotor.Blade%d'%i,DARK,frame,sections,MatchVertices=True)
    # Separate bodies meet at their roots; the moving assembly never shares a weld group with the stator.


def Grille(kit, tag, radius, axis_z, y, front, centre, colour, spokes=48, rings=8):
    """Concentric face rings and radial wires in adjacent planes, touching rather than intersecting.

    The face is supported at its inner and outer rims. The wires end before the rotor envelope and
    their radial array is a live modifier, avoiding dozens of loose overlapping individual objects.
    """
    direction=-1 if front else 1
    # Relative axial layers: radial wires touch the outer frame and ring face without cutting through it.
    frame=FrameAt((0,y,axis_z),(0,direction,0))
    kit.Cylinder(tag+'.Rim',colour,frame,radius,.004,Inner=radius-.016,Segments=64)
    for i in range(rings):
        r=centre+(radius-.018-centre)*(i+1)/(rings+1)
        kit.Cylinder(tag+'.Ring%d'%i,colour,FrameAt((0,y+direction*.005,axis_z),(0,direction,0)),
                     r,.003,Inner=r-.0026,Segments=64)
    wire_y=y+direction*.0035
    rod=kit.Pipe(tag+'.Spoke',colour,[(centre,wire_y,axis_z),(radius-.0175,wire_y,axis_z)],.0015,Segments=10)
    kit.Radial(rod,spokes,(0,wire_y,axis_z),(0,1,0))
    if front:
        kit.Cylinder(tag+'.Centre',DARK,FrameAt((0,y+direction*.005,axis_z),(0,direction,0)),
                     centre+.002,.004,Segments=40)
    else:
        kit.Cylinder(tag+'.CentreRing',colour,FrameAt((0,y+direction*.005,axis_z),(0,direction,0)),
                     centre+.003,.003,Inner=centre-.003,Segments=48)


def Head(kit, radius, z, depth, shell, spokes=48, blade_count=5):
    """Cylindrical duct, two separated guard faces, motor and independent moving rotor."""
    front,back=-depth/2,depth/2
    kit.Cylinder('Case.Shell',shell,FrameAt((0,front,z),(0,1,0)),radius,depth,
                 Inner=radius-.014,Segments=72)
    # Rolled lips are hollow sleeves just outside the duct ends, not solids laid over the blades.
    Sleeve(kit,'Case.FrontLip',(0,front-.009,z),(0,1,0),radius-.015,radius+.004,.009,BLACK,.001,64)
    Sleeve(kit,'Case.BackLip',(0,back,z),(0,1,0),radius-.015,radius+.004,.009,BLACK,.001,64)
    Grille(kit,'FrontGuard',radius-.002,z,front-.009,True,radius*.22,BLACK,spokes,8)
    # Wide central clearance for the motor; rear wires stop on a ring, not in the housing.
    Grille(kit,'RearGuard',radius-.002,z,back+.009,False,radius*.34,BLACK,spokes,6)
    # Stationary motor is a hollow casing: the rotor spindle seats in its bore, with a real running gap.
    motor=radius*.30
    kit.Cylinder('Motor.Case',DARK,FrameAt((0,.070,z),(0,1,0)),motor,depth*.43+.11,
                 Inner=.0125,Segments=48)
    Sleeve(kit,'Motor.RearCap',(0,.070+depth*.43+.11,z),(0,1,0),.0125,motor*.92,.012,BLACK,.002,40)
    # Four narrow struts hold the motor in the duct at a plane behind the blade tips.
    mount_y=back-.018
    for i in range(4):
        a=math.tau*(i+.5)/4
        start=(motor*math.cos(a),mount_y,z+motor*math.sin(a))
        end=((radius-.014)*math.cos(a),mount_y,z+(radius-.014)*math.sin(a))
        length=math.dist(start,end)
        Beam(kit,'Motor.Strut%d'%i,BLACK,start,(math.cos(a),0,math.sin(a)),length,.014,.014,Round=.002)
    Rotor(kit,radius,z,blade_count)
    kit.Note('Guard is visual scene geometry, not a certified finger-safe grille; no airflow simulation.')



def ShellFootBracket(kit, tag, r, z, sx, y, width, drop):
    """Form a saddle against the actual faceted drum, with a flat lower mounting seat.

    Its curved top follows the shell's five-degree polygon facets instead of a block
    penetrating the cylinder. Two fastener heads sit outside the end face of the pad.
    """
    angles=(45,50,55)
    base=z-r*math.sin(math.radians(55))-drop
    edge=[(sx*r*math.cos(math.radians(a)), r*math.sin(math.radians(a))) for a in angles]
    points=edge+[(edge[-1][0],z-base),(edge[0][0],z-base)]
    kit.Profile(tag+'.Saddle',BLACK,FrameAt((0,y-width/2,z),(0,1,0),(1,0,0)),
                Outline(points),width)
    x=sx*r*math.cos(math.radians(50))
    outward=1 if y>0 else -1
    faces=(outward,-outward) if tag.startswith('Stand.') else (outward,)
    for face in faces:
        for i,dx in enumerate((-.010,.010)):
            kit.Cylinder(tag+'.Bolt%d%d'%(face,i),'BrushedSteel',
                         FrameAt((x+dx,y+face*width/2,base+.009),(0,face,0)),
                         .0045,.004,Segments=16)
    return x,base


def SlopedRoundLeg(kit, tag, top, bottom_x, sole_z=.025):
    """Angled round leg with horizontal, mitred contact faces and a ground-flat rubber boot."""
    x,y,top_z=top
    dx_dz=(bottom_x-x)/(sole_z-top_z)
    stretch=math.sqrt(1+dx_dz*dx_dz)
    phase = 0 if bottom_x > x else math.pi
    def ring(cx, radius):
        return PolygonLoop([(cx+radius*stretch*math.cos(phase+math.tau*i/20),
                             y+radius*math.sin(phase+math.tau*i/20)) for i in range(20)])
    kit.Loft(tag+'.Tube',BLACK,FloorFrame(),[(ring(bottom_x,.013),sole_z),(ring(x,.013),top_z)],MatchVertices=True)
    ground_x=bottom_x+dx_dz*(0-sole_z)
    kit.Loft(tag+'.Boot','ConeRubber',FloorFrame(),
             [(ring(ground_x,.019),0),(ring(bottom_x,.013),sole_z)],MatchVertices=True)


def SlopedSquareArm(kit, tag, x0, x1, y, bottom, top):
    """A square strut, mitred flat onto a bolted footplate and the curved-shell saddle."""
    def section(x):
        corners=[(x-.0225,y-.0225),(x+.0225,y-.0225),
                 (x+.0225,y+.0225),(x-.0225,y+.0225)]
        if x0 > x1:
            corners=corners[1:]+corners[:1]
        return PolygonLoop(corners)
    kit.Loft(tag,BLACK,FloorFrame(),[(section(x0),bottom),(section(x1),top)],MatchVertices=True)


def BuildPedestalSetFan():
    """Slim, dark, circular pedestal fan like the reference's restrained upright silhouette."""
    r,z,d=.310,1.27,.18
    kit=Part('PedestalSetFan','Slim Pedestal Production Fan',
             'Slim black pedestal fan · dense radial grille · five pitched blades · rear motor · animated rotor',
             'A clean, compact pedestal fan inspired by the black radial-grille reference.')
    # Round weighted foot and tubular column; no separate parts poke through the floor.
    kit.Cylinder('Stand.Foot',DARK,FloorFrame((0,.23,0)),.275,.022,Segments=64)
    kit.Cylinder('Stand.Column',BLACK,FloorFrame((0,.23,.022)),.024,z-r*.30-.06-.022,Segments=28)
    Sleeve(kit,'Stand.BaseCollar',(0,.23,.022),(0,0,1),.0242,.038,.032,DARK,.002,28)
    kit.Block('Stand.Saddle',BLACK,FloorFrame((0,.23,z-r*.30-.06)),.09,.10,.06,Round=.012)
    Head(kit,r,z,d,BLACK,spokes=56,blade_count=5)
    kit.Block('Control.Housing',DARK,FloorFrame((0,.279,.62)),.085,.05,.12,Round=.012)
    kit.Cylinder('Control.Dial','BrushedSteel',FrameAt((0,.304,.685),(0,1,0)),.021,.012,Segments=24)
    return kit


def BuildFloorTurboFan():
    """Wooden cylindrical floor fan with fine black guards, based on the supplied timber images."""
    r,z,d=.300,.365,.30
    kit=Part('FloorTurboFan','Walnut Drum Floor Production Fan',
             'Warm walnut drum · fine black circular grille · four splayed feet · five pitched blades',
             'A compact floor wind machine inspired by the supplied timber-drum fan.')
    Head(kit,r,z,d,'FanWalnut',spokes=48,blade_count=5)
    for sx in (-1,1):
        for sy in (-1,1):
            tag='Leg%d%d'%(sx,sy)
            y=sy*.085
            x,top=ShellFootBracket(kit,tag,r,z,sx,y,.070,.018)
            SlopedRoundLeg(kit,tag,(x,y,top),sx*.250)
    return kit


def BuildLargeDrumSetFan():
    """Larger black set wind machine with a restrained industrial yoke and exposed motor behind the ring."""
    r,z,d=.445,.64,.24
    kit=Part('LargeDrumSetFan','Industrial Drum Set Wind Machine',
             'Black metal ring · eight broad pitched blades · rear motor · radial safety grille · low yoke',
             'A larger production fan inspired by the ring-framed industrial motor reference.')
    kit.Block('Stand.Base',DARK,FloorFrame((0,.08,0)),1.0,.43,.045,Round=.030)
    for sx in (-1,1):
        # A mitered arm lands on a bolted plate rather than spearing into the base.
        x0,y=sx*.40,.05
        kit.Block('Stand.FootPlate%d'%sx,BLACK,FloorFrame((x0,y,.045)),.13,.14,.006,Round=.004)
        for ix in (-1,1):
            for iy in (-1,1):
                kit.Cylinder('Stand.FootBolt%d%d%d'%(sx,ix,iy),'BrushedSteel',
                             FloorFrame((x0+ix*.046,y+iy*.048,.051)),.006,.004,Segments=16)
        x1,top=ShellFootBracket(kit,'Stand.Mount%d'%sx,r,z,sx,y,.080,.025)
        SlopedSquareArm(kit,'Stand.Arm%d'%sx,x0,x1,y,.051,top)
    Head(kit,r,z,d,BLACK,spokes=48,blade_count=8)
    top_base=z+math.sqrt(r*r-(.09-.0125)**2)
    for sx in (-1,1):
        kit.Block('Carry.Post%d'%sx,BLACK,FloorFrame((sx*.09,.035,top_base)),.025,.04,.085,Round=.002)
    kit.Block('Carry.Grip',BLACK,FloorFrame((0,.035,top_base+.085)),.20,.04,.026,Round=.004)
    return kit


SetFanBuilders=(BuildPedestalSetFan,BuildFloorTurboFan,BuildLargeDrumSetFan)
