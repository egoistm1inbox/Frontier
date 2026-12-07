"""Reference-led production fans: real open grilles, pitched blades and isolated spinning rotors.

Coordinates are metres, Z up, and the air axis is Y. Every guard is fixed to the enclosure; only the
impeller and its shaft rotate. Dimensions are illustrative visual geometry, not a certified fan guard.
"""
import math

from Assembly import Part
from Geometry import FloorFrame, FrameAt, PolygonLoop
from Parts.Common import Beam, Sleeve


BLACK = 'PowderCoatBlack'
DARK = 'CameraShell'


def Rotor(kit, radius, axis_z, count):
    """Thin, pitched lofted aerofoil blades, properly rooted at the hub and clear of the duct."""
    hub=.24*radius
    # Between the fixed front and rear grilles: rotor occupies y=-.054..+.054.
    kit.Joint('Rotor',(0,0,axis_z),(0,1,0),Limits=(0,360),Note='impeller and shaft')
    clip=kit.Motion('Fan running',2.0,Note='Looping rotor demonstration; air movement is not simulated.')
    clip.Track('Rotor',[(0,0),(.5,90),(1,180),(1.5,270),(2,360)])
    with kit.On('Rotor'):
        kit.Cylinder('Rotor.Hub',DARK,FrameAt((0,-.055,axis_z),(0,1,0)),hub,.11,Segments=40)
        kit.Cylinder('Rotor.Shaft','BrushedSteel',FrameAt((0,.055,axis_z),(0,1,0)),.0115,.053,Segments=20)
        for i in range(count):
            a=math.tau*i/count
            radial=(math.cos(a),0,math.sin(a))
            tangent=(-math.sin(a),0,math.cos(a))
            # Each cross-section is a swept, tapered airfoil: chord is tangential, thickness is axial.
            frame=FrameAt((0,0,axis_z),radial,tangent)
            sections=[]
            for at,chord,twist,offset in ((hub,.038,.18,0),
                                          (hub+.045,.112,.27,.005),
                                          (radius*.66,.150,.22,.024),
                                          (radius*.89,.110,.12,.035),
                                          (radius*.91,.045,.08,.033)):
                chord *= radius/.31
                half=chord/2
                t=.004
                loop=PolygonLoop([(offset-half,-t-twist*half),
                                  (offset+half,-t+twist*half),
                                  (offset+half,t+twist*half),
                                  (offset-half,t-twist*half)])
                sections.append((loop,at))
            kit.Loft('Rotor.Blade%d'%i,DARK,frame,sections)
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


def BuildPedestalSetFan():
    """Slim, dark, circular pedestal fan like the reference's restrained upright silhouette."""
    r,z,d=.310,1.27,.18
    kit=Part('PedestalSetFan','Slim Pedestal Production Fan',
             'Slim black pedestal fan · dense radial grille · five pitched blades · rear motor · animated rotor',
             'A clean, compact pedestal fan inspired by the black radial-grille reference.')
    # Round weighted foot and tubular column; no separate parts poke through the floor.
    kit.Cylinder('Stand.Foot',DARK,FloorFrame((0,.23,0)),.275,.022,Segments=64)
    kit.Cylinder('Stand.Column',BLACK,FloorFrame((0,.23,.022)),.024,z-r*.30-.06-.022,Segments=28)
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
            a=(sx*.285,sy*.085,.032)
            b=(sx*.2065,sy*.085,z-.2204)
            direction=tuple((b[i]-a[i])/math.dist(a,b) for i in range(3))
            kit.Cylinder('Leg.Tube%d%d'%(sx,sy),BLACK,FrameAt(a,direction),.015,math.dist(a,b),Segments=20)
            kit.Cylinder('Leg.Foot%d%d'%(sx,sy),'ConeRubber',FloorFrame((a[0],a[1],0)),.020,.024,Segments=20)
    return kit


def BuildLargeDrumSetFan():
    """Larger black set wind machine with a restrained industrial yoke and exposed motor behind the ring."""
    r,z,d=.445,.64,.24
    kit=Part('LargeDrumSetFan','Industrial Drum Set Wind Machine',
             'Black metal ring · eight broad pitched blades · rear motor · radial safety grille · low yoke',
             'A larger production fan inspired by the ring-framed industrial motor reference.')
    kit.Block('Stand.Base',DARK,FloorFrame((0,.08,0)),1.0,.43,.045,Round=.030)
    for sx in (-1,1):
        # Joined to the lower shell at its outer sides, leaving the blades and grille unobstructed.
        a=(sx*.40,.05,.04); b=(sx*.322,.05,z-.322)
        direction=tuple((b[i]-a[i])/math.dist(a,b) for i in range(3))
        Beam(kit,'Stand.Arm%d'%sx,BLACK,a,direction,math.dist(a,b),.045,.045,Round=.006)
    Head(kit,r,z,d,BLACK,spokes=48,blade_count=8)
    top_base=z+math.sqrt(r*r-(.09-.0125)**2)
    for sx in (-1,1):
        kit.Block('Carry.Post%d'%sx,BLACK,FloorFrame((sx*.09,.035,top_base)),.025,.04,.085,Round=.002)
    kit.Block('Carry.Grip',BLACK,FloorFrame((0,.035,top_base+.085)),.20,.04,.026,Round=.004)
    return kit


SetFanBuilders=(BuildPedestalSetFan,BuildFloorTurboFan,BuildLargeDrumSetFan)
