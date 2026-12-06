"""Three practical, animated air movers for film and photography sets. Metres, Z up."""
import math

from Assembly import Part
from Geometry import FloorFrame, FrameAt
from Parts.Common import Beam, Outline


def BuildFan(Name, Title, Radius, AxisHeight, Depth, BaseWidth, BladeCount, FloorStyle=False):
    kit = Part(Name, Title, 'Industrial production wind machine · guarded axial rotor · adjustable stand · animated fan',
               'Practical set fan with caged spinning blades for creating wind effects.')
    kit.Joint('Rotor', (0, 0, AxisHeight), (0, 1, 0), Limits=(0, 360), Note='axial impeller')
    clip = kit.Motion('Fan running', 2.0, Note='Looped demonstration of the impeller spinning; no airflow simulation.')
    clip.Track('Rotor', [(0, 0), (0.5, 90), (1, 180), (1.5, 270), (2, 360)])

    kit.Block('Base', 'CameraShell', FloorFrame((0, 0, 0)), BaseWidth, Depth + .18, .045, Round=.022)
    for sign in (-1, 1):
        x = sign * BaseWidth * .31
        kit.Cylinder('Foot%d' % sign, 'ConeRubber', FloorFrame((x, 0, 0)), .032, .048, Segments=16)
        if FloorStyle:
            Beam(kit, 'Support%d' % sign, 'CameraShell', (x, Depth/2, .036),
                 (-sign * .27, 0, .963), AxisHeight - .06, .03, .03, Round=.004)
    if not FloorStyle:
        kit.Cylinder('Pedestal', 'CameraShell', FloorFrame((0, Depth/2, .035)), .028, AxisHeight - Radius * .70, Segments=24)
        kit.Block('Saddle', 'CameraShell', FloorFrame((0, Depth/2, AxisHeight - Radius * .78)),
                  .16, .10, .08, Round=.012)
    if Name == 'PedestalSetFan':
        # Easily reached speed-control box at the back of the column.
        kit.Block('Control.Box', 'CameraShell', FloorFrame((0, Depth/2, .58)), .10, .08, .14, Round=.012)
        kit.Cylinder('Control.Knob', 'SatinAluminium', FrameAt((0, Depth/2+.039, .65), (0, 1, 0)),
                     .018, .012, Segments=20)
    elif Name == 'FloorTurboFan':
        # Carry handle over the drum, useful when moving this lower floor unit between takes.
        for sign in (-1, 1):
            kit.Block('Handle.Post%d' % sign, 'CameraShell', FloorFrame((sign*.075, 0, AxisHeight+Radius-.012)),
                      .018, .025, .09, Round=.004)
        kit.Block('Handle.Grip', 'ConeRubber', FloorFrame((0, 0, AxisHeight+Radius+.060)),
                  .168, .033, .022, Round=.008)
    else:
        # Larger machine: low rolling transport platform with four rubber wheels.
        for sx in (-1, 1):
            for sy in (-1, 1):
                kit.Cylinder('Wheel%d%d' % (sx,sy), 'ConeRubber',
                             FrameAt((sx*BaseWidth*.38, sy*(Depth+.18)*.46, .038), (0, sy, 0)),
                             .038, .034, Segments=24)
    # Open drum instead of a solid cylinder: air and the rotor can be seen through it.
    kit.Cylinder('Drum', 'CameraShell', FrameAt((0, -Depth/2, AxisHeight), (0, 1, 0)),
                 Radius, Depth, Inner=Radius - .014, Segments=48)
    # Guard hoops and radial spokes on both sides.
    for face, y in (('Front', -Depth/2 - .005), ('Rear', Depth/2)):
        for r in (Radius - .007, Radius * .70, Radius * .40):
            kit.Cylinder(face + 'GuardRing%d' % round(r*1000), 'BrushedSteel',
                         FrameAt((0, y, AxisHeight), (0, 1, 0)), r, .008, Inner=r-.004, Segments=40)
        for i in range(8):
            angle = 2 * math.pi * i / 8
            Beam(kit, face + 'GuardSpoke%d' % i, 'BrushedSteel',
                 (0, y+.004, AxisHeight), (math.sin(angle), 0, math.cos(angle)),
                 Radius, .006, .006, Round=.001)
    kit.Cylinder('Motor', 'CameraShell', FrameAt((0, .035, AxisHeight), (0, 1, 0)),
                 Radius * .20, max(.06, Depth/2-.029), Segments=24)
    with kit.On('Rotor'):
        kit.Cylinder('Rotor.Hub', 'SatinAluminium', FrameAt((0, -.035, AxisHeight), (0, 1, 0)),
                     Radius * .18, .07, Segments=28)
        # Each swept blade is an extruded closed polygon on an XZ plane.
        for i in range(BladeCount):
            a = i * math.tau / BladeCount
            c, s = math.cos(a), math.sin(a)
            points = [(.12*Radius,-.08*Radius), (.32*Radius,-.15*Radius),
                      (.86*Radius,-.25*Radius), (.90*Radius,.03*Radius), (.34*Radius,.13*Radius)]
            points = [(u*c-v*s, u*s+v*c) for u,v in points]
            kit.Profile('Rotor.Blade%d' % i, 'SatinAluminium',
                        FrameAt((0, .018, AxisHeight), (0, -1, 0), (1, 0, 0)),
                        Outline(points, Round=.003), .012)
    kit.Weld('Base', 'Foot*', 'Pedestal', 'Saddle', 'Support*', 'Drum', 'Motor', '*Guard*', 'Control*', 'Handle*', 'Wheel*')
    kit.Weld('Rotor.Hub', 'Rotor.Blade*')
    return kit


def BuildPedestalSetFan():
    return BuildFan('PedestalSetFan', 'Pedestal Production Wind Fan', .310, 1.25, .24, .66, 5)


def BuildFloorTurboFan():
    return BuildFan('FloorTurboFan', 'Floor Turbo Production Fan', .285, .47, .32, .70, 6, True)


def BuildLargeDrumSetFan():
    return BuildFan('LargeDrumSetFan', 'Large Drum Production Wind Machine', .460, .67, .42, 1.02, 4, True)


SetFanBuilders = (BuildPedestalSetFan, BuildFloorTurboFan, BuildLargeDrumSetFan)
