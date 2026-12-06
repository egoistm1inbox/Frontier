#==========================================================================================================================================
#                                                           LIGHTING.PY
#==========================================================================================================================================
# 🧩 Lighting department: tungsten fresnel key, parabolic softbox and bi-colour LED panel, each complete on its stand.
#    Plus the ellipsoidal profile spot, the 30x120 strip softbox, the COB LED with its Fresnel 2X spot attachment and
#    the twin-head site work light, modelled from the manufacturers' published schematics (see each builder).

import math

from Assembly import Part, RoundedRectangle
from Geometry import (Add, ArcTo, CircleLoop, Cross, FloorFrame, Frame, FrameAt, LineTo, Normalize,
                      PolygonLoop, RoundCorners, Scale)
from Parts.Common import (
    BarnDoors, FilletRing, ForkEars, Knob, Knurl, Lathe, LightStand, Outline, PowerCable, RoundedLathe,
    Sleeve, TaperCollar, ThumbScrew, Yoke,
)


def BeamFrame(Origin, Elevation, Bearing=0.0):
    """A frame whose +z is the beam direction, tipped `Elevation` below horizontal."""
    Pitch = math.radians(Elevation)
    Yaw = math.radians(Bearing)
    Direction = (math.cos(Pitch) * math.cos(Yaw), math.cos(Pitch) * math.sin(Yaw), math.sin(Pitch))
    return FrameAt(Origin, Direction, (0.0, 0.0, 1.0))


#------------------------------------------------------------------------------------------------------------------------
#                                                    FRESNEL SPOT LIGHT
#------------------------------------------------------------------------------------------------------------------------

def BuildFresnelSpotLight():
    Kit = Part(
        'FresnelSpotLight',
        'Fresnel Spot Light',
        'Two-kilowatt tungsten fresnel · stepped lens · four-leaf barn doors · yoke · spot-flood focus · stand',
        'Key light: fresnel head, barn doors, yoke, focus knob, stand and mains tail.')

    StandHeight = Kit.Parameter('Fresnel.StandHeight', 1.880, 1.000, 3.200, 'floor to the tilt axis')
    LensRadius = Kit.Parameter('Fresnel.LensRadius', 0.1270, 0.080, 0.220, 'fresnel lens radius')
    Elevation = Kit.Parameter('Fresnel.Elevation', -16.0, -60.0, 30.0, 'beam tilt below horizontal (degrees)')

    Mast = (0.0, 0.0, 0.0)
    Axis = StandHeight.Current
    Drop = 0.134
    Spigot = LightStand(Kit, 'Stand', Mast, Axis - Drop, 3, 0.480, 2, 0.022)

    Radius = LensRadius.Current
    Tilt = Elevation.Current
    #  The tilt axis belongs at the housing's balance point, not at the lens. Hung from the lens the head
    #  pivots about its own front rim, which swings the whole barn-door assembly down through the yoke,
    #  the saddle and the stand spigot — which is exactly what the render showed.
    Balance = 0.117
    Beam = BeamFrame((0.0, 0.0, Axis), Tilt)
    Head = FrameAt(Beam.Place((0.0, 0.0, Balance)), Beam.ZAxis, Beam.XAxis)

    #-- Housing ---------------------------------------------------------------------------------------------------------
    # Open at the lens: a lathe that closes across the axis entombs the lamp inside solid metal.
    Kit.Revolve('Head.Housing', 'AnodizedBlack', Head, RoundedLathe([
        (Radius * 0.30, -0.250), (Radius * 0.52, -0.250), (Radius * 0.74, -0.190), (Radius * 0.96, -0.090),
        (Radius + 0.014, -0.020), (Radius + 0.014, 0.014), (Radius - 0.002, 0.014),
        (Radius * 0.92, -0.086), (Radius * 0.70, -0.184), (Radius * 0.48, -0.242),
        (Radius * 0.30, -0.242)], 0.010, Skip=(0, 6, 10)), 48)
    Kit.Revolve('Head.FrontRing', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, 0.010)), Head.ZAxis),
                Lathe([(Radius - 0.004, 0.0), (Radius + 0.019, 0.0), (Radius + 0.019, 0.018),
                       (Radius - 0.004, 0.018)]), 48)
    #-- bored for the focus shaft: a solid cap leaves the knob turning against the outside of the lamphouse
    Kit.Revolve('Head.RearCap', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, -0.262)), Head.ZAxis),
                RoundedLathe([(0.0094, 0.0), (Radius * 0.52, 0.0), (Radius * 0.52, 0.016), (0.0094, 0.016)],
                             0.006, Skip=(0, 3)), 32)

    #-- Fresnel lens: concentric steps in the revolve profile -----------------------------------------------------------
    StepCount = 7
    Profile = [(0.0, 0.0)]
    for Step in range(StepCount):
        Low = Radius * (Step / StepCount)
        High = Radius * ((Step + 1) / StepCount)
        Profile.append((Low, 0.0115))
        Profile.append((High, 0.0035))
    Profile.append((Radius, 0.0))
    Kit.Revolve('Head.FresnelLens', 'FresnelGlass', FrameAt(Head.Place((0.0, 0.0, 0.004)), Head.ZAxis),
                PolygonLoop(Profile), 56)
    Kit.Revolve('Head.Lamp', 'LampEmissive', FrameAt(Head.Place((0.0, 0.0, -0.120)), Head.ZAxis),
                Lathe([(0.0, -0.072), (0.019, -0.072), (0.019, -0.026), (0.021, -0.026), (0.026, 0.0),
                       (0.021, 0.030), (0.0, 0.034)]), 28)
    #-- A fresnel lamp is not suspended in mid-air. It stands in a ceramic socket on a lamp tray that
    #   spans the lamphouse and bolts to its wall; the lamp's base slides into the socket bore.
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Kit.Cylinder('Head.LampStrut%s' % Side, 'AnodizedBlack',
                     FrameAt(Head.Place((0.0, Sign * 0.029, -0.176)),
                             tuple(Sign * Value for Value in Head.YAxis)), 0.006, 0.062, Segments=12)
    Kit.Revolve('Head.LampSocket', 'LampCeramic', FrameAt(Head.Place((0.0, 0.0, -0.196)), Head.ZAxis),
                Lathe([(0.0195, 0.0), (0.030, 0.0), (0.030, 0.046), (0.0195, 0.046)]), 24)

    #-- Chimney and vents -----------------------------------------------------------------------------------------------
    Chimney = FrameAt(Head.Place((0.0, 0.0, -0.112)), (0.0, 0.0, 1.0))
    Kit.Profile('Head.Chimney', 'AnodizedBlack', Chimney,
                RoundCorners([(-0.062, -0.052), (0.062, -0.052), (0.062, 0.052), (-0.062, 0.052)], 0.014),
                Radius * 0.72 + 0.062, Start=Radius * 0.40)
    Vent = Kit.Block('Head.Vent', 'MattPlastic',
                     FrameAt((Chimney.Origin[0], Chimney.Origin[1] + 0.052,
                              Chimney.Origin[2] + Radius * 0.72 - 0.014),
                             (0.0, 1.0, 0.0), (1.0, 0.0, 0.0)), 0.084, 0.009, 0.004)
    Kit.Linear(Vent, 5, (0.0, 0.0, 1.0), 0.014)

    #-- Barn doors, yoke, controls --------------------------------------------------------------------------------------
    #-- clamped down over the head's front ring, not hovering off the end of the lens -------------------
    BarnDoors(Kit, 'BarnDoors', Head.Place((0.0, 0.0, 0.014)), Radius + 0.019, Head.ZAxis, 'MattPlastic',
              Radius * 1.45, 0.40, Bore=Radius + 0.0195)
    ArmFace = Radius + 0.052
    Yoke(Kit, 'Yoke', (0.0, 0.0, Axis), 2.0 * ArmFace, Drop, 'AnodizedBlack', 0.010, 0.036, Trunnion=0.0196)
    #-- trunnions carry the head in the yoke arms; without them the head hangs on nothing -----------------
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        TaperCollar(Kit, 'Head.TrunnionBoss%s' % Side, (0.0, Sign * 0.082, Axis), (0.0, Sign, 0.0),
                    0.048, 0.0215, 0.034, 'AnodizedBlack', 0.0022, 24)
        Kit.Cylinder('Head.Trunnion%s' % Side, 'AnodizedBlack',
                     FrameAt((0.0, Sign * 0.100, Axis), (0.0, Sign, 0.0)), 0.019, ArmFace - 0.1005, Segments=20)

    Focus = Head.Place((0.0, 0.0, -0.268))
    Knob(Kit, 'Head.FocusKnob', Focus, 0.030, 0.024, Normalize((-Head.ZAxis[0], -Head.ZAxis[1], -Head.ZAxis[2])),
         'AnodizedBlack', 12, Stem=0.034)
    Kit.Profile('Head.FocusScale', 'SatinAluminium',
                FrameAt(Head.Place((Radius * 0.40, 0.0, -0.236)), Head.XAxis, (0.0, 0.0, 1.0)),
                PolygonLoop([(-0.012, -0.070), (0.012, -0.070), (0.012, 0.070), (-0.012, 0.070)]), 0.0016)
    Kit.Revolve('Head.CableGland', 'MattPlastic',
                FrameAt(Head.Place((0.0, -Radius * 0.56, -0.236)), (0.0, -1.0, 0.0)),
                Lathe([(0.0074, 0.0), (0.016, 0.0), (0.016, 0.022), (0.011, 0.034), (0.0074, 0.034)]), 18)
    PowerCable(Kit, 'Head.MainsTail', Head.Place((0.0, -Radius * 0.56 - 0.012, -0.236)),
               (0.0, -0.360, 0.012), 0.30, 0.0070)
    PowerCable(Kit, 'Stand.CableWrap', (0.0, -0.360, 0.012), (0.420, -0.520, 0.008), 0.02, 0.0070)

    Kit.Note('Fresnel.Elevation re-aims the head, barn doors and lens as one parametric group.')
    Kit.Weld('Head.Housing', 'Head.FrontRing', 'Head.RearCap', 'Head.LampStrut*', 'Head.LampSocket',
             'Head.FocusScale',
             'Head.CableGland', 'Head.Trunnion*', 'Head.TrunnionBoss*')         # spun lantern housing
    Kit.Weld('Head.MainsTail', 'Stand.CableWrap')                                # one continuous mains lead
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                    PARABOLIC SOFTBOX
#------------------------------------------------------------------------------------------------------------------------

def BuildParabolicSoftbox():
    Kit = Part(
        'ParabolicSoftbox',
        'Parabolic Softbox',
        'One-point-three metre parabolic softbox · sixteen rods · speedring · inner baffle · LED monoblock · stand',
        'Soft key: parabolic skin, rods, diffusion, baffle, monoblock head and stand.')

    StandHeight = Kit.Parameter('Softbox.StandHeight', 1.820, 1.000, 3.000, 'floor to the tilt axis')
    Mouth = Kit.Parameter('Softbox.MouthRadius', 0.650, 0.300, 1.100, 'front diffusion radius')
    Depth = Kit.Parameter('Softbox.Depth', 0.520, 0.250, 0.900, 'speedring to diffusion depth')
    Rods = Kit.Parameter('Softbox.RodCount', 16.0, 8.0, 32.0, 'support rod count')

    Axis = StandHeight.Current
    LightStand(Kit, 'Stand', (0.0, 0.0, 0.0), Axis - 0.120, 3, 0.520, 2, 0.023)

    Radius = Mouth.Current
    Reach = Depth.Current
    #  Pivot at the monoblock's balance point: hung from the speedring the 210 mm body swings its tail,
    #  the rod cage and the throat of the box straight down through the yoke and the stand spigot.
    Balance = 0.105
    Beam = BeamFrame((0.0, 0.0, Axis), -22.0)
    Head = FrameAt(Beam.Place((0.0, 0.0, Balance)), Beam.ZAxis, Beam.XAxis)

    #-- Monoblock head and speedring ------------------------------------------------------------------------------------
    #   A neck for the speedring to clamp over and a reflector well for the lamp to sit in. The flat-topped
    #   casting it replaces had the ring hovering above its nose and the lamp hanging in the hole.
    Kit.Revolve('Head.Monoblock', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, -0.210)), Head.ZAxis),
                RoundedLathe([(0.0, 0.0), (0.072, 0.0), (0.072, 0.190), (0.058, 0.206), (0.058, 0.232),
                              (0.050, 0.232), (0.050, 0.210), (0.0, 0.210)], 0.003, Skip=(0, 7)), 36)
    Kit.Revolve('Head.CoolingFin', 'SatinAluminium', FrameAt(Head.Place((0.0, 0.0, -0.188)), Head.ZAxis),
                Lathe([(0.072, 0.0), (0.086, 0.0), (0.086, 0.006), (0.072, 0.006)]), 36)
    Fin = Kit.Revolve('Head.CoolingFinStep', 'SatinAluminium', FrameAt(Head.Place((0.0, 0.0, -0.170)), Head.ZAxis),
                      Lathe([(0.072, 0.0), (0.086, 0.0), (0.086, 0.006), (0.072, 0.006)]), 36)
    Kit.Linear(Fin, 5, Head.ZAxis, 0.018)
    Kit.Revolve('Head.Speedring', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, 0.0)), Head.ZAxis),
                Lathe([(0.0584, 0.0), (0.108, 0.0), (0.108, 0.026), (0.0584, 0.026)]), 40)
    for Step in range(3):                                   # clamp screws: the ring is bolted, not balanced
        Turn = 2.0 * math.pi * Step / 3 + math.pi / 6.0
        Outward = tuple(math.cos(Turn) * Head.XAxis[Index] + math.sin(Turn) * Head.YAxis[Index]
                        for Index in range(3))
        Inward = tuple(-Value for Value in Outward)
        #   A screw driven straight at a solid ring just buries itself in it: it needs a bored boss to turn in.
        Sleeve(Kit, 'Head.SpeedringBoss%d' % (Step + 1),
               Head.Place((0.106 * math.cos(Turn), 0.106 * math.sin(Turn), 0.013)), Outward,
               0.0040, 0.0085, 0.016, 'AnodizedBlack')
        ThumbScrew(Kit, 'Head.SpeedringScrew%d' % (Step + 1),
                   Head.Place((0.132 * math.cos(Turn), 0.132 * math.sin(Turn), 0.013)), Inward, 0.0085)
    Kit.Revolve('Head.Lamp', 'LampEmissive', FrameAt(Head.Place((0.0, 0.0, 0.004)), Head.ZAxis),
                Lathe([(0.0, 0.0), (0.049, 0.0), (0.049, 0.012), (0.042, 0.026), (0.0, 0.034)]), 32)

    #-- Parabolic skin, baffle and diffusion ----------------------------------------------------------------------------
    Throat = 0.026                                       # the skin's mouth sits flat on the speedring's face

    def WallRadius(Local):
        """Inner face of the skin at `Local` metres in front of the throat."""
        return Radius * math.sqrt(max(Local - 0.006, 0.0) / Reach) - 0.010

    Sections = 9
    Outer = []                                           # no seed on the axis: the box is open at the back
    for Step in range(Sections + 1):
        Fraction = Step / Sections
        Outer.append((Radius * math.sqrt(Fraction) if Fraction > 0.0 else 0.090, Reach * Fraction))
    Outer.append((Radius, Reach))
    Skin = [(Point[0], Point[1]) for Point in Outer]
    Inner = [(max(Point[0] - 0.010, 0.0), Point[1] + 0.006) for Point in reversed(Skin)]     # never cross the axis
    Kit.Revolve('Box.Skin', 'BlackFabric', FrameAt(Head.Place((0.0, 0.0, Throat)), Head.ZAxis),
                PolygonLoop(Skin + Inner), 48)
    Kit.Revolve('Box.Diffusion', 'DiffusionCloth',
                FrameAt(Head.Place((0.0, 0.0, Throat + 0.010 + Reach)), Head.ZAxis),
                Lathe([(0.0, 0.020), (Radius * 0.55, 0.014), (Radius - 0.005, 0.0), (Radius - 0.005, -0.006),
                       (Radius * 0.55, 0.008), (0.0, 0.014)]), 48)
    BaffleLocal = Reach * 0.40
    BaffleRadius = WallRadius(BaffleLocal) + 0.005
    Kit.Revolve('Box.Baffle', 'DiffusionCloth',
                FrameAt(Head.Place((0.0, 0.0, Throat + BaffleLocal)), Head.ZAxis),
                Lathe([(0.0, 0.010), (BaffleRadius, 0.004), (BaffleRadius, 0.0), (0.0, 0.006)]), 36)
    Kit.Revolve('Box.Rim', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, Throat + Reach)), Head.ZAxis),
                Lathe([(Radius - 0.046, -0.008), (Radius + 0.012, -0.008), (Radius + 0.012, 0.010),
                       (Radius - 0.004, 0.010), (Radius - 0.004, 0.000), (Radius - 0.046, 0.000)]), 48)

    #-- Support rods ----------------------------------------------------------------------------------------------------
    RodCount = int(Rods.Current)

    Rail = [Head.Place((0.098, 0.0, 0.012)),                    # socketed into the speedring
            Head.Place((0.098, 0.0, 0.058))]                    # hold radius until the flare opens past it
    for Fraction in (0.22, 0.52, 0.80):
        Local = Reach * Fraction
        Rail.append(Head.Place((WallRadius(Local) - 0.012, 0.0, Throat + Local)))
    #   The tip runs INTO the rim's channel. Stopping it 12 mm short of the fabric left the whole rod cage,
    #   the rim and the diffusion hanging off nothing but the speedring weld.
    Rail.append(Head.Place((Radius - 0.030, 0.0, Throat + Reach - 0.002)))
    Rod = Kit.Pipe('Box.Rod', 'BrushedSteel', Rail, 0.0042, 8)
    Kit.Radial(Rod, RodCount, Head.Origin, Head.ZAxis)

    #-- Yoke and controls -----------------------------------------------------------------------------------------------
    Yoke(Kit, 'Yoke', (0.0, 0.0, Axis), 0.230, 0.112, 'AnodizedBlack', 0.010, 0.034, Trunnion=0.0196)
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Kit.Cylinder('Head.Trunnion%s' % Side, 'BrushedSteel',
                     FrameAt((0.0, Sign * 0.064, Axis), (0.0, Sign, 0.0)), 0.019, 0.0505, Segments=20)
    Facing = (0.6157, -0.7880, 0.0)                      # 38 degrees round the barrel from straight down-side
    Outward = tuple(Facing[0] * Head.XAxis[Index] + Facing[1] * Head.YAxis[Index] for Index in range(3))
    Knob(Kit, 'Head.DimmerKnob',
         Head.Place((Facing[0] * 0.080, Facing[1] * 0.080, -0.052)), 0.020, 0.016,
         Outward, 'AnodizedBlack', 10, Stem=0.008)
    Kit.Block('Head.Display', 'ScreenPanel',
              FrameAt(Head.Place((0.0, -0.072, -0.052)), tuple(-Value for Value in Head.YAxis), Head.ZAxis),
              0.052, 0.026, 0.003)
    PowerCable(Kit, 'Head.MainsTail', Head.Place((0.0, 0.0, -0.228)), (-0.260, -0.300, 0.010), 0.24, 0.0068)

    Kit.Note('Softbox.RodCount drives a live CircularArray — change it and the rod cage rebuilds.')
    Kit.Weld('Box.Skin', 'Box.Rim', 'Box.Baffle')                                # sewn soft box
    Kit.Weld('Head.Speedring', 'Head.SpeedringBoss*', 'Box.Rod')                 # rods socket into the ring
    Kit.Weld('Head.Monoblock', 'Head.CoolingFinStep', 'Head.Trunnion*')          # monoblock casting
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                   BI-COLOUR LED PANEL
#------------------------------------------------------------------------------------------------------------------------

def BuildLedPanelLight():
    Kit = Part(
        'LedPanelLight',
        'Bi-Colour LED Panel',
        'One-by-one bi-colour LED panel · egg-crate grid · V-mount plate · control dial · yoke · stand',
        'Fill light: LED panel, egg-crate, control box, battery, yoke and stand.')

    StandHeight = Kit.Parameter('Panel.StandHeight', 1.720, 0.900, 2.900, 'floor to the tilt axis')
    PanelWidth = Kit.Parameter('Panel.Width', 0.330, 0.180, 0.620, 'panel width')
    GridDepth = Kit.Parameter('Panel.GridDepth', 0.046, 0.020, 0.090, 'egg-crate depth')

    Axis = StandHeight.Current
    Width = PanelWidth.Current
    Half = 0.5 * Width
    #-- the arms have to reach past the bottom of the frame, or the saddle ends up inside the panel ------
    Drop = Half + 0.040
    LightStand(Kit, 'Stand', (0.0, 0.0, 0.0), Axis - Drop, 3, 0.440, 2, 0.020)

    #-- The tilt axis runs through the MIDDLE of the frame's depth. Put it on the face, as it was, and the
    #   trunnion, its boss and the tilt handle all stand out in front of the light — hardware overlapping
    #   the very thing it is carrying.
    Beam = BeamFrame((0.0, 0.0, Axis), -14.0)
    Head = FrameAt(Beam.Place((0.0, 0.0, 0.020)), Beam.ZAxis, Beam.XAxis)

    #-- Panel body ------------------------------------------------------------------------------------------------------
    Kit.Profile('Panel.Chassis', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, -0.040)), Head.ZAxis),
                RoundCorners([(-Half - 0.016, -Half - 0.016), (Half + 0.016, -Half - 0.016),
                              (Half + 0.016, Half + 0.016), (-Half - 0.016, Half + 0.016)], 0.016), 0.040)
    Kit.Profile('Panel.Face', 'LampEmissive', FrameAt(Head.Place((0.0, 0.0, 0.0)), Head.ZAxis),
                RoundCorners([(-Half, -Half), (Half, -Half), (Half, Half), (-Half, Half)], 0.008), 0.004,
                Start=-0.002)
    #-- the bezel is flush with the chassis and LAPS OVER the diffuser's edge. Sized 2 mm inside the body
    #   with its opening exactly on the diffuser's rim, it drew a second silhouette round the panel and
    #   left two coincident faces for the viewer to flicker between.
    Kit.Profile('Panel.Bezel', 'MattPlastic', FrameAt(Head.Place((0.0, 0.0, 0.0)), Head.ZAxis),
                RoundCorners([(-Half - 0.016, -Half - 0.016), (Half + 0.016, -Half - 0.016),
                              (Half + 0.016, Half + 0.016), (-Half - 0.016, Half + 0.016)], 0.016), 0.012,
                Inner=RoundCorners([(-Half + 0.003, -Half + 0.003), (Half - 0.003, -Half + 0.003),
                                    (Half - 0.003, Half - 0.003), (-Half + 0.003, Half - 0.003)], 0.008))

    #-- Egg-crate honeycomb ---------------------------------------------------------------------------------------------
    Cells = 5
    Pitch = Width / Cells
    Depth = GridDepth.Current
    #-- the crate clips into the bezel's mouth: its frame is inset, and the blades run INTO that frame
    #   rather than stopping dead on its inner wall, so the whole crate is one moulding.
    Mouth = 0.0125
    Reach = Half + 0.002
    Blade = Kit.Profile('Panel.GridBladeU', 'MattPlastic',
                        FrameAt(Head.Place((-Half + Pitch, 0.0, Mouth)), Head.XAxis, Head.ZAxis),
                        PolygonLoop([(0.0, -Reach), (Depth, -Reach), (Depth, Reach), (0.0, Reach)]), 0.0016,
                        Start=-0.0008)
    Kit.Linear(Blade, Cells - 1, Head.XAxis, Pitch)
    Blade = Kit.Profile('Panel.GridBladeV', 'MattPlastic',
                        FrameAt(Head.Place((0.0, -Half + Pitch, Mouth)), Head.YAxis, Head.ZAxis),
                        PolygonLoop([(0.0, -Reach), (Depth, -Reach), (Depth, Reach), (0.0, Reach)]), 0.0016,
                        Start=-0.0008)
    Kit.Linear(Blade, Cells - 1, Head.YAxis, Pitch)
    Kit.Profile('Panel.GridFrame', 'MattPlastic', FrameAt(Head.Place((0.0, 0.0, Mouth)), Head.ZAxis),
                RoundCorners([(-Half - 0.010, -Half - 0.010), (Half + 0.010, -Half - 0.010),
                              (Half + 0.010, Half + 0.010), (-Half - 0.010, Half + 0.010)], 0.012), Depth,
                Inner=RoundCorners([(-Half + 0.001, -Half + 0.001), (Half - 0.001, -Half + 0.001),
                                    (Half - 0.001, Half - 0.001), (-Half + 0.001, Half - 0.001)], 0.008))

    #-- Control box and power -------------------------------------------------------------------------------------------
    Back = FrameAt(Head.Place((0.0, 0.0, -0.040)), (-Head.ZAxis[0], -Head.ZAxis[1], -Head.ZAxis[2]))
    Kit.Profile('Control.Box', 'AnodizedBlack', Back,
                RoundCorners([(-0.078, -0.052), (0.078, -0.052), (0.078, 0.052), (-0.078, 0.052)], 0.010), 0.042)
    Kit.Block('Control.Display', 'ScreenPanel',
              FrameAt(Back.Place((-0.057, 0.0, 0.042)), Back.ZAxis, Back.XAxis), 0.034, 0.024, 0.003)
    Knob(Kit, 'Control.Intensity', Back.Place((0.062, -0.028, 0.042)), 0.015, 0.015, Back.ZAxis,
         'AnodizedBlack', 10)
    Knob(Kit, 'Control.Temperature', Back.Place((0.062, 0.028, 0.042)), 0.015, 0.015, Back.ZAxis,
         'AnodizedBlack', 10)
    Kit.Profile('Control.BatteryPlate', 'MattPlastic',
                FrameAt(Back.Place((0.004, 0.0, 0.042)), Back.ZAxis),
                RoundCorners([(-0.040, -0.034), (0.040, -0.034), (0.040, 0.034), (-0.040, 0.034)], 0.008), 0.058)
    Kit.Block('Control.BatteryLabel', 'SatinAluminium',
              FrameAt(Back.Place((0.004, 0.0, 0.100)), Back.ZAxis), 0.052, 0.026, 0.002)

    Yoke(Kit, 'Yoke', (0.0, 0.0, Axis), Width + 0.086, Drop, 'AnodizedBlack', 0.009, 0.030, Trunnion=0.0138)
    #-- The panel hangs on trunnions off a pair of side cheeks. Sat between the arms with 27 mm of air on
    #   each side it was held up by nothing but its own bottom edge resting on the saddle — and a boss on
    #   the tilt axis cannot do the job here, because that axis runs across the FACE of the frame: the
    #   cheek reaches back from it into the chassis, which is where there is metal to be cast into.
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        TaperCollar(Kit, 'Panel.TrunnionBoss%s' % Side, (0.0, Sign * (Half + 0.001), Axis),
                    (0.0, Sign, 0.0), 0.0195, 0.0160, 0.025, 'AnodizedBlack', 0.002, 22)
        Kit.Cylinder('Panel.Trunnion%s' % Side, 'BrushedSteel',
                     FrameAt((0.0, Sign * (Half + 0.020), Axis), (0.0, Sign, 0.0)), 0.0132,
                     0.0225, Segments=20)
    PowerCable(Kit, 'Control.MainsTail', Back.Place((0.0, -0.050, 0.030)), (-0.240, -0.300, 0.010), 0.22, 0.0060)

    Kit.Note('Panel.Width drives the chassis, bezel and the egg-crate pitch together.')
    Kit.Weld('Panel.Chassis', 'Panel.Face', 'Panel.Bezel',                       # one moulded panel body ...
             'Panel.TrunnionBoss*', 'Panel.Trunnion*')
    Kit.Weld('Panel.GridFrame', 'Panel.GridBlade*')                              # ... and one egg crate
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                        4 · ELLIPSOIDAL PROFILE SPOTLIGHT (SOURCE FOUR CLASS)
#------------------------------------------------------------------------------------------------------------------------

def BuildEllipsoidalProfileSpot():
    """📝 The profile spot: a die-cast ellipsoidal on a C-clamp, modelled from the ETC Source Four schematic
       (overall 579 x 338 x 541 mm with the 26 degree lens tube, body shell 338 mm wide). The mirror sits at the
       back of a finned barrel; the faceted reflector, the lamp on its axial socket and the tri-plane shutters
       live inside the hollow barrel ahead of it, and the interchangeable lens tube runs out to the front ring
       with the 6.25 inch colour frame slot at its mouth. The whole head hangs from a yoke pinned at its balance
       point to a clamp that bites a 48.3 mm scaffold tube — a forty centimetre stub of tube is part of the asset,
       because a profile spot never floats in a rig plot."""
    Kit = Part(
        'EllipsoidalProfileSpot',
        'Ellipsoidal Profile Spotlight',
        'Source Four class · ellipsoidal mirror · tri-plane shutters · interchangeable lens tube · C-clamp on scaffold',
        'Profile spot: die-cast ellipsoid with shutter barrel and lens tube, hanging from a clamp on a scaffold stub.')

    LensTubeLength = Kit.Parameter('Profile.LensTube', 0.300, 0.220, 0.420, 'lens tube length from the barrel shoulder to the front ring')
    BeamAngle = Kit.Parameter('Profile.BeamAngle', 26.0, 5.0, 90.0, 'nominal lens tube beam angle, degrees (sets the front glass diameter)')

    Beam = BeamFrame((0.0, 0.0, 1.850), 30.0)
    Axis = Beam.ZAxis
    Down = (0.0, 0.0, -1.0)
    Pivot = (0.0, 0.0, 1.850)

    #======================================================================================================================
    #  BACK BARREL — the hollow finned die-cast shell, mirror closing its rear, bore running to the shutter gate
    #======================================================================================================================
    Kit.Revolve('Barrel', 'AnodizedBlack', Beam, RoundedLathe([
        (0.0, -0.250), (0.082, -0.250), (0.082, -0.232), (0.082, -0.060), (0.084, -0.040),
        (0.086, -0.010), (0.086, 0.030), (0.068, 0.030), (0.068, -0.205),
        (0.0, -0.205)], 0.003, Skip=(0, 9)), 36)
    FilletRing(Kit, 'Barrel.RearLip', Beam.Place((0.0, 0.0, -0.250)), Axis, 0.080, 0.007, 'AnodizedBlack', 36)
    #-- the mirror: a polished disc on the rear wall inside the bore, the ellipsoid's first focus --------------------
    Kit.Revolve('Reflector.Mirror', 'PolishedChrome', FrameAt(Beam.Place((0.0, 0.0, -0.205)), Axis),
                RoundedLathe([(0.0, 0.0), (0.062, 0.0), (0.062, 0.0045), (0.0, 0.0045)], 0.0015, Skip=(0, 3)), 36)
    #-- the lampholder: axial socket down the barrel centre, lamp seated on it ------------------------------
    Kit.Cylinder('Reflector.SocketStem', 'BrushedSteel', FrameAt(Beam.Place((0.0, 0.0, -0.205)), Axis), 0.0110, 0.055, Segments=18)
    Kit.Revolve('Reflector.Socket', 'LampCeramic', FrameAt(Beam.Place((0.0, 0.0, -0.195)), Axis),
                RoundedLathe([(0.0, 0.0), (0.0235, 0.0), (0.0235, 0.038), (0.0195, 0.046), (0.0195, 0.055),
                              (0.0, 0.055)], 0.002), 24)
    Kit.Revolve('Lamp', 'LampEmissive', FrameAt(Beam.Place((0.0, 0.0, -0.140)), Axis),
                RoundedLathe([(0.0, 0.0), (0.0175, 0.0), (0.0175, 0.020), (0.0150, 0.034), (0.0, 0.042)], 0.003), 24)
    #-- the faceted reflector: a stepped cone flaring from the socket toward the bore wall -------------------
    Kit.Revolve('Reflector.Cone', 'PolishedChrome', FrameAt(Beam.Place((0.0, 0.0, -0.150)), Axis),
                RoundedLathe([(0.030, 0.0), (0.032, 0.006), (0.048, 0.020), (0.064, 0.034), (0.068, 0.038),
                              (0.068, 0.042), (0.064, 0.038), (0.048, 0.024), (0.032, 0.010), (0.030, 0.004),
                              (0.030, 0.0)], 0.0015), 36)
    #-- cooling fins: three bored rings around the barrel, standing proud of the shell -----------------------
    for Index, At in enumerate((-0.210, -0.160, -0.110)):
        Kit.Revolve('Barrel.Fin%d' % Index, 'AnodizedBlack', FrameAt(Beam.Place((0.0, 0.0, At)), Axis),
                    RoundedLathe([(0.080, -0.004), (0.089, -0.004), (0.089, 0.004), (0.080, 0.004),
                                  (0.080, -0.004)], 0.0012), 36)
    #-- the rear access cap, its thumb screw and the cable gland the mains tail leaves by --------------------
    Kit.Revolve('Barrel.Cap', 'AnodizedBlack', FrameAt(Beam.Place((0.0, 0.0, -0.252)), Axis),
                RoundedLathe([(0.0, -0.006), (0.050, -0.006), (0.050, 0.002), (0.0, 0.002)], 0.0015, Skip=(0, 3)), 28)
    ThumbScrew(Kit, 'Barrel.Cap.Screw', Beam.Place((-0.036, 0.020, -0.256)), Axis, 0.0070)
    Kit.Cylinder('Barrel.Gland', 'AnodizedBlack', FrameAt(Beam.Place((0.024, -0.014, -0.266)), Axis), 0.0090, 0.020, Inner=0.0052, Segments=18)

    #======================================================================================================================
    #  SHUTTER BARREL — the rotating gate housing, bored through, with the tri-plane shutter stack inside it
    #======================================================================================================================
    Kit.Revolve('ShutterBarrel', 'AnodizedBlack', FrameAt(Beam.Place((0.0, 0.0, 0.030)), Axis),
                RoundedLathe([(0.062, 0.0), (0.086, 0.0), (0.086, 0.058), (0.082, 0.066), (0.082, 0.108),
                              (0.078, 0.116), (0.078, 0.140), (0.062, 0.140), (0.062, 0.0)], 0.003), 36)
    Knurl(Kit, 'ShutterBarrel.Grip', Beam.Place((0.0, 0.0, 0.150)), Axis, 0.0795, 0.020, 44, 0.0022,
          'AnodizedBlack', Bore=0.078)
    #-- three stainless shutter blades, parked open against the bore wall at three clock positions -----------
    for Index, (Bearing, Tilt) in enumerate(((55.0, 0.62), (175.0, 0.55), (295.0, 0.70))):
        Yaw = math.radians(Bearing)
        Radial = Normalize(Add(Scale(Beam.XAxis, math.cos(Yaw)), Scale(Beam.YAxis, math.sin(Yaw))))
        Hub = Beam.Place((0.044 * math.cos(Yaw), 0.044 * math.sin(Yaw), 0.118))
        #-- blade frame: x radial outward, y along the beam, z tangential (the blade's own thickness) -------
        BladeFrame = Frame(Hub, Radial, Axis, Cross(Radial, Axis))
        #-- a tapered blade parked open against the bore wall, its tip swung inward by the parked tilt ------
        TipX = 0.012 - 0.005 * Tilt
        BladeLoop = [LineTo((0.004, 0.003)), LineTo((0.013, 0.005)), LineTo((TipX + 0.003, 0.040)),
                     LineTo((TipX, 0.046)), LineTo((0.004, 0.003))]
        Kit.Profile('Shutter%d.Blade' % Index, 'BrushedSteel', BladeFrame, BladeLoop, 0.0016)
        Kit.Cylinder('Shutter%d.Pin' % Index, 'BrushedSteel',
                     FrameAt(Add(Hub, Scale(Radial, -0.004)), Radial), 0.0032, 0.022, Segments=12)
        Kit.Weld('Shutter%d.Blade' % Index, 'Shutter%d.Pin' % Index)   # the blade is pinned to its pivot post
    #-- the gate scale ring on the lens tube base, and the rotating-barrel lock lever on its boss ------------
    Kit.Revolve('ShutterBarrel.Scale', 'BrushedSteel', FrameAt(Beam.Place((0.0, 0.0, 0.176)), Axis),
                RoundedLathe([(0.0762, -0.003), (0.0802, -0.003), (0.0802, 0.003), (0.0762, 0.003),
                              (0.0762, -0.003)], 0.001), 36)
    Kit.Cylinder('ShutterBarrel.LockBoss', 'AnodizedBlack',
                 FrameAt(Beam.Place((0.056, -0.066, 0.130)), Axis), 0.0110, 0.016, Segments=18)
    Kit.Block('ShutterBarrel.LockLever', 'SignalRed', FrameAt(Beam.Place((0.066, -0.077, 0.146)), Axis),
              0.014, 0.032, 0.008)

    #======================================================================================================================
    #  LENS TUBE — the interchangeable tube running out to the front ring, bored for the glass ----------------
    #======================================================================================================================
    TubeFrame = FrameAt(Beam.Place((0.0, 0.0, 0.170)), Axis)
    TubeRadius = 0.068 + 0.018 * (BeamAngle.Current / 90.0)          # wide floods carry a fatter tube
    Kit.Revolve('LensTube', 'AnodizedBlack', TubeFrame,
                RoundedLathe([(TubeRadius - 0.006, 0.0), (0.076, 0.0), (0.076, 0.014), (TubeRadius + 0.006, 0.022),
                              (TubeRadius + 0.006, LensTubeLength.Current - 0.020),
                              (TubeRadius + 0.010, LensTubeLength.Current - 0.008),
                              (TubeRadius + 0.010, LensTubeLength.Current), (TubeRadius - 0.004, LensTubeLength.Current),
                              (TubeRadius - 0.006, LensTubeLength.Current - 0.012),
                              (TubeRadius - 0.006, 0.0)], 0.003, Skip=(0, 9)), 36)
    #-- front glass, recessed behind the front ring, its edge sealed into the bore wall ----------------------
    GlassRadius = TubeRadius - 0.004
    Kit.Revolve('LensTube.Glass', 'FresnelGlass', FrameAt(Beam.Place((0.0, 0.0, 0.170 + LensTubeLength.Current - 0.030)), Axis),
                RoundedLathe([(0.0, 0.0), (GlassRadius, 0.0), (GlassRadius, 0.0035), (0.0, 0.0035)], 0.0012,
                             Skip=(0, 3)), 36)
    #-- the 6.25 inch colour frame slot at the mouth: two rails and a gel frame parked in it -----------------
    SlotFrame = FrameAt(Beam.Place((0.0, 0.0, 0.170 + LensTubeLength.Current - 0.012)), Axis)
    for Sign in (-1.0, 1.0):
        Kit.Block('LensTube.SlotRail%s' % ('L' if Sign < 0 else 'R'), 'AnodizedBlack',
                  Frame(SlotFrame.Place((Sign * (TubeRadius + 0.004), 0.0, 0.0)), SlotFrame.XAxis,
                        SlotFrame.YAxis, SlotFrame.ZAxis),
                  0.010, 0.050, 0.006)
    Kit.Block('LensTube.GelFrame', 'BrushedSteel',
              Frame(SlotFrame.Place((0.0, 0.0, 0.004)), SlotFrame.XAxis, SlotFrame.YAxis, SlotFrame.ZAxis),
              2.0 * TubeRadius + 0.020, 0.046, 0.0018)
    #-- the tube clamp knob on the tube wall ---------------------------------------------------------------
    Knob(Kit, 'LensTube.ClampKnob', Beam.Place((TubeRadius + 0.006, 0.0, 0.196)), 0.0090, 0.0100,
         Beam.XAxis, 'MattPlastic', 12)

    #======================================================================================================================
    #  YOKE, PIVOT AND THE C-CLAMP ON ITS SCAFFOLD STUB
    #======================================================================================================================
    #-- the hanging yoke: two cheek plates pinned to the barrel sides at the balance point, rising to a ------
    #   bridge bar that the clamp bolt takes. The barrel is 164 mm across the shell, so the cheeks stand at
    #   y = ±0.109 and the pivot bosses are bored for the 12.4 mm pivot shafts they carry.
    BridgeTop, BridgeBottom = 2.062, 2.040
    for Sign, Name in ((-1.0, 'Left'), (1.0, 'Right')):
        TaperCollar(Kit, 'Yoke.Boss%s' % Name, (0.0, Sign * 0.080, Pivot[2]), (0.0, Sign, 0.0),
                    0.0235, 0.0190, 0.024, 'AnodizedBlack', 0.0018, 24, Bore=0.0062)
        Kit.Cylinder('Yoke.Pivot%s' % Name, 'BrushedSteel',
                     FrameAt((0.0, Sign * 0.096, Pivot[2]), (0.0, Sign, 0.0)), 0.0062, 0.018, Segments=16)
        Knob(Kit, 'Yoke.Knob%s' % Name, (0.0, Sign * 0.114, Pivot[2]), 0.0130, 0.0120,
             (0.0, Sign, 0.0), 'MattPlastic', 10)
        Kit.Block('Yoke.Cheek%s' % Name, 'AnodizedBlack',
                  FrameAt((0.0, Sign * 0.109, Pivot[2] + 0.010), (0.0, 0.0, 1.0)), 0.044, 0.010, BridgeTop - Pivot[2] + 0.010,
                  Round=0.004)
    Kit.Block('Yoke.Bridge', 'AnodizedBlack', FrameAt((0.0, 0.0, BridgeTop), Down),
              0.044, 0.228, BridgeTop - BridgeBottom, Round=0.005)
    #-- the clamp: a cast body over the scaffold tube, cheeks down both sides of it clear of the tube, and --
    #   the hanger bolt offset beside the tube (y = +44 mm) so it clears the 48.3 mm tube on its way up.
    TubeRadius = 0.02415
    TubeCentre = (0.0, 0.0, 2.100)
    TubeTop = TubeCentre[2] + TubeRadius
    Kit.Cylinder('Clamp.Tube', 'BrushedSteel', FrameAt((-0.200, 0.0, 2.100), (1.0, 0.0, 0.0)), TubeRadius, 0.400, Segments=24)
    Kit.Block('Clamp.Body', 'AnodizedBlack', FrameAt((0.0, 0.0, TubeTop + 0.026), Down), 0.054, 0.096, 0.026, Round=0.005)
    for Sign in (-1.0, 1.0):
        Kit.Block('Clamp.Cheek%s' % ('L' if Sign < 0 else 'R'), 'AnodizedBlack',
                  FrameAt((0.0, Sign * 0.032, TubeTop), Down), 0.052, 0.014, TubeTop - BridgeTop, Round=0.004)
    #-- the hanger bolt stack: bolt up from the bridge, collar above it, wing knob below — one welded piece --
    Kit.Cylinder('Clamp.Bolt', 'BrushedSteel', FrameAt((0.0, 0.050, BridgeBottom), (0.0, 0.0, 1.0)),
                 0.0075, TubeTop - BridgeBottom, Segments=16)
    Kit.Cylinder('Clamp.Collar', 'AnodizedBlack', FrameAt((0.0, 0.050, BridgeTop), (0.0, 0.0, 1.0)),
                 0.0105, 0.012, Segments=18)
    Knob(Kit, 'Clamp.WingKnob', (0.0, 0.050, BridgeBottom), 0.0110, 0.0120, (0.0, 0.0, -1.0), 'MattPlastic', 10)
    #-- safety bond: a slack steel line from the barrel, up past the yoke cheek, over the tube to the clamp --
    BondA = Beam.Place((0.058, 0.058, -0.120))
    Kit.Pipe('Clamp.SafetyBond', 'BrushedSteel',
             [BondA, (-0.160, 0.100, 1.950), (-0.160, 0.100, 2.100), (0.0, 0.050, 2.140)], 0.0022, Segments=10)
    #-- mains tail out of the rear gland, dropping to the floor and lying along it --------------------------
    PowerCable(Kit, 'Barrel.MainsTail', Beam.Place((0.024, -0.014, -0.268)), (-0.260, -0.420, 0.0050), 0.42, 0.0050)
    Kit.Pipe('Barrel.MainsTail.FloorRun', 'CableJacket',
             [(-0.260, -0.420, 0.0050), (-0.305, -0.505, 0.0050), (-0.355, -0.610, 0.0050)], 0.0050, Segments=10)

    Kit.Note('Profile.LensTube and Profile.BeamAngle drive the tube length and the front glass diameter together.')
    Kit.Weld('Barrel', 'Barrel.RearLip', 'Barrel.Fin*', 'Barrel.Cap', 'Barrel.Gland', 'Reflector.Mirror',
             'Reflector.SocketStem', 'Reflector.Socket', 'Reflector.Cone', 'Yoke.Boss*')
    Kit.Weld('LensTube', 'LensTube.Glass', 'LensTube.SlotRail*', 'LensTube.GelFrame')
    Kit.Weld('Yoke.Bridge', 'Yoke.Cheek*', 'Clamp.Bolt', 'Clamp.Collar', 'Clamp.WingKnob')
    Kit.Weld('Clamp.Body', 'Clamp.Cheek*')
    Kit.Weld('Barrel.MainsTail', 'Barrel.MainsTail.FloorRun')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                        5 · STRIP SOFTBOX 30X120 (LIGHT BOX CLASS)
#------------------------------------------------------------------------------------------------------------------------

def BuildStripSoftbox():
    """📝 The strip softbox: a 1200 x 300 mm aperture, 400 mm deep, modelled from the Aputure Light Box 30x120
       schematic — a Bowens speedring on a monoblock, six support rods pocketed into the rim, a recessed
       diffusion panel and a honeycomb grid over the mouth, hung vertical on a stand. The skin lofts from the
       round speedring mouth out to the full rectangle; the rods follow the same section table so the cage and
       the skin can never disagree about where the wall is."""
    Kit = Part(
        'StripSoftbox',
        'Strip Softbox 30x120',
        '1200 x 300 mm strip aperture · Bowens speedring · six-rod cage · recessed diffusion · honeycomb grid · stand',
        'Strip light: vertical 30x120 softbox with grid on a monoblock and stand.')

    StandHeight = Kit.Parameter('Strip.StandHeight', 1.700, 1.000, 2.800, 'floor to the tilt axis')
    StripLength = Kit.Parameter('Strip.Length', 1.200, 0.800, 1.600, 'aperture length, vertical')
    StripWidth = Kit.Parameter('Strip.Width', 0.300, 0.200, 0.450, 'aperture width, horizontal')
    StripDepth = Kit.Parameter('Strip.Depth', 0.400, 0.250, 0.650, 'speedring face to diffusion depth')

    Length, Width, Depth = StripLength.Current, StripWidth.Current, StripDepth.Current
    Axis = StandHeight.Current
    LightStand(Kit, 'Stand', (0.0, 0.0, 0.0), Axis - 0.120, 3, 0.520, 2, 0.023)

    #-- Head frame: z along the beam, x up the strip's long axis, y across it --------------------------------
    Beam = BeamFrame((0.0, 0.0, Axis), -12.0)
    Balance = 0.105
    Origin = Beam.Place((0.0, 0.0, Balance))
    Up = Normalize(Add((0.0, 0.0, 1.0), Scale(Beam.ZAxis, -Beam.ZAxis[2])))
    Head = Frame(Origin, Up, Cross(Beam.ZAxis, Up), Beam.ZAxis)

    #======================================================================================================================
    #  MONOBLOCK, SPEEDRING AND LAMP — the same Bowens nose as the parabolic box, scaled by the shared pattern
    #======================================================================================================================
    Kit.Revolve('Head.Monoblock', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, -0.210)), Head.ZAxis),
                RoundedLathe([(0.0, 0.0), (0.072, 0.0), (0.072, 0.190), (0.058, 0.206), (0.058, 0.232),
                              (0.050, 0.232), (0.050, 0.210), (0.0, 0.210)], 0.003, Skip=(0, 7)), 36)
    Fin = Kit.Revolve('Head.CoolingFinStep', 'SatinAluminium', FrameAt(Head.Place((0.0, 0.0, -0.170)), Head.ZAxis),
                      Lathe([(0.072, 0.0), (0.086, 0.0), (0.086, 0.006), (0.072, 0.006)]), 36)
    Kit.Linear(Fin, 5, Head.ZAxis, 0.018)
    Kit.Revolve('Head.Speedring', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, 0.0)), Head.ZAxis),
                Lathe([(0.0584, 0.0), (0.108, 0.0), (0.108, 0.026), (0.0584, 0.026)]), 40)
    for Step in range(4):                                   # Bowens ears at the four diagonals
        Turn = math.pi / 4.0 + Step * math.pi / 2.0
        Outward = Normalize(Add(Scale(Head.XAxis, math.cos(Turn)), Scale(Head.YAxis, math.sin(Turn))))
        Inward = tuple(-Value for Value in Outward)
        Sleeve(Kit, 'Head.SpeedringBoss%d' % (Step + 1),
               Head.Place((0.106 * math.cos(Turn), 0.106 * math.sin(Turn), 0.006)), Outward,
               0.0040, 0.0085, 0.016, 'AnodizedBlack')
        ThumbScrew(Kit, 'Head.SpeedringScrew%d' % (Step + 1),
                   Head.Place((0.132 * math.cos(Turn), 0.132 * math.sin(Turn), 0.006)), Inward, 0.0085)
    Kit.Revolve('Head.Lamp', 'LampEmissive', FrameAt(Head.Place((0.0, 0.0, 0.004)), Head.ZAxis),
                Lathe([(0.0, 0.0), (0.049, 0.0), (0.049, 0.012), (0.042, 0.018), (0.0, 0.020)]), 32)

    #======================================================================================================================
    #  SKIN — a loft from the round speedring mouth out to the full rectangle, front face recessed for the rim
    #======================================================================================================================
    Throat = 0.026
    SkinDepth = Depth - 0.014                              # the diffusion sits 14 mm behind the rim's front face
    Sections = [
        (CircleLoop(0.100), 0.00),
        (RoundedRectangle(0.340, 0.270, 0.100), 0.08),
        (RoundedRectangle(0.66 * Length, 0.84 * Width, 0.055), 0.30),
        (RoundedRectangle(0.88 * Length, 0.96 * Width, 0.040), 0.60),
        (RoundedRectangle(0.98 * Length, 0.995 * Width, 0.032), 0.85),
        (RoundedRectangle(Length, Width, 0.030), 1.00)]
    Kit.Loft('Box.Skin', 'BlackFabric', Frame(Head.Origin, Head.XAxis, Head.YAxis, Head.ZAxis),
             [(Loop, Throat + Fraction * SkinDepth) for Loop, Fraction in Sections], ArcSegments=6)

    #-- half-extents of the skin wall along the same section table, for the rod cage --------------------------
    HalfTable = [(0.00, 0.100, 0.100, 0.100), (0.08, 0.170, 0.135, 0.100), (0.30, 0.33 * Length, 0.42 * Width, 0.055),
                 (0.60, 0.44 * Length, 0.48 * Width, 0.040), (0.85, 0.49 * Length, 0.4975 * Width, 0.032),
                 (1.00, 0.5 * Length, 0.5 * Width, 0.030)]

    def HalfExtents(Fraction):
        for Index in range(len(HalfTable) - 1):
            F0, HX0, HY0, CR0 = HalfTable[Index]
            F1, HX1, HY1, CR1 = HalfTable[Index + 1]
            if F0 <= Fraction <= F1:
                Blend = (Fraction - F0) / (F1 - F0)
                return (HX0 + (HX1 - HX0) * Blend, HY0 + (HY1 - HY0) * Blend, CR0 + (CR1 - CR0) * Blend)
        return (HalfTable[-1][1], HalfTable[-1][2], HalfTable[-1][3])

    def SkinPoint(Fraction, SX, SY):
        """The point where the ray toward (SX, SY) leaves the rounded-rectangle skin at `Fraction`."""
        HX, HY, CR = HalfExtents(Fraction)
        DX, DY = SX, SY
        Norm = math.hypot(DX, DY)
        DX, DY = DX / Norm, DY / Norm
        if abs(DY) > 1.0e-9 and abs(DX * HY / DY) <= HX - CR:
            return (DX * HY / DY, HY if DY > 0 else -HY)
        if abs(DX) > 1.0e-9 and abs(DY * HX / DX) <= HY - CR:
            return ((HX if DX > 0 else -HX), DY * HX / DX)
        CX, CY = (HX - CR) if DX > 0 else -(HX - CR), (HY - CR) if DY > 0 else -(HY - CR)
        Along = DX * CX + DY * CY
        Step = Along + math.sqrt(max(CR * CR - (CX * CX + CY * CY) + Along * Along, 0.0))
        return (DX * Step, DY * Step)

    #-- rim bars around the mouth and the diffusion panel recessed between them --------------------------------
    RimFront = Throat + Depth + 0.024
    for Sign in (-1.0, 1.0):
        Kit.Block('Box.RimSide%s' % ('L' if Sign < 0 else 'R'), 'AnodizedBlack',
                  Frame(Head.Place((0.0, Sign * (0.5 * Width - 0.011), Throat + SkinDepth)),
                        Head.XAxis, Head.YAxis, Head.ZAxis),
                  Length - 0.020, 0.022, Depth - SkinDepth + 0.024)
        Kit.Block('Box.RimEnd%s' % ('B' if Sign < 0 else 'T'), 'AnodizedBlack',
                  Frame(Head.Place((Sign * (0.5 * Length - 0.011), 0.0, Throat + SkinDepth)),
                        Head.XAxis, Head.YAxis, Head.ZAxis),
                  0.022, Width, Depth - SkinDepth + 0.024)
    Kit.Block('Box.Diffusion', 'DiffusionCloth',
              Frame(Head.Place((0.0, 0.0, Throat + SkinDepth)), Head.XAxis, Head.YAxis, Head.ZAxis),
              Length - 0.044, Width - 0.044, 0.0024)

    #-- support rods: four corners and the two long-side midpoints, pocketed into the rim ----------------------
    RodSpots = [('CornerPB', 1.0, 1.0), ('CornerNB', -1.0, 1.0), ('CornerPT', 1.0, -1.0), ('CornerNT', -1.0, -1.0),
                ('MidL', 0.0, 1.0), ('MidR', 0.0, -1.0)]
    for Name, SX, SY in RodSpots:
        #-- corner rods socket at the diagonals, mid rods on the axes --------------------------------------
        if SX != 0.0 and SY != 0.0:
            Rail = [Head.Place((SX * 0.068, SY * 0.068, 0.012))]
        elif SX == 0.0:
            Rail = [Head.Place((0.0, SY * 0.096, 0.012))]
        for Fraction in (0.08, 0.18, 0.30, 0.45, 0.60, 0.75, 0.85):
            PX, PY = SkinPoint(Fraction, SX, SY)
            Norm = math.hypot(SX, SY)
            Rail.append(Head.Place((PX + 0.007 * SX / Norm, PY + 0.007 * SY / Norm,
                                    Throat + Fraction * SkinDepth)))
        #-- the pocket block the rod tip lands in, tangent to the rim side bar's outer face ------------------
        HX, HY, CR = HalfExtents(1.00)
        PocketX = SX * (HX - CR + CR * 0.7071) if SX != 0.0 else 0.0
        PocketY = SY * (HY + 0.006)
        Rail.append(Head.Place((PocketX, PocketY, Throat + SkinDepth - 0.002)))
        Kit.Pipe('Box.Rod%s' % Name, 'BrushedSteel', Rail, 0.0042, 8)
        Kit.Block('Box.RodPocket%s' % Name, 'AnodizedBlack',
                  Frame(Head.Place((PocketX, PocketY, Throat + SkinDepth - 0.016)),
                        Head.XAxis, Head.YAxis, Head.ZAxis),
                  0.018, 0.012, 0.028)

    #-- honeycomb grid: a frame on the rim face, egg-crate blades inside it -----------------------------------
    GridFront = RimFront + 0.030
    for Sign in (-1.0, 1.0):
        Kit.Block('Grid.RailSide%s' % ('L' if Sign < 0 else 'R'), 'AnodizedBlack',
                  Frame(Head.Place((0.0, Sign * (0.5 * Width - 0.016), RimFront)), Head.XAxis, Head.YAxis, Head.ZAxis),
                  Length - 0.020, 0.012, 0.030)
        Kit.Block('Grid.RailEnd%s' % ('B' if Sign < 0 else 'T'), 'AnodizedBlack',
                  Frame(Head.Place((Sign * (0.5 * Length - 0.016), 0.0, RimFront)), Head.XAxis, Head.YAxis, Head.ZAxis),
                  0.012, Width - 0.020, 0.030)
    BladePitch = 0.028
    AlongWidth = Kit.Block('Grid.BladeLong', 'BlackFabric',
                           Frame(Head.Place((0.0, -0.5 * Width + 0.034, RimFront)), Head.XAxis, Head.YAxis, Head.ZAxis),
                           Length - 0.020, 0.0016, 0.028)
    Kit.Linear(AlongWidth, max(2, int((Width - 0.056) / BladePitch) + 1), Head.YAxis, BladePitch)
    AlongLength = Kit.Block('Grid.BladeCross', 'BlackFabric',
                            Frame(Head.Place((-0.5 * Length + 0.034, 0.0, RimFront)), Head.XAxis, Head.YAxis, Head.ZAxis),
                            0.0016, Width - 0.020, 0.028)
    Kit.Linear(AlongLength, max(2, int((Length - 0.056) / BladePitch) + 1), Head.XAxis, BladePitch)

    #-- yoke, trunnions, controls and mains tail ---------------------------------------------------------------
    Yoke(Kit, 'Yoke', (0.0, 0.0, Axis), 0.230, 0.112, 'AnodizedBlack', 0.010, 0.034, Trunnion=0.0196)
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Kit.Cylinder('Head.Trunnion%s' % Side, 'BrushedSteel',
                     FrameAt((0.0, Sign * 0.064, Axis), (0.0, Sign, 0.0)), 0.019, 0.0505, Segments=20)
    KnobAxis = Normalize(Add(Scale(Head.XAxis, -0.667), Scale(Head.YAxis, -0.746)))
    KnobSpot = Add(Head.Place((-0.048, -0.0537, -0.052)), Scale(KnobAxis, 0.007))
    Knob(Kit, 'Head.DimmerKnob', KnobSpot, 0.020, 0.016, KnobAxis, 'AnodizedBlack', 10, Stem=0.008)
    Kit.Block('Head.Display', 'ScreenPanel',
              FrameAt(Head.Place((0.0, -0.072, -0.052)), tuple(-Value for Value in Head.YAxis), Head.ZAxis),
              0.052, 0.026, 0.003)
    Kit.Cylinder('Head.Gland', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, -0.226)), Head.ZAxis),
                 0.0110, 0.016, Inner=0.0075, Segments=18)
    Kit.Pipe('Head.MainsTailStub', 'CableJacket',
             [Head.Place((0.0, 0.0, -0.224)), Head.Place((0.0, 0.0, -0.260))], 0.0068, Segments=10)
    PowerCable(Kit, 'Head.MainsTail', Head.Place((0.0, 0.0, -0.258)), (-0.260, -0.300, 0.010), 0.24, 0.0068)
    Kit.Weld('Head.MainsTailStub', 'Head.MainsTail')

    Kit.Note('Strip.Length, Strip.Width and Strip.Depth drive the skin loft, the rod cage and the grid together.')
    Kit.Weld('Box.Skin', 'Box.RimSide*', 'Box.RimEnd*')                          # sewn box with its rim
    Kit.Weld('Head.Speedring', 'Head.SpeedringBoss*', 'Box.Rod*', 'Box.RodPocket*')
    Kit.Weld('Head.Monoblock', 'Head.CoolingFinStep', 'Head.Trunnion*', 'Head.Gland', 'Head.DimmerKnob.Stem')
    Kit.Weld('Grid.RailSide*', 'Grid.RailEnd*', 'Grid.BladeLong', 'Grid.BladeCross')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                        6 · COB LED MONOLIGHT WITH FRESNEL 2X SPOT ATTACHMENT
#------------------------------------------------------------------------------------------------------------------------

def BuildCobMonolightFresnel():
    """📝 The COB spot: a Bowens-mount LED monoblock in the LS 120d class wearing its Fresnel 2X spot attachment,
       modelled from the Aputure schematics — 152 mm front lens, dual-lens design, 12 to 40 degree variable beam.
       The attachment's front barrel telescopes over the rear barrel as the focus ring turns (Fresnel.Focus), the
       COB emitter sits exposed in the Bowens throat behind the rear convex lens, and the body carries a bail
       handle, a spoked rear fan grille, side vents and its dimmer knob on the back panel. Hung in a yoke on a
       stand like every other head in the kit."""
    Kit = Part(
        'CobMonolightFresnel',
        'COB Monolight with Fresnel 2X',
        'COB LED monoblock · Bowens mount · Fresnel 2X spot attachment · telescoping focus · yoke · stand',
        'Spot light: COB monolight body with Fresnel 2X attachment, yoke and stand.')

    StandHeight = Kit.Parameter('Cob.StandHeight', 1.750, 1.000, 2.800, 'floor to the tilt axis')
    Elevation = Kit.Parameter('Cob.Elevation', -15.0, -45.0, 20.0, 'beam tilt below horizontal (degrees)')
    Focus = Kit.Parameter('Fresnel.Focus', 0.5, 0.0, 1.0, 'fresnel focus travel: 0 flood, 1 spot (front barrel extension)')

    Axis = StandHeight.Current
    Drop = 0.150
    LightStand(Kit, 'Stand', (0.0, 0.0, 0.0), Axis - Drop, 3, 0.480, 2, 0.022)

    Beam = BeamFrame((0.0, 0.0, Axis), Elevation.Current)
    Head = Frame(Beam.Place((0.0, 0.0, 0.015)), tuple(-Value for Value in Beam.YAxis), Beam.XAxis, Beam.ZAxis)
    Ext = Focus.Current * 0.040

    #======================================================================================================================
    #  BODY — the monoblock shell, lofted from its rear panel to the Bowens face
    #======================================================================================================================
    Kit.Loft('Body.Shell', 'AnodizedBlack', Head, [
        (RoundedRectangle(0.170, 0.190, 0.013), -0.110),
        (RoundedRectangle(0.190, 0.210, 0.018), -0.102),
        (RoundedRectangle(0.190, 0.210, 0.018), -0.040),
        (RoundedRectangle(0.185, 0.205, 0.017), 0.045),
        (RoundedRectangle(0.170, 0.190, 0.014), 0.075),
        (RoundedRectangle(0.152, 0.172, 0.012), 0.090)], ArcSegments=6)
    #-- side vents: five louvre slots standing tangent on each flank ------------------------------------------
    for Sign, Name in ((-1.0, 'L'), (1.0, 'R')):
        for Index in range(5):
            VentZ = -0.055 + 0.024 * Index
            HalfWidth = 0.095 if VentZ <= -0.040 else 0.095 - 0.0025 * (VentZ + 0.040) / 0.085
            Kit.Block('Body.Vent%s%d' % (Name, Index), 'MattPlastic',
                      Frame(Head.Place((Sign * (HalfWidth + 0.0015), 0.060, VentZ)),
                            Head.XAxis, Head.YAxis, Head.ZAxis),
                      0.003, 0.075, 0.010)
        #-- trunnion boss bored for the yoke pivot, rooted in the shell flank --------------------------------
        Kit.Cylinder('Body.Trunnion%s' % Name, 'AnodizedBlack',
                     FrameAt(Head.Place((Sign * 0.086, 0.0, -0.015)), Head.XAxis if Sign > 0 else tuple(-V for V in Head.XAxis)),
                     0.0210, 0.024, Inner=0.0192, Segments=22)
    #-- bail handle over the top, pivoting in bosses on both flanks -------------------------------------------
    for Sign, Name in ((-1.0, 'L'), (1.0, 'R')):
        Kit.Cylinder('Body.HandleBoss%s' % Name, 'AnodizedBlack',
                     FrameAt(Head.Place((Sign * 0.093, 0.085, -0.010)), Head.XAxis if Sign > 0 else tuple(-V for V in Head.XAxis)),
                     0.0160, 0.022, Segments=20)
    Kit.Pipe('Body.Handle', 'MattPlastic', [
        Head.Place((-0.104, 0.085, -0.010)), Head.Place((-0.108, 0.145, -0.010)),
        Head.Place((-0.065, 0.168, -0.010)), Head.Place((0.065, 0.168, -0.010)),
        Head.Place((0.108, 0.145, -0.010)), Head.Place((0.104, 0.085, -0.010))], 0.0110, Segments=12)

    #-- rear panel: spoked fan grille, LCD, dimmer knob and the power gland -----------------------------------
    Kit.Cylinder('Body.FanRing', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.010, -0.116)), Head.ZAxis),
                 0.0520, 0.006, Inner=0.0440, Segments=28)
    Kit.Cylinder('Body.FanHub', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.010, -0.116)), Head.ZAxis),
                 0.0160, 0.006, Segments=20)
    Spoke = Kit.Block('Body.FanSpoke', 'AnodizedBlack',
                      Frame(Head.Place((0.028, 0.010, -0.116)), Head.XAxis, Head.YAxis, Head.ZAxis),
                      0.040, 0.006, 0.004)
    Kit.Radial(Spoke, 8, Head.Place((0.0, 0.010, -0.116)), Head.ZAxis)
    Kit.Block('Body.Lcd', 'ScreenPanel',
              Frame(Head.Place((0.0, 0.082, -0.114)), Head.XAxis, Head.YAxis, Head.ZAxis),
              0.070, 0.034, 0.004)
    Knob(Kit, 'Body.Dimmer', Head.Place((0.055, -0.075, -0.116)), 0.016, 0.014,
         tuple(-Value for Value in Head.ZAxis), 'AnodizedBlack', 10, Stem=0.006)
    Kit.Cylinder('Body.Gland', 'AnodizedBlack', FrameAt(Head.Place((-0.055, -0.075, -0.118)), Head.ZAxis),
                 0.0110, 0.016, Inner=0.0075, Segments=18)
    Kit.Pipe('Body.MainsStub', 'CableJacket',
             [Head.Place((-0.055, -0.075, -0.116)), Head.Place((-0.055, -0.075, -0.150))], 0.0062, Segments=10)
    PowerCable(Kit, 'Body.MainsTail', Head.Place((-0.055, -0.075, -0.148)), (-0.320, -0.380, 0.010), 0.30, 0.0062)
    Kit.Weld('Body.MainsStub', 'Body.MainsTail')

    #======================================================================================================================
    #  BOWENS THROAT AND THE COB EMITTER
    #======================================================================================================================
    Kit.Revolve('Bowens.Ring', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, 0.090)), Head.ZAxis),
                RoundedLathe([(0.052, 0.0), (0.068, 0.0), (0.068, 0.016), (0.064, 0.020), (0.052, 0.020),
                              (0.052, 0.0)], 0.0015), 36)
    for Index, Bearing in enumerate((90.0, 210.0, 330.0)):        # the three bayonet lugs inside the bore
        Yaw = math.radians(Bearing)
        Kit.Block('Bowens.Lug%d' % Index, 'BrushedSteel',
                  Frame(Head.Place((0.055 * math.cos(Yaw), 0.055 * math.sin(Yaw), 0.098)),
                        Head.XAxis, Head.YAxis, Head.ZAxis),
                  0.012, 0.010, 0.005)
    Kit.Cylinder('Body.CobDisc', 'LampCeramic', FrameAt(Head.Place((0.0, 0.0, 0.090)), Head.ZAxis),
                 0.0310, 0.006, Segments=28)
    Kit.Cylinder('Body.Emitter', 'LampEmissive', FrameAt(Head.Place((0.0, 0.0, 0.096)), Head.ZAxis),
                 0.0170, 0.003, Segments=24)

    #======================================================================================================================
    #  FRESNEL 2X ATTACHMENT — rear barrel fixed, front barrel telescoping with the focus
    #======================================================================================================================
    Kit.Revolve('Fresnel.RearBarrel', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, 0.104)), Head.ZAxis),
                RoundedLathe([(0.060, 0.0), (0.086, 0.0), (0.086, 0.096), (0.079, 0.104), (0.079, 0.156),
                              (0.060, 0.156), (0.060, 0.0)], 0.002), 40)
    Kit.Revolve('Fresnel.RearLens', 'FresnelGlass', FrameAt(Head.Place((0.0, 0.0, 0.140)), Head.ZAxis),
                RoundedLathe([(0.0, 0.0), (0.0605, 0.0), (0.0605, 0.004), (0.030, 0.010), (0.0, 0.012)], 0.002,
                             Skip=(0, 4)), 36)
    Kit.Revolve('Fresnel.FrontTube', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, 0.210 + Ext)), Head.ZAxis),
                RoundedLathe([(0.0805, 0.0), (0.088, 0.0), (0.088, 0.075), (0.090, 0.078), (0.090, 0.085),
                              (0.078, 0.085), (0.078, 0.078), (0.0805, 0.070), (0.0805, 0.0)], 0.002), 40)
    Kit.Revolve('Fresnel.FrontGlass', 'FresnelGlass', FrameAt(Head.Place((0.0, 0.0, 0.210 + Ext + 0.068)), Head.ZAxis),
                RoundedLathe([(0.0, 0.0), (0.081, 0.0), (0.081, 0.003), (0.040, 0.006), (0.0, 0.007)], 0.0015,
                             Skip=(0, 4)), 40)
    Knurl(Kit, 'Fresnel.Grip', Head.Place((0.0, 0.0, 0.225 + Ext)), Head.ZAxis, 0.0920, 0.030, 36, 0.0022,
          'AnodizedBlack', Bore=0.088)

    #-- yoke and trunnion pivots --------------------------------------------------------------------------------
    Yoke(Kit, 'Yoke', (0.0, 0.0, Axis), 0.230, Drop, 'AnodizedBlack', 0.010, 0.034, Trunnion=0.0196)
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Kit.Cylinder('Body.Pivot%s' % Side, 'BrushedSteel',
                     FrameAt((0.0, Sign * 0.095, Axis), (0.0, Sign, 0.0)), 0.0190, 0.020, Segments=20)

    Kit.Note('Fresnel.Focus drives the front barrel, its knurled grip and the front glass together.')
    Kit.Weld('Body.Shell', 'Body.Trunnion*', 'Body.HandleBoss*', 'Body.Handle', 'Body.Vent*',
             'Body.FanRing', 'Body.FanHub', 'Body.FanSpoke', 'Body.Gland', 'Body.Dimmer.Stem')
    Kit.Weld('Bowens.Ring', 'Bowens.Lug*', 'Body.CobDisc', 'Body.Emitter', 'Fresnel.RearBarrel', 'Fresnel.RearLens')
    Kit.Weld('Fresnel.FrontTube', 'Fresnel.FrontGlass', 'Fresnel.Grip.Band', 'Fresnel.Grip.Ridge')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                        7 · TWIN-HEAD LED WORK LIGHT ON TELESCOPIC TRIPOD
#------------------------------------------------------------------------------------------------------------------------

def BuildTwinHeadWorkLight():
    """📝 The site work light: twin LED heads on a telescopic tripod column, modelled from the Defender /
       Garrison class schematics (twin 20 W heads, 0.86 to 1.75 m on the column, roughly 800 mm footprint).
       Each die-cast head pivots between cheek plates on the crossbar with a through-bolt and knob, its front
       lens is a frosted panel in a bezel, and its back carries seven heatsink fins. The column telescopes out
       of its outer tube under a clamp collar, and the three legs brace back to a sliding collar on the outer
       tube, so the whole stand folds flat like the real thing — minus the folding, which is rig, not geometry."""
    Kit = Part(
        'TwinHeadWorkLight',
        'Twin-Head LED Work Light',
        'Twin LED heads · heatsink fins · crossbar cheek pivots · telescopic column · braced tripod legs',
        'Work light: twin LED heads on a telescopic tripod stand.')

    Height = Kit.Parameter('WorkLight.Height', 1.550, 0.850, 1.800, 'floor to the crossbar centreline')
    CZ = Height.Current
    CrossHalf = 0.460

    #======================================================================================================================
    #  COLUMN — outer tube, clamp collar, telescoping inner tube and the crossbar mount block
    #======================================================================================================================
    OuterTop = CZ - 0.320
    Kit.Cylinder('Column.Outer', 'AnodizedBlack', FloorFrame((0.0, 0.0, 0.440)), 0.0210, OuterTop - 0.440, Inner=0.0170, Segments=24)
    Kit.Cylinder('Column.Collar', 'AnodizedBlack', FloorFrame((0.0, 0.0, OuterTop - 0.020)), 0.0270, 0.045,
                 Inner=0.0213, Segments=24)
    Knob(Kit, 'Column.ClampKnob', (0.027, 0.0, OuterTop + 0.002), 0.0130, 0.0120, (1.0, 0.0, 0.0), 'MattPlastic', 10)
    Kit.Cylinder('Column.Inner', 'BrushedSteel', FloorFrame((0.0, 0.0, OuterTop - 0.100)), 0.0165, CZ - 0.050 - OuterTop + 0.100,
                 Segments=20)
    Kit.Block('Column.MountBlock', 'AnodizedBlack', FloorFrame((0.0, 0.0, CZ - 0.074)), 0.070, 0.070, 0.060, Round=0.006)
    Kit.Cylinder('Column.Crossbar', 'BrushedSteel', FrameAt((0.0, -CrossHalf, CZ), (0.0, 1.0, 0.0)),
                 0.0140, 2.0 * CrossHalf, Segments=20)
    for Sign in (-1.0, 1.0):                                  # crossbar end caps
        Kit.Cylinder('Column.EndCap%s' % ('L' if Sign < 0 else 'R'), 'MattPlastic',
                     FrameAt((0.0, Sign * CrossHalf, CZ), (0.0, Sign, 0.0)), 0.0155, 0.010, Segments=16)

    #======================================================================================================================
    #  TRIPOD — hub, three legs rooted into it, feet, and braces back to a sliding collar
    #======================================================================================================================
    Kit.Cylinder('Stand.Hub', 'AnodizedBlack', FloorFrame((0.0, 0.0, 0.400)), 0.0340, 0.090, Inner=0.0215, Segments=24)
    Kit.Cylinder('Stand.BraceCollar', 'AnodizedBlack', FloorFrame((0.0, 0.0, 0.330)), 0.0300, 0.025,
                 Inner=0.0213, Segments=24)
    for Index in range(3):
        Yaw = math.radians(90.0 + 120.0 * Index)
        Out = (math.cos(Yaw), math.sin(Yaw))
        Top = (0.012 * Out[0], 0.012 * Out[1], 0.455)
        Foot = (0.440 * Out[0], 0.440 * Out[1], 0.015)
        Direction = Normalize((Foot[0] - Top[0], Foot[1] - Top[1], Foot[2] - Top[2]))
        Length = math.sqrt((Foot[0] - Top[0]) ** 2 + (Foot[1] - Top[1]) ** 2 + (Foot[2] - Top[2]) ** 2)
        Kit.Cylinder('Stand.Leg%d' % Index, 'AnodizedBlack', FrameAt(Top, Direction), 0.0155, Length, Segments=18)
        Kit.Cylinder('Stand.Foot%d' % Index, 'AnodizedBlack', FloorFrame((Foot[0], Foot[1], 0.005)), 0.0300, 0.010, Segments=20)
        Kit.Cylinder('Stand.Pad%d' % Index, 'GripRubber', FloorFrame((Foot[0], Foot[1], 0.0)), 0.0320, 0.006, Segments=20)
        #-- brace from the sliding collar to the leg's mid point, ending on both surfaces --------------------
        BraceStart = (0.0305 * Out[0], 0.0305 * Out[1], 0.345)
        LegMid = (Top[0] + 0.55 * (Foot[0] - Top[0]), Top[1] + 0.55 * (Foot[1] - Top[1]),
                  Top[2] + 0.55 * (Foot[2] - Top[2]))
        BraceDir = Normalize((LegMid[0] - BraceStart[0], LegMid[1] - BraceStart[1], LegMid[2] - BraceStart[2]))
        BraceLen = math.sqrt(sum((LegMid[Axis] - BraceStart[Axis]) ** 2 for Axis in range(3))) - 0.012
        Kit.Cylinder('Stand.Brace%d' % Index, 'BrushedSteel', FrameAt(BraceStart, BraceDir), 0.0060, BraceLen, Segments=12)

    #======================================================================================================================
    #  HEADS — twin die-cast lamps pivoting between cheek plates on the crossbar
    #======================================================================================================================
    for Side, Sign, YawDeg in (('Left', 1.0, 12.0), ('Right', -1.0, -12.0)):
        CentreY = Sign * 0.270
        Pivot = (0.020, CentreY, CZ + 0.045)
        #-- cheek plates rising from the crossbar to the pivot, the through-bolt and its two knobs --------------
        for PlateSign, PlateName in ((-1.0, 'In'), (1.0, 'Out')):
            PlateY = CentreY + Sign * PlateSign * 0.168
            Kit.Block('Mount.Plate%s%s' % (Side, PlateName), 'AnodizedBlack',
                      FloorFrame((0.020, PlateY, CZ - 0.010)), 0.100, 0.008, 0.075)
        for StubSign, StubName in ((-1.0, 'In'), (1.0, 'Out')):
            Kit.Cylinder('Mount.Bolt%s%s' % (Side, StubName), 'BrushedSteel',
                         FrameAt((0.020, CentreY + Sign * StubSign * 0.190, CZ + 0.045),
                                 (0.0, -Sign * StubSign, 0.0)), 0.0090, 0.036, Segments=16)
        for KnobSign, KnobName in ((-1.0, 'In'), (1.0, 'Out')):
            Knob(Kit, 'Mount.Knob%s%s' % (Side, KnobName), (0.020, CentreY + Sign * KnobSign * 0.190, CZ + 0.045),
                 0.0160, 0.0140, (0.0, Sign * KnobSign, 0.0), 'MattPlastic', 10)
        #-- the head itself, pitched down and yawed out, pivoting at its lower rear ---------------------------
        Pitch = math.radians(-18.0)
        Yaw = math.radians(YawDeg)
        Direction = (math.cos(Pitch) * math.cos(Yaw), math.cos(Pitch) * math.sin(Yaw), math.sin(Pitch))
        Head = FrameAt(Pivot, Direction, (0.0, 0.0, 1.0))
        HousingFrame = Frame(Head.Place((0.055, 0.0, -0.012)), Head.XAxis, Head.YAxis, Head.ZAxis)
        Kit.Loft('Head%s.Housing' % Side, 'AnodizedBlack', HousingFrame, [
            (RoundedRectangle(0.135, 0.290, 0.014), -0.0325),
            (RoundedRectangle(0.145, 0.300, 0.016), -0.026),
            (RoundedRectangle(0.145, 0.300, 0.016), 0.020),
            (RoundedRectangle(0.138, 0.292, 0.014), 0.0325)], ArcSegments=6)
        Kit.Profile('Head%s.Panel' % Side, 'LampEmissive',
                    Frame(Head.Place((0.055, 0.0, 0.0205)), Head.XAxis, Head.YAxis, Head.ZAxis),
                    RoundedRectangle(0.122, 0.276, 0.010), 0.004)
        Kit.Profile('Head%s.Bezel' % Side, 'MattPlastic',
                    Frame(Head.Place((0.055, 0.0, 0.0205)), Head.XAxis, Head.YAxis, Head.ZAxis),
                    RoundedRectangle(0.145, 0.300, 0.016), 0.007,
                    Inner=RoundedRectangle(0.122, 0.276, 0.010))
        for FinIndex in range(7):                              # heatsink fins across the back
            Kit.Block('Head%s.Fin%d' % (Side, FinIndex), 'AnodizedBlack',
                      Frame(Head.Place((0.055, -0.120 + 0.040 * FinIndex, -0.0625)),
                            Head.XAxis, Head.YAxis, Head.ZAxis),
                      0.115, 0.004, 0.018)
        for BossSign, BossName in ((-1.0, 'In'), (1.0, 'Out')):   # pivot bosses bored for the through-bolt
            BossSpot = Add(Head.Place((0.0, 0.0, 0.0)), (0.0, Sign * BossSign * 0.150, 0.0))
            Kit.Cylinder('Head%s.Boss%s' % (Side, BossName), 'AnodizedBlack',
                         FrameAt(BossSpot, (0.0, Sign * BossSign, 0.0)), 0.0170, 0.014,
                         Inner=0.0095, Segments=20)
        #-- cable gland, stub and mains tail out of the back of the head ---------------------------------------
        Kit.Cylinder('Head%s.Gland' % Side, 'AnodizedBlack',
                     FrameAt(Head.Place((0.0, 0.060, -0.052)), Head.ZAxis), 0.0100, 0.014,
                     Inner=0.0075, Segments=16)
        Kit.Pipe('Head%s.Stub' % Side, 'CableJacket',
                 [Head.Place((0.0, 0.060, -0.050)), Head.Place((0.0, 0.060, -0.078))], 0.0062, Segments=10)
        PowerCable(Kit, 'Head%s.MainsTail' % Side, Head.Place((0.0, 0.060, -0.076)),
                   (0.18 * Sign, -0.34, 0.008), 0.34, 0.0062)
        Kit.Weld('Head%s.Stub' % Side, 'Head%s.MainsTail' % Side)
        Kit.Weld('Head%s.Housing' % Side, 'Head%s.Bezel' % Side, 'Head%s.Fin*' % Side,
                 'Head%s.Boss*' % Side, 'Head%s.Gland' % Side)

    Kit.Note('WorkLight.Height drives the telescoping inner column and the crossbar together.')
    Kit.Weld('Column.MountBlock', 'Column.Inner', 'Column.Crossbar', 'Column.EndCap*',
             'Mount.Plate*', 'Mount.Bolt*')
    Kit.Weld('Stand.Hub', 'Column.Outer', 'Stand.Leg*', 'Stand.Foot*', 'Stand.Pad*', 'Stand.Brace*')
    return Kit
