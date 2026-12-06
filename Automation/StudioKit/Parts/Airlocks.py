#==========================================================================================================================================
#                                                           AIRLOCKS.PY
#==========================================================================================================================================
# 🧩 Ten hydraulic doors: dog-ring airlocks, irises, blast doors, shutters, vault gear and hatches.
#
#    A door is the one machine in this kit that is mostly hole. Everything that makes it read — the ring
#    flange, the dogs, the cleats they slide under, the rams, the guide rollers, the seal — is detail round
#    an opening, so these parts are drawn mechanism first and panel second. The leaf is the last thing
#    added and the first thing the eye forgives.
#
#    Three rules hold across all ten.
#
#    A door has to STAND. The kit's floor contract is min z = 0, and a door frame is a hole in a wall that
#    is not here, so every one of these carries its own feet: a bolted base pad, a knee back to the frame
#    and nothing else touching the floor. That is also why the frames are built as free-standing portals
#    and rings rather than as slabs of bulkhead — the part is the door, not the ship.
#
#    A door that moves has to stay ATTACHED. A leaf hung on rollers keeps its rollers on the rail at every
#    pose; a leaf on a hinge keeps its knuckles interleaved; a dog slides inside a guide that is part of
#    the leaf it is bolted to. The auditor walks every clip, and a leaf that touches only the thing it
#    seals against comes away as an island the moment it opens.
#
#    And the mechanism is STEEL while the leaf is PAINT. Rams, dogs, linkages, flanges and rollers are
#    machined alloy, graphite and chrome; the leaf panels, the striping and the lamp strips carry the
#    colour. That split is what makes a 2 m door read as engineering rather than as a slab.
#
#    The ten doors share one sci-fi skin, redrawn from ship-bulkhead and film-prop language the
#    industrial originals lacked: octagonal and stepped portal frames in graphite, segmented
#    off-white leaves with dark seams, emissive strips in the frame mouths and glass portholes
#    standing proud of their bezels. The mechanisms underneath — dogs, rams, screws, racks — are
#    untouched: the redesign is the hull, not the engine.

import math

from Assembly import Part, RoundedRectangle, TorusProfile
from Geometry import (Add, CircleLoop, Cross, Distance, FloorFrame, FrameAt, Normalize, PolygonLoop,
                      Scale, Subtract)
from Parts.Common import Gusset, Knee, Knurl, Lathe, Outline
from Parts.Cranes import Chevrons, Plate
from Parts.Robots import Barrel, BoltRing, Conduit, Shaft, Slab, Spindle

#-----------------------------------------------------------------------------------------------------------------------
#                                                   FINISHES AND FITS
#-----------------------------------------------------------------------------------------------------------------------

Slip = 0.0004        # the clearance a bored or sliding fit actually has
Steel = 'MachinedAlloy'
Dark = 'RobotGraphite'
Rod = 'PolishedChrome'
Gasket = 'MattPlastic'
Lamp = 'LampEmissive'
Glass = 'SensorGlass'
Glow = 'PortalCyan'        # the cold emissive every portal strip and ring is lit with


#-----------------------------------------------------------------------------------------------------------------------
#                                                  HYDRAULICS AND HARDWARE
#-----------------------------------------------------------------------------------------------------------------------


def Thruster(Kit, Caption, Mount, Way, Reach, Back, Forward, RodLink, Case=0.058, Bore=0.032,
             Material=Steel):
    """📝 A straight-line hydraulic ram: the case on whichever link is open now, the rod on `RodLink`.

       Every door here is pushed by one of these, and the thing that makes a ram a ram rather than two
       chrome sticks is that the rod is never out of the case. `Back` and `Forward` are how far the rod
       travels either way from the pose it is drawn in, and the case is sized so that at the far end of
       both the rod still has 100 mm inside the gland and 20 mm of clearance to the blind end. Both are
       asserted here, because the pose this is authored in is the one pose where a bad ram looks right.

       `Reach` is the distance from `Mount` to where the rod's far end lands at rest."""
    Unit = Normalize(Way)
    Inset = Back + 0.030
    Barrel_ = min(Reach - 0.060, max(Back + Forward + 0.150, 0.52 * Reach))
    assert Barrel_ >= Back + Forward + 0.130, (
        '%s: %.0f mm of travel will not fit a case that is only %.0f mm long'
        % (Caption, (Back + Forward) * 1000.0, Barrel_ * 1000.0))
    assert Reach > Barrel_ + 0.050, '%s: the rod has nothing showing at rest' % Caption
    Kit.Cylinder('%s.Case' % Caption, Material, Spindle(Mount, Unit), Case, Barrel_,
                 Inner=Bore + Slip, Segments=18)
    #-- The gland butts the case rather than swallowing it: two skins sharing a plane is a joint the
    #   pair test can read, where a collar that merely encloses a tube is not.
    Barrel(Kit, '%s.Gland' % Caption, 'BrushedSteel', Add(Mount, Scale(Unit, Barrel_ + 0.018)), Unit,
           Case * 1.10, 0.036, Bore=Bore + Slip, Segments=18)
    #-- 📝 The blind end is BEHIND the mount, not 26 mm up the case. A cap drawn inside the
    #   case's own length is in the only place the rod is guaranteed to reach: it is clear at
    #   the pose the ram is authored in and 20 mm through the rod the moment it retracts.
    Barrel(Kit, '%s.Cap' % Caption, 'BrushedSteel', Add(Mount, Scale(Unit, -0.026)), Unit,
           Case * 1.10, 0.052, Segments=18)
    with Kit.On(RodLink):
        Kit.Cylinder('%s.Rod' % Caption, Rod, Spindle(Add(Mount, Scale(Unit, Inset)), Unit), Bore,
                     Reach - Inset, Segments=14)


def Hose(Kit, Caption, Spot, Way, Length_, Radius=0.016):
    """A hydraulic tail off a ram port: a boss and the flexible that leaves it."""
    Unit = Normalize(Way)
    Barrel(Kit, '%s.Boss' % Caption, 'TurnedBrass', Add(Spot, Scale(Unit, 0.012)), Unit,
           Radius * 1.5, 0.044, Segments=12)
    Kit.Cylinder('%s.Tail' % Caption, 'DressPack', Spindle(Add(Spot, Scale(Unit, 0.030)), Unit),
                 Radius, Length_, Segments=12)


def HandWheel(Kit, Caption, Spot, Axis, Radius=0.260, Spokes=5, Stem=0.140,
              Material='SignalRed'):
    """📝 The wheel in the middle of a dogged door: a hub, a tube rim and the spokes between them.

       Drawn as a disc it is a dinner plate. The rim has to be a TORUS and the spokes have to be solid
       bar from the hub out into it, because the one thing an eye knows about a lock wheel is that you
       can see through it."""
    Unit = Normalize(Axis)
    Frame_ = Spindle(Spot, Unit)
    Shaft(Kit, '%s.Hub' % Caption, Steel, Add(Spot, Scale(Unit, -Stem)), Unit, 0.085,
          Stem + 0.060, Segments=22)
    Kit.Revolve('%s.Rim' % Caption, Material, Frame_, TorusProfile(Radius, 0.028), 28)
    Lay = (0.0, 0.0, 1.0) if abs(Unit[2]) < 0.9 else (1.0, 0.0, 0.0)
    Spoke = Kit.Cylinder('%s.Spoke' % Caption, Material, FrameAt(Spot, Lay, Unit), 0.019,
                         Radius + 0.014, Segments=10)
    Kit.Radial(Spoke, Spokes, Spot, Unit)
    return Radius


def Cleat(Kit, Caption, Centre, Axis, Inner, Outer, Face, Mouth, Deep, Count, Material=Dark):
    """📝 The claw a dog slides under: two legs off the frame face and a cap bridging them.

       A dog that merely touches a flat frame is a bolt into fresh air. What a dogged door actually
       closes onto is a cleat with a mouth in it — `Mouth` is the gap the dog slides into, measured
       from `Face`, and the cap overhangs inward to `Inner` so the dog is captured rather than parked.
       One `Radial` array, so the count stays a slider."""
    Unit = Normalize(Axis)
    for Index, Side in enumerate((-1.0, 1.0)):
        Leg = Kit.Profile('%s.Leg%d' % (Caption, Index + 1), Material,
                          FrameAt(Add(Centre, Scale(Unit, Face)), Unit, (0.0, 0.0, 1.0)),
                          PolygonLoop([(Outer, Side * 0.52 * Deep), (Outer, Side * 0.90 * Deep),
                                       (Outer - 0.130, Side * 0.78 * Deep),
                                       (Outer - 0.130, Side * 0.46 * Deep)]), Mouth + 0.055)
        Kit.Radial(Leg, Count, Centre, Unit)
    Cap = Kit.Profile('%s.Cap' % Caption, Material,
                      FrameAt(Add(Centre, Scale(Unit, Face + Mouth)), Unit, (0.0, 0.0, 1.0)),
                      PolygonLoop([(Outer, -0.90 * Deep), (Outer, 0.90 * Deep),
                                   (Inner, 0.52 * Deep), (Inner, -0.52 * Deep)]), 0.055)
    Kit.Radial(Cap, Count, Centre, Unit)


def Rollers(Kit, Caption, Spots, Axis, Radius=0.062, Width=0.058, Material='PowderCoatGrey'):
    """A row of guide rollers in bored cheeks — what a sliding leaf actually runs on."""
    Unit = Normalize(Axis)
    for Index, Spot in enumerate(Spots):
        Barrel(Kit, '%s%d' % (Caption, Index + 1), Material, Spot, Unit, Radius, Width,
               Bore=0.020 + Slip, Segments=20)
        Shaft(Kit, '%s%d.Pin' % (Caption, Index + 1), 'BrushedSteel',
              Add(Spot, Scale(Unit, -0.5 * Width - 0.030)), Unit, 0.020, Width + 0.060, Segments=14)


def LampStrip(Kit, Caption, Centre, Width, Depth, Height, Material=Lamp):
    """A recessed light strip: a dark channel with a lit lens standing just proud of it."""
    Slab(Kit, '%s.Channel' % Caption, 'AnodizedBlack', Centre, Width, Depth, Height, 0.004)
    Slab(Kit, '%s.Lens' % Caption, Material,
         (Centre[0], Centre[1], Centre[2]), Width * 0.94, Depth * 1.30, Height * 0.60, 0.003)


def Placard(Kit, Caption, Centre, Width, Height, Facing=(0.0, 1.0, 0.0), Material='SignFace'):
    """A sign plate standing 8 mm off a flat face, with a dark border behind it."""
    Unit = Normalize(Facing)
    Kit.Profile('%s.Board' % Caption, 'AnodizedBlack', FrameAt(Centre, Unit, (0.0, 0.0, 1.0)),
                RoundedRectangle(Height, Width, 0.018), 0.010, ArcSegments=4)
    Kit.Profile('%s.Face' % Caption, Material,
                FrameAt(Add(Centre, Scale(Unit, 0.010)), Unit, (0.0, 0.0, 1.0)),
                RoundedRectangle(Height * 0.84, Width * 0.88, 0.014), 0.006, ArcSegments=4)


def Footing(Kit, Caption, Spot, Width, Depth, Height, Rise, Face, Material=Dark):
    """📝 What a free-standing door frame stands on: a bolted base pad and a knee back up the frame.

       `Face` is the half thickness of the frame the knee leans against, so the gussets land on steel
       rather than on the paint beside it. A frame on bare pads reads as furniture; the knee is the
       part that says this thing resists a moment."""
    Slab(Kit, '%s.Pad' % Caption, Material, (Spot[0], Spot[1], 0.5 * Height), Width, Depth, Height,
         0.016)
    Bolt = Kit.Prism('%s.Bolt' % Caption, 'BrushedSteel',
                     FloorFrame((Spot[0] + 0.5 * Width - 0.055, Spot[1] + 0.5 * Depth - 0.055,
                                 Height)), 0.020, 6, 0.016)
    Kit.Radial(Bolt, 2, (Spot[0], Spot[1], 0.0), (0.0, 0.0, 1.0), math.pi)
    for Index, Side in enumerate((-1.0, 1.0)):
        Knee(Kit, '%s.Knee%d' % (Caption, Index + 1), (Spot[0], Spot[1] + Side * Face, Height),
             (0.0, Side, 0.0), (0.0, 0.0, 1.0), 0.5 * Depth - Face - 0.020, Rise, 0.022,
             (0.0,), Material)


def GlowRing(Kit, Caption, Centre, Axis, Radius, Tube=0.013):
    """An emissive ring half-sunk in a frame face: the light line every sci-fi portal is read by.

       The torus centre sits ON the face plane, so half the tube stands proud and half is buried
       in the plate it is welded to — a ring laid wholly on a face is a decal, and a ring let
       wholly into it is invisible."""
    Kit.Revolve(Caption, Glow, Spindle(Centre, Normalize(Axis)), TorusProfile(Radius, Tube), 48)


def Porthole(Kit, Caption, Centre, Axis, Radius=0.100):
    """A glass porthole blister on a leaf face: a bored steel bezel sunk 4 mm into the leaf, the
       glass overlapping the bore wall by 4 mm and standing 2 mm proud of the bezel face.

       `Centre` is a point ON the leaf face and `Axis` points out of it. The sink is only 4 mm
       deep on purpose: the auditor samples triangle centroids, and a bezel sunk 14 mm puts
       nearly every sample inside the leaf it is mounted on — buried, however proud its face
       stands. Four millimetres is a fit the sampler reads as contact without reading as burial,
       which is the DogRing port's own arrangement."""
    Unit = Normalize(Axis)
    Barrel(Kit, Caption, Steel, Add(Centre, Scale(Unit, 0.014)), Unit, Radius, 0.036,
           Bore=Radius * 0.72, Segments=24)
    Barrel(Kit, '%s.Glass' % Caption, Glass, Add(Centre, Scale(Unit, 0.015)), Unit,
           Radius * 0.72 + 0.004, 0.038, Segments=24)


#=======================================================================================================================
#                                           DOOR 1 — DOG RING AIRLOCK
#=======================================================================================================================


def BuildDogRingAirlock():
    """📝 The pressure door the reference drawing is of: a round leaf in a bolted bulkhead plate, six
       hydraulic dogs reaching out under six cleats, and a davit hinge down one side.

       The dogs are the machine. Each is a bar in a guide on the face of the leaf with its own ram
       behind it, and each slides out under a cleat bolted to the frame — so the door is held by twelve
       pieces of steel that an eye can count, rather than by the fact that two discs happen to touch.

       The order matters and the clip respects it: dogs home, then the leaf swings. Six bars standing
       100 mm proud of the rim will not pass a cleat, so a clip that starts the swing before the dogs
       are back is a door tearing its own locks off — which is exactly what the pose audit reports."""
    Kit = Part(
        'DogRingAirlock',
        'Dog Ring Airlock Door',
        'Hydraulic pressure door · 1.4 m clear bore in a 2 m bolted octagonal frame · six dogs on six '
        'rams under cast cleats · 92° davit hinge · centre hand wheel and three inspection ports',
        'A heavy round sci-fi airlock door in an octagonal bolted frame, white leaf with six chrome '
        'hydraulic dog rams around a red hand wheel, standing on two bolted feet.')

    Open_ = Kit.Parameter('Leaf.Swing', 92.0, 0.0, 100.0, 'how far the leaf swings off its seat')
    Draw = Kit.Parameter('Dog.Draw', 0.165, 0.080, 0.200, 'how far each dog pulls back to clear')

    Bore, Rim = 0.700, 0.740                    # clear opening, and the rim of the leaf that covers it
    Face, Leaf = 0.125, 0.240                   # front of the frame plate, front of the leaf
    Seat, Lane = 0.149, 0.274                   # face of the seal, and the dogs' own centre line
    Hinge = (0.880, 0.270, 1.180)
    Middle = (0.0, 0.0, 1.180)

    #-- the frame: a bolted plate with a round hole in it, on two feet ------------------------------------
    #-- 📝 The plate is an OCTAGON, not the square of the reference drawing: eight flats are what
    #   a ship's pressure ring actually looks like, and the feet move inboard to x +-0.550 to stay
    #   under the flats the corners gave up. The cleats (outer 1.000) and the bolt ring (0.880)
    #   both sit inside the octagon's 1.044 inradius, so nothing else had to move.
    Kit.Profile('Frame.Plate', Dark, FrameAt((0.0, -Face, 1.180), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                PolygonLoop([(1.130 * math.cos(math.radians(22.5 + 45 * Step)),
                              1.130 * math.sin(math.radians(22.5 + 45 * Step))) for Step in range(8)]),
                2.0 * Face, Inner=CircleLoop(Bore, 40), ArcSegments=6)
    Barrel(Kit, 'Frame.Seat', Steel, (0.0, -Face - 0.045, 1.180), (0.0, 1.0, 0.0), 0.790, 0.090,
           Bore=Bore, Segments=40)
    #-- 📝 The seal stands 24 mm PROUD of the frame face and the leaf lands on it, which is the
    #   only arrangement that is both a gasket and a body: a ring let into the plate flush is
    #   100% inside it, and the auditor is right to call that one part drawn twice.
    Barrel(Kit, 'Frame.Gasket', Gasket, (0.0, 0.5 * (Face + Seat), 1.180), (0.0, 1.0, 0.0), 0.764,
           Seat - Face, Bore=Bore + 0.012, Segments=40)
    BoltRing(Kit, 'Frame.Bolt', 'BrushedSteel', (0.0, Face, 1.180), (0.0, 1.0, 0.0), 0.880, 24,
             Head=0.030, Thick=0.024)
    GlowRing(Kit, 'Frame.Glow', (0.0, Face, 1.180), (0.0, 1.0, 0.0), 0.860, 0.014)
    #-- 📝 The mouth is measured from the frame face but the dog rides on the LEAF face, 85 mm
    #   further out: a cleat sized off the frame alone is a cap resting on the bars it is meant
    #   to capture.
    Cleat(Kit, 'Frame.Cleat', Middle, (0.0, 1.0, 0.0), 0.780, 1.000, Face, 0.187, 0.260, 6)
    for Index, Side in enumerate((-1.0, 1.0)):
        Footing(Kit, 'Foot%d' % (Index + 1), (Side * 0.550, 0.0, 0.0), 0.460, 0.620, 0.180, 0.300,
                Face)
    #-- the davit: two knuckles on the frame, and the leaf's knuckle between them --------------------
    #-- 📝 Two straps rather than one plate, because the leaf's own arm has to come in BETWEEN
    #   them. A davit drawn as a single bracket is a hinge whose two halves occupy the same
    #   200 mm of air, and the door opens by passing through its own mounting.
    for Index, Step in enumerate((-0.250, 0.250)):
        Slab(Kit, 'Davit.Strap%d' % (Index + 1), Dark,
             (Hinge[0], 0.5 * (Face + Hinge[1]), 1.180 + Step), 0.200, Hinge[1] - Face, 0.180,
             0.016)
        Barrel(Kit, 'Davit.Knuckle%d' % (Index + 1), Steel, (Hinge[0], Hinge[1], 1.180 + Step),
               (0.0, 0.0, 1.0), 0.082, 0.180, Bore=0.034 + Slip, Segments=20)
    Shaft(Kit, 'Davit.Pin', 'BrushedSteel', (Hinge[0], Hinge[1], 1.180 - 0.440), (0.0, 0.0, 1.0),
          0.034, 0.880, Segments=20)
    Placard(Kit, 'Frame.Sign', (-0.640, Face + 0.010, 0.420), 0.420, 0.200)
    for Index, Side in enumerate((-1.0, 1.0)):
        Chevrons(Kit, 'Frame.Hazard%d' % (Index + 1), (Side * 0.570, Face + 0.008, 0.300),
                 (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 0.700, 0.112, 0.240)
    Kit.Weld('Frame.*', 'Foot1.*', 'Foot2.*', 'Davit.*')

    Kit.Joint('Swing', Hinge, (0.0, 0.0, 1.0), None, 'Revolute', (-Open_.Current, 0.0),
              'the leaf swinging off its seat on the davit')

    #-- the leaf, and the six dogs on the face of it ------------------------------------------------------
    with Kit.On('Swing'):
        #-- 📝 Declared FIRST, so this group wins over the one each ram welds for itself: the
        #   cases are sunk 26 mm into the leaf they are bolted to, and a ram that keeps its own
        #   weld group is a cylinder interpenetrating the door it drives.
        Kit.Weld('Leaf.*', 'Wheel.*', 'Dog*.Ram.Case', 'Dog*.Ram.Gland', 'Dog*.Ram.Cap',
                 'Dog*.Guide*')
        Kit.Cylinder('Leaf.Body', 'RobotWhite', Spindle((0.0, Seat, 1.180), (0.0, 1.0, 0.0)), Rim,
                     Leaf - Seat, Segments=40)
        #-- Three lit bars at 60/180/300 degrees, interleaved with the three ports at
        #   0/120/240: every other place round this face is swept by a dog, a guide or a rod,
        #   and a light bar a dog slides through is a fault, not a detail.
        for Step in range(3):
            Turn = math.radians(60.0 + 120.0 * Step)
            Out = (math.cos(Turn), 0.0, math.sin(Turn))
            Kit.Profile('Leaf.Glow%d' % (Step + 1), Glow,
                        FrameAt(Add(Add(Middle, Scale(Out, 0.620)), (0.0, Leaf, 0.0)),
                                (0.0, 1.0, 0.0), Out),
                        RoundedRectangle(0.020, 0.160, 0.006), 0.012, ArcSegments=3)
        #-- 📝 170 mm, not 300. The rods lie on this face and sweep 165 mm inwards when the dogs
        #   come home, so every millimetre of boss past the ram mounts is boss the hydraulics
        #   retract straight through — a fault that cannot be seen in the pose it is drawn in.
        Barrel(Kit, 'Leaf.Dish', 'PowderCoatGrey', (0.0, Leaf + 0.026, 1.180), (0.0, 1.0, 0.0), 0.170,
               0.052, Segments=28)
        Rib = Kit.Profile('Leaf.Rib', 'PowderCoatGrey',
                          FrameAt((0.0, Leaf, 1.180), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0)),
                          PolygonLoop([(0.120, -0.052), (0.400, -0.030), (0.400, 0.030),
                                       (0.120, 0.052)]), 0.040)
        Kit.Radial(Rib, 6, Middle, (0.0, 1.0, 0.0), 2.0 * math.pi)
        #-- The arm stops INSIDE the knuckle and nowhere near the pin: a plate run out to the
        #   hinge centre is a hinge whose leaf is threaded on its own pivot.
        Kit.Profile('Leaf.Arm', Dark,
                    FrameAt((0.0, Leaf - 0.070, 1.180), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0)),
                    PolygonLoop([(0.600, -0.090), (0.830, -0.072), (0.830, 0.072),
                                 (0.600, 0.090)]), 0.110)
        Barrel(Kit, 'Leaf.Knuckle', Steel, (Hinge[0], Hinge[1], 1.180), (0.0, 0.0, 1.0), 0.082,
               0.320, Bore=0.034 + Slip, Segments=20)
        HandWheel(Kit, 'Wheel', (0.0, 0.372, 1.180), (0.0, 1.0, 0.0), 0.250, 5)
        #-- 📝 The ports are blisters on the face, not holes through it. A profile takes ONE
        #   inner loop, so a leaf with three bores in it is not a thing this kernel can cut —
        #   and a lens dropped into a disc with no hole under it reads as 100% buried, which is
        #   exactly what it is. The glass stands proud of its own ring instead.
        Port = Kit.Cylinder('Leaf.Port', Steel,
                            Spindle((0.520, Leaf - 0.010, 1.180), (0.0, 1.0, 0.0)), 0.110, 0.070,
                            Inner=0.072, Segments=20)
        Glazing = Kit.Cylinder('Leaf.Glass', Glass,
                               Spindle((0.520, Leaf + 0.018, 1.180), (0.0, 1.0, 0.0)), 0.074,
                               0.058, Segments=20)
        for Record in (Port, Glazing):
            Kit.Radial(Record, 3, Middle, (0.0, 1.0, 0.0))

    #-- six dogs, each in its guide, each on its own ram --------------------------------------------------
    for Index in range(6):
        Turn = math.pi / 6.0 + Index * math.pi / 3.0
        Out = (math.cos(Turn), 0.0, math.sin(Turn))
        Across = Cross(Out, (0.0, 1.0, 0.0))
        Base = Add(Middle, Scale(Out, 0.600))
        with Kit.On('Swing'):
            for Side, Step in enumerate((-0.126, 0.126)):
                Kit.Profile('Dog%d.Guide%d' % (Index + 1, Side + 1), Steel,
                            FrameAt(Add(Add(Base, Scale(Across, Step)), (0.0, Leaf, 0.0)),
                                    (0.0, 1.0, 0.0), Out),
                            RoundedRectangle(0.230, 0.044, 0.012), 0.078, ArcSegments=4)
        Kit.Joint('Dog%d' % (Index + 1), Base, Out, 'Swing', 'Prismatic', (-Draw.Current, 0.0),
                  'dog %d sliding out under its cleat' % (Index + 1))
        with Kit.On('Dog%d' % (Index + 1)):
            Kit.Profile('Dog%d' % (Index + 1), 'BrushedSteel',
                        FrameAt(Add(Base, (0.0, Leaf, 0.0)), (0.0, 1.0, 0.0), Out),
                        PolygonLoop([(-0.040, -0.100), (0.300, -0.082), (0.300, 0.082),
                                     (-0.040, 0.100)]), 0.068)
        with Kit.On('Swing'):
            Thruster(Kit, 'Dog%d.Ram' % (Index + 1),
                     Add(Add(Middle, Scale(Out, 0.185)), (0.0, Lane, 0.0)), Out, 0.420,
                     Draw.Current, 0.0, 'Dog%d' % (Index + 1), Case=0.052, Bore=0.028)

    #-- the clips ---------------------------------------------------------------------------------------
    Lock = Kit.Motion('Undog', 8.0, True, 'the six dogs come home and go back out again')
    Cycle = Kit.Motion('Open Door', 16.0, True, 'undog, swing the leaf clear, and seal it again')
    for Index in range(6):
        Name = 'Dog%d' % (Index + 1)
        Start = 0.4 * Index
        Lock.Track(Name, [(0.0, 0.0), (0.6 + Start, 0.0), (2.4 + Start, -Draw.Current),
                          (5.0, -Draw.Current), (7.0, 0.0), (8.0, 0.0)])
        Cycle.Track(Name, [(0.0, 0.0), (0.4 + Start, 0.0), (2.2 + Start, -Draw.Current),
                           (12.4, -Draw.Current), (14.6, 0.0), (16.0, 0.0)])
    Cycle.Track('Swing', [(0.0, 0.0), (4.6, 0.0), (8.0, -Open_.Current), (10.0, -Open_.Current),
                          (12.4, 0.0), (16.0, 0.0)])

    Kit.Note('The dogs are home before the leaf moves: a bar standing 100 mm past the rim does not '
             'pass a cleat, and the clip is keyframed so it never tries.')
    return Kit


#=======================================================================================================================
#                                              DOOR 2 — IRIS HATCH
#=======================================================================================================================


def BuildIrisHatch():
    """📝 A blast iris: eight wedge gates that drive straight out of a 720 mm bore into a 2.9 m ring,
       four on each of two layers, every one on its own 370 mm hydraulic ram.

       The first draft of this part was the iris everybody pictures — eight petals rotating on eight
       pins round a pivot circle — and it is not buildable at this size, for a reason worth writing
       down. A petal has to reach across the bore, so it passes over its neighbours' pivots: measured
       in the drawing, a petal's body came within 95 mm of the next pin along. In a camera that is
       fine, because the blades are shim steel in one plane and the pins are 2 mm high. Here each
       blade is 34 mm thick on its own layer, so every pin would have to be tall enough to reach
       its own blade and would then be standing in the path of all the blades below it. Eight posts
       and eight petals cannot share 880 mm of radius.

       So the gates slide instead of swinging, which is what a blast iris does anyway. Each is a
       sector on a prismatic joint along its own radius, and the two layers are 40 mm apart so the
       1° of angular overlap between neighbours closes the aperture without two bodies ever meeting.
       That overlap is the whole trick: one layer alone leaves eight gaps, two interleaved layers
       leave none, and you can read which is which because they are painted differently.

       The ram length is not a style choice. A single-stage ram is a little over twice its stroke —
       the rod has to be as long as the travel and still be buried in a case at both ends — so a
       370 mm gate needs a metre of cylinder behind it, and eight of those are what set the ring's
       1.44 m radius. The hole is small and the machine around it is enormous, which is exactly how
       a pressure iris looks in real life."""
    Kit = Part(
        'IrisHatch',
        'Iris Blast Hatch',
        'Eight-gate hydraulic blast iris · 720 mm clear bore in a 2.9 m ring · two interleaved layers '
        'of four sector gates · one 370 mm ram each with guide rails, lamp bar and bolted legs',
        'A round steel blast iris, eight white and grey wedge gates closed on the centre of a heavy '
        'grey ring, eight chrome hydraulic rams radiating outwards, standing on two bolted legs.')

    Shift = Kit.Parameter('Gate.Shift', 0.370, 0.220, 0.420, 'how far each gate drives out of the bore')

    Hub, Bore, Ring = 1.620, 0.360, 1.440       # bore centre height, clear radius, outer radius
    #-- 📝 The two layers are NOT the same width. 42° of near gate inside 50° of far gate still
    #   overlaps by 1° at every seam, and it buys the far layer's guide rails 4° of room to
    #   reach the face of the ring without standing on the near layer's gates.
    Span = (math.radians(21.0), math.radians(25.0))
    Near, Far = 0.026, 0.400                    # blunt tip and outer end of a gate, closed
    Stand, Reach = 1.380, 0.980                 # the ram's mount radius and how far its rod reaches in
    High = 0.150                                # every ram's axis, above the face of the ring
    Deck = (0.002, 0.042)                       # the two gate layers; the ring's front face is y = 0
    Base = (0.000, 0.040)                       # and the guide rails that flank them
    Middle = (0.0, 0.0, Hub)

    #-- the ring, the legs under it and the band round it -------------------------------------------------
    Kit.Profile('Frame.Ring', Dark, FrameAt((0.0, -0.140, Hub), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                CircleLoop(Ring, 56), 0.140, Inner=CircleLoop(Bore, 32), ArcSegments=6)
    Barrel(Kit, 'Frame.Rim', Steel, (0.0, -0.070, Hub), (0.0, 1.0, 0.0), Ring + 0.046, 0.160,
           Bore=Ring, Segments=56)
    Barrel(Kit, 'Frame.Seat', Gasket, (0.0, -0.148, Hub), (0.0, 1.0, 0.0), Bore + 0.070, 0.028,
           Bore=Bore, Segments=32)
    BoltRing(Kit, 'Frame.Bolt', 'BrushedSteel', (0.0, 0.0, Hub), (0.0, 1.0, 0.0), 1.330, 24,
             Head=0.028, Thick=0.022)
    #-- Two light lines in the ring face: one round the bore the gates close on, one out at the
    #   ram saddles. Both sit in the face plane (y = 0) clear of every gate, rail and saddle.
    GlowRing(Kit, 'Frame.GlowInner', (0.0, 0.0, Hub), (0.0, 1.0, 0.0), 0.460, 0.012)
    GlowRing(Kit, 'Frame.GlowOuter', (0.0, 0.0, Hub), (0.0, 1.0, 0.0), 1.205, 0.012)
    for Index, Side in enumerate((-1.0, 1.0)):
        Leg = Side * 0.760
        Rise = Hub - math.sqrt(Ring ** 2 - Leg ** 2) + 0.040
        Slab(Kit, 'Leg%d' % (Index + 1), Dark, (Leg, 0.0, 0.5 * (0.150 + Rise)), 0.230, 0.300,
             Rise - 0.150, 0.018)
        Footing(Kit, 'Foot%d' % (Index + 1), (Leg, 0.0, 0.0), 0.420, 0.560, 0.150, 0.240, 0.150)
    #-- 📝 The lamp bar is sunk 21 mm into the crown on purpose: a flat bar laid across a 1.5 m radius
    #   touches it at one point, and a light that touches its own frame at one point is a light that
    #   floats the moment anything is re-sized.
    LampStrip(Kit, 'Frame.Lamp', (0.0, -0.070, Hub + 1.465 + 0.022), 0.500, 0.060, 0.044, Glow)
    Placard(Kit, 'Frame.Sign', (-0.760, 0.158, 0.330), 0.200, 0.110)

    #-- eight gates: four on the near layer, four on the far one ------------------------------------------
    Static = ['Frame.*', 'Leg1', 'Leg2', 'Foot1.*', 'Foot2.*', 'Guide*']
    for Index in range(8):
        Turn = Index * math.pi / 4.0
        Out = (math.cos(Turn), 0.0, math.sin(Turn))
        Lift, Wide = Deck[Index % 2], Span[Index % 2]
        Name = 'Gate%d' % (Index + 1)
        Static.extend(['%s.Ram.Case' % Name, '%s.Ram.Gland' % Name, '%s.Ram.Cap' % Name,
                       '%s.Feed.*' % Name])

        #-- the rails this gate runs between, and the saddles its ram sits on
        for Side, Edge in enumerate((-1.0, 1.0)):
            Lean = Turn + Edge * Wide
            Along = (math.cos(Lean), 0.0, math.sin(Lean))
            Over = (-math.sin(Lean), 0.0, math.cos(Lean))
            Kit.Profile('Guide%d.Rail%d' % (Index + 1, Side + 1), Steel,
                        FrameAt(Add(Add(Middle, Scale(Along, 0.5975)), Scale(Over, Edge * 0.016)),
                                (0.0, 1.0, 0.0), Along),
                        RoundedRectangle(0.465, 0.030, 0.006), 0.038, Start=Base[Index % 2],
                        ArcSegments=3)
            if Index % 2:
                #-- 📝 A far rail cannot reach the ring anywhere near the bore. It lives in the
                #   1° of overlap, and that wedge is roofed by the near layer's gate out to
                #   770 mm of travel — so its one leg down to the face stands at 810 mm, past
                #   the far end of everything the near gate does.
                Kit.Profile('Guide%d.Post%d' % (Index + 1, Side + 1), Steel,
                            FrameAt(Add(Add(Middle, Scale(Along, 0.810)),
                                        Scale(Over, Edge * 0.016)), (0.0, 1.0, 0.0), Along),
                            RoundedRectangle(0.044, 0.030, 0.006), 0.042, ArcSegments=3)
        for Side, Spot in enumerate((0.950, 1.300)):
            Kit.Profile('Guide%d.Saddle%d' % (Index + 1, Side + 1), Dark,
                        FrameAt(Add(Middle, Scale(Out, Spot)), (0.0, 1.0, 0.0), Out),
                        RoundedRectangle(0.140, 0.120, 0.012), 0.100, ArcSegments=3)

        Kit.Joint(Name, Add(Middle, Scale(Out, Far)), Out, None, 'Prismatic', (0.0, Shift.Current),
                  'gate %d driving out of the bore' % (Index + 1))
        with Kit.On(Name):
            #-- the sector itself, drawn in its own radial frame: x runs out, y runs across
            Kit.Profile(Name, 'PowderCoatGrey' if Index % 2 else 'RobotWhite',
                        FrameAt((0.0, Lift, Hub), (0.0, 1.0, 0.0), Out),
                        PolygonLoop([(Near * math.cos(Wide), -Near * math.sin(Wide)),
                                     (Far * math.cos(Wide), -Far * math.sin(Wide)),
                                     (Far * math.cos(Wide), Far * math.sin(Wide)),
                                     (Near * math.cos(Wide), Near * math.sin(Wide))]), 0.034)
            #-- A lit bar across each gate near its tip: eight of them make the closed iris read as
            #   a ring of light round the bore, and they never reach the neighbouring layer
            #   (14 degrees of strip against 20 degrees of daylight to the far gate's edge).
            Kit.Profile('%s.Glow' % Name, Glow,
                        FrameAt(Add(Add(Middle, Scale(Out, 0.300)), (0.0, Lift + 0.034, 0.0)),
                                (0.0, 1.0, 0.0), Out),
                        RoundedRectangle(0.030, 0.150, 0.006), 0.010, ArcSegments=3)
            #-- 📝 The lug stops 100 mm short of the rod's own gland. It is the one body on a long
            #   stroke that can collide with the cylinder driving it, and it does so at the END of
            #   the travel — the pose nobody authors in.
            Kit.Profile('%s.Lug' % Name, Steel,
                        FrameAt(Add(Add(Middle, Scale(Out, 0.356)), (0.0, Lift + 0.034, 0.0)),
                                (0.0, 1.0, 0.0), Out),
                        RoundedRectangle(0.112, 0.120, 0.010), High + 0.036 - Lift - 0.034,
                        ArcSegments=3)
            Kit.Weld(Name, '%s.Lug' % Name, '%s.Glow' % Name, '%s.Ram.Rod' % Name)
        Thruster(Kit, '%s.Ram' % Name, Add(Add(Middle, Scale(Out, Stand)), (0.0, High, 0.0)),
                 Scale(Out, -1.0), Reach, Shift.Current, 0.0, Name, Case=0.058, Bore=0.034)
        Hose(Kit, '%s.Feed' % Name,
             Add(Add(Middle, Scale(Out, 1.160)), (0.0, High + 0.056, 0.0)), (0.0, 1.0, 0.0), 0.170)

    Kit.Weld(*Static)

    #-- the clips -----------------------------------------------------------------------------------------
    Iris = Kit.Motion('Iris Open', 9.0, True, 'all eight gates together, which is what an iris does')
    Stagger = Kit.Motion('Stagger', 14.0, True, 'the same move layer by layer, to read the two decks')
    for Index in range(8):
        Name = 'Gate%d' % (Index + 1)
        Iris.Track(Name, [(0.0, 0.0), (0.8, 0.0), (3.6, Shift.Current), (5.4, Shift.Current),
                          (8.2, 0.0), (9.0, 0.0)])
        Lead = 0.9 * (Index % 2) + 0.35 * (Index // 2)
        Stagger.Track(Name, [(0.0, 0.0), (0.6 + Lead, 0.0), (2.8 + Lead, Shift.Current),
                             (8.0, Shift.Current), (10.2 + Lead * 0.4, 0.0), (14.0, 0.0)])

    Kit.Note('Two layers 40 mm apart on a 45° pitch, 42° of near gate and 50° of far: the 1° of '
             'overlap at every seam is what closes the aperture, and no two gates ever touch.')
    return Kit


#=======================================================================================================================
#                                        DOOR 3 — BI-PARTING BLAST DOOR
#=======================================================================================================================


def BuildBiPartingBlastDoor():
    """📝 The painted one: two 700 mm leaves hung off an overhead rail, parting in the middle under a
       lit header, with a metre and a third of hydraulic cylinder behind each one.

       Those cylinders are the honest part of the drawing. A single-stage ram is a little over twice
       its stroke — the rod is as long as the travel and has to stay buried in the case at both ends of
       it — so a 560 mm leaf needs 1.36 m of cylinder lying along the beam, and the beam has to be long
       enough to park the leaf and the cylinder both. Doors like this are mostly the machinery that
       moves them, and the kit's pose audit agrees: shorten the ram to something that looks neat and
       the rod leaves the gland halfway through the clip.

       The leaves hang. Four rollers on a flat rail take the weight, the bottom edge runs 4 mm clear of
       its own threshold, and a kerb either side keeps it in plane without ever touching it — which is
       what lets the audit walk the whole opening cycle without a single body grazing another."""
    Kit = Part(
        'BiPartingBlastDoor',
        'Bi-Parting Blast Door',
        'Two-leaf hydraulic blast door · 1.1 m clear opening in a 3.4 m portal · overhead rollers on a '
        'flat rail · one 1.36 m ram per leaf · hazard striping, header lamp and threshold kerbs',
        'A heavy sci-fi blast door with two white steel leaves parted in the middle of a dark '
        'portal frame, black and yellow hazard striping, lit header and two long chrome rams on top.')

    Run = Kit.Parameter('Leaf.Run', 0.560, 0.200, 0.600, 'how far each leaf runs off the opening')

    Wide, Thick = 0.700, 0.150                  # one leaf
    Reach = 1.420                               # mount to rod tip, which is 2.5 x the stroke

    #-- the portal: a threshold slab on the floor, two posts, a lintel and the rail beam over them -------
    Slab(Kit, 'Frame.Sill', Dark, (0.0, -0.060, 0.055), 3.400, 0.460, 0.110, 0.012)
    for Index, Side in enumerate((-1.0, 1.0)):
        Slab(Kit, 'Frame.Post%d' % (Index + 1), Dark, (Side * 0.700, -0.190, 1.160), 0.300, 0.200,
             2.100, 0.014)
        Slab(Kit, 'Frame.Leg%d' % (Index + 1), Dark, (Side * 1.560, -0.190, 1.281), 0.240, 0.200,
             2.342, 0.014)
        Slab(Kit, 'Frame.Kerb%d' % (Index + 1), Steel, (0.0, Side * 0.108, 0.155), 3.400, 0.036,
             0.090, 0.008)
        for Step, Lean in enumerate((-1.0, 1.0)):
            Knee(Kit, 'Frame.Brace%d%d' % (Index + 1, Step + 1),
                 (Side * 1.560, -0.190 + Lean * 0.100, 0.110), (0.0, Lean, 0.0), (0.0, 0.0, 1.0),
                 0.090, 0.300, 0.022, (0.0,), Dark)
    Slab(Kit, 'Frame.Lintel', Dark, (0.0, -0.190, 2.331), 1.700, 0.200, 0.242, 0.014)
    Slab(Kit, 'Frame.Rail', Steel, (0.0, 0.000, 2.407), 3.400, 0.080, 0.090, 0.006)
    Slab(Kit, 'Frame.Beam', Dark, (0.0, -0.110, 2.536), 3.400, 0.300, 0.168, 0.014)
    #-- 📝 The header lamp hides 18 mm inside the lintel. Anything standing proud of that face is in
    #   the plane the leaf hangers sweep through, and a light fitting is not a thing to park there.
    LampStrip(Kit, 'Frame.Lamp', (0.0, -0.108, 2.300), 1.400, 0.040, 0.070, Glow)
    #-- Light lines down the inner edges of the portal posts, stopping 5 mm behind the leaf
    #   plane so a leaf running off the opening sweeps past them without ever touching.
    for Index, Side in enumerate((-1.0, 1.0)):
        Slab(Kit, 'Frame.Glow%d' % (Index + 1), Glow, (Side * 0.575, -0.088, 1.160), 0.030, 0.016,
             1.900, 0.004)
    Placard(Kit, 'Frame.Sign', (-0.700, -0.086, 1.700), 0.240, 0.140, (0.0, -1.0, 0.0))

    Static = ['Frame.*']
    for Index, Side in enumerate((-1.0, 1.0)):
        Name = 'Leaf%d' % (Index + 1)
        Hub = Side * 0.352                      # the closed centre line of this leaf
        Stand = Side * 1.560                    # where its ram is anchored
        Static.extend(['%s.Ram.Case' % Name, '%s.Ram.Gland' % Name, '%s.Ram.Cap' % Name,
                       '%s.Feed.*' % Name, '%s.Saddle*' % Name])
        #-- 📝 Two brackets up on the rail, both OUTBOARD of where the roller hangers travel to,
        #   and a third that reaches the cylinder from over the top. Anything bolted between the
        #   rail and the leaf is in a lane 560 mm of door sweeps through twice a clip.
        for Step, Spot in enumerate((1.520, 1.340)):
            Slab(Kit, '%s.Saddle%d' % (Name, Step + 1), Dark, (Side * Spot, 0.095, 2.315), 0.120,
                 0.130, 0.150, 0.010)
        Slab(Kit, '%s.Saddle3' % Name, Dark, (Side * 0.950, 0.150, 2.480), 0.120, 0.300, 0.056,
             0.008)
        Slab(Kit, '%s.Saddle4' % Name, Dark, (Side * 0.950, 0.300, 2.390), 0.120, 0.100, 0.230,
             0.008)

        Kit.Joint(Name, (Hub, 0.0, 1.164), (Side, 0.0, 0.0), None, 'Prismatic', (0.0, Run.Current),
                  'leaf %d running off the opening' % (Index + 1))
        with Kit.On(Name):
            Kit.Weld(Name, '%s.Nose' % Name, '%s.Rib*' % Name, '%s.Port*' % Name, '%s.Hazard*' % Name,
                     '%s.Lamp.*' % Name, '%s.Sign.*' % Name, '%s.Hanger*' % Name,
                     '%s.Roller*' % Name, '%s.Lug' % Name, '%s.Ram.Rod' % Name)
            Slab(Kit, Name, 'RobotWhite', (Hub, 0.0, 1.164), Wide, Thick, 2.100, 0.010)
            Slab(Kit, '%s.Nose' % Name, Steel, (Side * 0.018, 0.0, 1.164), 0.032, Thick + 0.020,
                 2.100, 0.006)
            for Step, Lane in enumerate((-0.290, 0.290)):
                Slab(Kit, '%s.Rib%d' % (Name, Step + 1), 'PowderCoatGrey', (Hub + Lane, 0.090, 1.164),
                     0.060, 0.030, 1.920, 0.008)
            #-- 📝 Striping and lamp both sit in the 580 mm between the stiffeners. A decal laid over
            #   a rib is a decal with a step in it, and this kit has no texture stage to hide that.
            Chevrons(Kit, '%s.Hazard' % Name, (Hub, 0.070, 0.330), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0),
                     0.480, 0.200, 0.160)
            LampStrip(Kit, '%s.Lamp' % Name, (Hub, 0.072, 1.960), 0.420, 0.030, 0.056)
            Placard(Kit, '%s.Sign' % Name, (Hub, 0.071, 1.420), 0.300, 0.150)
            Porthole(Kit, '%s.Port' % Name, (Hub, 0.075, 1.640), (0.0, 1.0, 0.0), 0.100)
            for Step, Lane in enumerate((-0.250, 0.250)):
                Slab(Kit, '%s.Hanger%d' % (Name, Step + 1), Dark, (Hub + Lane, 0.0, 2.247), 0.160,
                     0.140, 0.074, 0.010)
            Rollers(Kit, '%s.Roller' % Name, [(Hub - 0.250, 0.0, 2.300), (Hub + 0.250, 0.0, 2.300)],
                    (0.0, 1.0, 0.0), 0.062, 0.058)
            Slab(Kit, '%s.Lug' % Name, Steel, (Stand - Side * Reach, 0.140, 2.275), 0.112, 0.240,
                 0.130, 0.010)
        Thruster(Kit, '%s.Ram' % Name, (Stand, 0.200, 2.300), (-Side, 0.0, 0.0), Reach, Run.Current,
                 0.0, Name, Case=0.058, Bore=0.034)
        Hose(Kit, '%s.Feed' % Name, (Stand - Side * 0.150, 0.258, 2.300), (0.0, 0.0, 1.0), 0.180)

    Kit.Weld(*Static)

    Part_ = Kit.Motion('Part Doors', 10.0, True, 'both leaves off the opening and back onto the seal')
    Crack = Kit.Motion('Crack Open', 6.0, True, 'a hand width of gap, which is all a pressure check gets')
    for Index in range(2):
        Name = 'Leaf%d' % (Index + 1)
        Part_.Track(Name, [(0.0, 0.0), (0.8, 0.0), (4.2, Run.Current), (6.0, Run.Current),
                           (9.2, 0.0), (10.0, 0.0)])
        Crack.Track(Name, [(0.0, 0.0), (0.6, 0.0), (2.2, 0.110), (3.8, 0.110), (5.4, 0.0),
                           (6.0, 0.0)])

    Kit.Note('The leaves hang 4 mm clear of their own threshold: the rollers carry the weight and the '
             'kerbs keep the plane, so nothing drags across the sill through either clip.')
    return Kit


#=======================================================================================================================
#                                          DOOR 4 — SLIDING PLUG DOOR
#=======================================================================================================================


def BuildSlidingPlugDoor():
    """📝 A plug door on a screw: the slab unseats 110 mm straight backwards, then runs 1.62 m sideways
       on a lead screw and two bogies.

       Two prismatic joints in series, which is the whole point of the part — `Plug` hangs off `Slide`,
       so the carriage carries the slab and the slab moves relative to the carriage. The rams that
       unseat it therefore stand on the carriage and push a rod that belongs to the slab; build them
       the other way round and the cylinders ride the leaf they are supposed to be moving.

       It is screw-driven because 1.62 m of travel cannot be a ram. A cylinder has to be twice its
       stroke; a screw only has to be as long as the journey, and the nut is a block with a hole in
       it. That difference is why every long linear machine in a real plant is a screw and every short
       one is hydraulic — both are on this part, 300 mm apart.

       The threshold is 620 mm off the floor, which is not a style choice either: a floor-running slab
       needs its rail, its wheels, its screw and its carriage deck somewhere, and the only place they
       all fit is under the opening. That is exactly why a ship's bulkhead door is stepped over rather
       than walked through."""
    Kit = Part(
        'SlidingPlugDoor',
        'Sliding Plug Door',
        'Screw-driven sliding plug door · 1.2 m x 1.48 m stepped opening · the slab unseats 110 mm on '
        'two rams then runs 1.62 m on a lead screw · bogies on a floor rail and four guide rollers',
        'A thick white steel plug door slid open beside its opening in a grey bulkhead wall, riding '
        'on a long lead screw and two wheeled bogies, with hydraulic rams behind the slab.')

    Travel = Kit.Parameter('Slab.Travel', 1.620, 0.800, 1.700, 'how far the slab runs off the opening')
    Unseat = Kit.Parameter('Slab.Unseat', 0.110, 0.060, 0.140, 'how far it comes off the seal first')

    Wall, Mouth = -0.160, 0.600                 # front face of the wall, and half the clear opening
    Deck, Crown = 0.620, 2.100                  # the stepped sill and the soffit of the opening
    Back, Reach = 0.600, 0.460                  # the plug rams: mount depth and rod reach
    Mid, Line = 1.375, 0.300                    # the wall's own centre, and the screw's lane
    Hole = PolygonLoop([(Deck - Mid, -Mouth), (Crown - Mid, -Mouth), (Crown - Mid, Mouth),
                        (Deck - Mid, Mouth)])

    #-- the wall, its seat, and the floor rail everything else stands on ---------------------------------
    Kit.Profile('Frame.Wall', Dark, FrameAt((0.0, Wall - 0.260, Mid), (0.0, 1.0, 0.0),
                                            (0.0, 0.0, 1.0)),
                RoundedRectangle(2.450, 2.200, 0.030), 0.260, Inner=Hole, ArcSegments=4)
    Kit.Profile('Frame.Seat', Gasket, FrameAt((0.0, Wall, Mid), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                PolygonLoop([(Deck - Mid - 0.080, -Mouth - 0.080),
                             (Crown - Mid + 0.080, -Mouth - 0.080),
                             (Crown - Mid + 0.080, Mouth + 0.080),
                             (Deck - Mid - 0.080, Mouth + 0.080)]), 0.020, Inner=Hole)
    for Index, Side in enumerate((-1.0, 1.0)):
        Footing(Kit, 'Foot%d' % (Index + 1), (Side * 0.880, Wall - 0.130, 0.0), 0.420, 0.440, 0.150,
                0.200, 0.130)
    #-- 📝 The rail runs 10 mm under the wall's own foot pads on purpose. The slab is the only
    #   other thing touching the wall, and it leaves — so without that overlap the whole wall
    #   becomes a second island the moment the plug rams fire.
    Slab(Kit, 'Frame.Rail', Steel, (0.900, 0.150, 0.060), 3.600, 0.460, 0.120, 0.010)
    Chevrons(Kit, 'Frame.Hazard', (0.0, Wall - 0.006, 2.280), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0),
             1.560, 0.160, 0.260)
    #-- A light rectangle round the opening, 110 mm out from its edge: clear of the slab's boss
    #   (which stops 12 mm inside the edge) and 6 mm behind the slab's back face, so the plug
    #   seats and runs without ever touching its own frame light.
    Slab(Kit, 'Frame.GlowTop', Glow, (0.0, Wall + 0.004, Crown + 0.110), 1.480, 0.020, 0.050, 0.004)
    Slab(Kit, 'Frame.GlowBot', Glow, (0.0, Wall + 0.004, Deck - 0.110), 1.480, 0.020, 0.050, 0.004)
    for Index, Side in enumerate((-1.0, 1.0)):
        Slab(Kit, 'Frame.GlowSide%d' % (Index + 1), Glow,
             (Side * (Mouth + 0.110), Wall + 0.004, Mid), 0.050, 0.020, Crown - Deck + 0.270, 0.004)
    Placard(Kit, 'Frame.Sign', (-0.880, Wall - 0.004, 1.700), 0.260, 0.150)

    #-- the lead screw, between two pillow blocks, with its thread as one live array ----------------------
    Kit.Joint('Screw', (0.0, Line, 0.240), (1.0, 0.0, 0.0), None, 'Revolute', (-3600.0, 3600.0),
              'the lead screw turning the carriage along')
    with Kit.On('Screw'):
        Shaft(Kit, 'Screw', Rod, (-0.950, Line, 0.240), (1.0, 0.0, 0.0), 0.045, 3.600, Segments=20)
        Thread = Kit.Revolve('Screw.Thread', Rod, FrameAt((-0.760, Line, 0.240), (1.0, 0.0, 0.0)),
                             TorusProfile(0.046, 0.010), 20)
        Kit.Linear(Thread, 36, (1.0, 0.0, 0.0), 0.090)
        Kit.Weld('Screw', 'Screw.Thread')
    for Index, Spot in enumerate((-0.850, 2.580)):
        Barrel(Kit, 'Frame.Block%d' % (Index + 1), Dark, (Spot, Line, 0.240), (1.0, 0.0, 0.0), 0.120,
               0.090, Bore=0.045 + Slip, Segments=20)
    Kit.Weld('Frame.*', 'Foot1.*', 'Foot2.*')

    #-- the carriage: two bogies, the nut, and the posts that carry the guide rollers ---------------------
    Kit.Joint('Slide', (0.0, 0.0, 0.300), (1.0, 0.0, 0.0), None, 'Prismatic', (0.0, Travel.Current),
              'the carriage running the slab off the opening')
    with Kit.On('Slide'):
        Kit.Weld('Carriage.*', 'Bogie*', 'Plug*.Case', 'Plug*.Gland', 'Plug*.Cap', 'Feed*.*')
        Slab(Kit, 'Carriage.Beam', Dark, (0.0, 0.300, 0.425), 1.960, 0.800, 0.130, 0.012)
        #-- 📝 A nut is a block with a HOLE in it, and the loop is drawn off centre so the block can
        #   reach the deck above without reaching the rail below. A solid slab dropped over a screw
        #   is the one defect in this kit that stays invisible until something turns.
        Kit.Profile('Carriage.Nut', Steel, FrameAt((-0.100, Line, 0.240), (1.0, 0.0, 0.0),
                                                   (0.0, 0.0, 1.0)),
                    PolygonLoop([(-0.100, -0.100), (0.160, -0.100), (0.160, 0.100), (-0.100, 0.100)]),
                    0.200, Inner=CircleLoop(0.062, 20))
        for Index, Side in enumerate((-1.0, 1.0)):
            Slab(Kit, 'Carriage.Post%d' % (Index + 1), Dark, (Side * 0.830, 0.000, 1.195), 0.060,
                 0.200, 1.410, 0.010)
            Knee(Kit, 'Carriage.Stay%d' % (Index + 1), (Side * 0.860, 0.000, 0.490), (Side, 0.0, 0.0),
                 (0.0, 0.0, 1.0), 0.180, 0.300, 0.020, (-0.070, 0.070), Dark)
            Rollers(Kit, 'Bogie%d' % (Index + 1),
                    [(Side * 0.520, 0.020, 0.240), (Side * 0.520, 0.160, 0.240)], (0.0, 1.0, 0.0),
                    0.120, 0.070)
            for Step, Lane in enumerate((-0.030, 0.210)):
                Barrel(Kit, 'Carriage.Cheek%d%d' % (Index + 1, Step + 1), Dark,
                       (Side * 0.520, Lane, 0.240), (0.0, 1.0, 0.0), 0.075, 0.030,
                       Bore=0.020 + Slip, Segments=18)
            Rollers(Kit, 'Carriage.Guide%d' % (Index + 1),
                    [(Side * 0.790, 0.080, 0.900), (Side * 0.790, 0.080, 1.700)], (0.0, 0.0, 1.0),
                    0.030, 0.150)
        for Index, Lane in enumerate((-0.450, 0.450)):
            Slab(Kit, 'Carriage.Mount%d' % (Index + 1), Dark, (Lane, Back + 0.030, 0.600), 0.180,
                 0.120, 0.260, 0.014)

    #-- the slab itself, on the plug joint ----------------------------------------------------------------
    Kit.Joint('Plug', (0.0, 0.0, Mid), (0.0, 1.0, 0.0), 'Slide', 'Prismatic', (0.0, Unseat.Current),
              'the slab coming off its seal before it runs')
    with Kit.On('Plug'):
        Kit.Weld('Slab', 'Slab.*', 'Lamp.*', 'Sign.*', 'Plug*.Rod')
        Slab(Kit, 'Slab', 'RobotWhite', (0.0, 0.0, 1.460), 1.520, 0.280, 1.920, 0.014)
        Kit.Profile('Slab.Boss', Steel, FrameAt((0.0, -0.140, Mid), (0.0, -1.0, 0.0), (0.0, 0.0, 1.0)),
                    PolygonLoop([(Deck - Mid + 0.012, -Mouth + 0.012),
                                 (Crown - Mid - 0.012, -Mouth + 0.012),
                                 (Crown - Mid - 0.012, Mouth - 0.012),
                                 (Deck - Mid + 0.012, Mouth - 0.012)]), 0.024)
        for Index, Lane in enumerate((-0.560, 0.560)):
            Slab(Kit, 'Slab.Rib%d' % (Index + 1), 'PowderCoatGrey', (Lane, 0.158, 1.460), 0.080, 0.036,
                 1.760, 0.010)
        Chevrons(Kit, 'Slab.Hazard', (0.0, 0.134, 0.740), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 0.900,
                 0.220, 0.300)
        LampStrip(Kit, 'Lamp', (0.0, 0.146, 2.280), 0.860, 0.040, 0.070)
        Placard(Kit, 'Sign', (0.0, 0.136, 1.700), 0.320, 0.170)
        Porthole(Kit, 'Slab.Port', (0.0, 0.140, 1.980), (0.0, 1.0, 0.0), 0.110)

    #-- the plug rams stand on the carriage and push a rod that belongs to the slab ----------------------
    with Kit.On('Slide'):
        for Index, Lane in enumerate((-0.450, 0.450)):
            Thruster(Kit, 'Plug%d' % (Index + 1), (Lane, Back, 0.600), (0.0, -1.0, 0.0), Reach,
                     Unseat.Current, 0.0, 'Plug', Case=0.052, Bore=0.030)
            Hose(Kit, 'Feed%d' % (Index + 1), (Lane, Back + 0.020, 0.666), (0.0, 0.0, 1.0), 0.160)

    #-- the clips ------------------------------------------------------------------------------------------
    Cycle = Kit.Motion('Unplug and Run', 16.0, True, 'off the seal, along the wall, and back onto it')
    Seal = Kit.Motion('Seal Check', 7.0, True, 'the plug stroke on its own, which is the seal working')
    Cycle.Track('Plug', [(0.0, 0.0), (0.6, 0.0), (2.6, Unseat.Current), (12.6, Unseat.Current),
                         (15.2, 0.0), (16.0, 0.0)])
    Cycle.Track('Slide', [(0.0, 0.0), (3.0, 0.0), (7.2, Travel.Current), (8.6, Travel.Current),
                          (12.4, 0.0), (16.0, 0.0)])
    Cycle.Track('Screw', [(0.0, 0.0), (3.0, 0.0), (7.2, 1080.0), (8.6, 1080.0), (12.4, 0.0),
                          (16.0, 0.0)])
    Seal.Track('Plug', [(0.0, 0.0), (0.8, 0.0), (2.8, Unseat.Current), (4.4, Unseat.Current),
                        (6.4, 0.0), (7.0, 0.0)])

    Kit.Note('The screw turns three full revolutions for the run and the plug rams hold still while '
             'it does: the clip keyframes the unseat clear of the slide at both ends.')
    return Kit


#=======================================================================================================================
#                                           DOOR 5 — GUILLOTINE GATE
#=======================================================================================================================


def BuildGuillotineGate():
    """📝 A gate that goes straight up: a 1.26 m leaf in two channels, lifted 1.18 m by a pair of
       cylinders standing on the floor either side of it.

       The columns are nearly three metres tall for a one-metre opening, and that is the ram rule
       again, upside down. The leaf has to travel its own height to clear the hole, the cylinder has
       to be longer than its stroke, and the lifted leaf has to go somewhere — so the structure is
       the travel plus the leaf plus the gear, every time. Sluice gates, furnace doors and stage
       guillotines all look like this for the same arithmetic.

       The lifting arms reach forward past the guide channels rather than through them. A leaf that
       runs in a channel is a leaf whose edges are inside the frame, so anything bolted to the top of
       it that wants to reach the cylinders has to come out in front first — 40 mm of clearance in y,
       held all the way up the stroke."""
    Kit = Part(
        'GuillotineGate',
        'Guillotine Gate',
        'Vertical lift blast gate · 1.0 m x 1.1 m opening · a 1.26 m leaf in two full-height channels '
        'lifted 1.18 m by two floor-mounted rams · hazard striping and a lit head beam',
        'A vertical steel guillotine gate in a tall twin-column frame, white leaf with hazard stripes '
        'raised clear of the opening, two long chrome hydraulic rams standing either side.')

    Lift = Kit.Parameter('Leaf.Lift', 1.180, 0.400, 1.260, 'how far the leaf rises off its sill')

    Mouth, Deck, Crown = 0.500, 0.150, 1.250    # half the opening, its sill and its soffit
    Edge, Top = 0.560, 1.390                    # half the leaf, and the top of it when closed
    Mid = 0.850                                 # the back wall's own centre, which its loops come off

    #-- the frame: a sill on the floor, two full-height channels, a back wall and a head tie ------------
    Slab(Kit, 'Frame.Sill', Dark, (0.0, -0.075, 0.065), 2.000, 0.450, 0.130, 0.012)
    Kit.Profile('Frame.Wall', Dark, FrameAt((0.0, -0.270, Mid), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                RoundedRectangle(1.700, 1.400, 0.030), 0.180,
                Inner=PolygonLoop([(Deck - Mid, -Mouth), (Crown - Mid, -Mouth), (Crown - Mid, Mouth),
                                   (Deck - Mid, Mouth)]), ArcSegments=4)
    for Index, Side in enumerate((-1.0, 1.0)):
        Slab(Kit, 'Frame.Column%d' % (Index + 1), Dark, (Side * 0.610, 0.000, 1.515), 0.100, 0.200,
             2.770, 0.010)
        Slab(Kit, 'Frame.Plate%d' % (Index + 1), Steel, (Side * 0.860, 0.230, 0.020), 0.280, 0.280,
             0.040, 0.010)
    Slab(Kit, 'Frame.Tie', Dark, (0.0, 0.000, 2.990), 2.100, 0.200, 0.180, 0.014)
    Slab(Kit, 'Frame.Soffit', Gasket, (0.0, -0.080, 1.222), 1.060, 0.020, 0.056, 0.004)
    for Index, Side in enumerate((-1.0, 1.0)):
        Slab(Kit, 'Frame.Reveal%d' % (Index + 1), Gasket, (Side * 0.530, -0.080, 0.690), 0.060,
             0.020, 1.080, 0.004)
        BoltRing(Kit, 'Frame.Stud%d' % (Index + 1), 'BrushedSteel', (Side * 0.860, 0.230, 0.040),
                 (0.0, 0.0, 1.0), 0.106, 8, Head=0.018, Thick=0.016)
    #-- 📝 The pack has to overlap the sill by 10 mm. Stood beside it on its own pads it is a
    #   second island the inspector counts every pose, however obviously it belongs to the door.
    Slab(Kit, 'Power.Tank', 'PowderCoatGrey', (1.240, -0.060, 0.260), 0.500, 0.420, 0.520, 0.014)
    Barrel(Kit, 'Power.Motor', 'AnodizedBlue', (1.230, -0.060, 0.610), (1.0, 0.0, 0.0), 0.110,
           0.300, Segments=24)
    Barrel(Kit, 'Power.Pump', Steel, (1.455, -0.060, 0.610), (1.0, 0.0, 0.0), 0.080, 0.160,
           Segments=20)
    Slab(Kit, 'Power.Valve', 'AnodizedBlack', (1.240, 0.165, 0.580), 0.200, 0.140, 0.120, 0.008)
    Conduit(Kit, 'Power.Line1', [(1.270, 0.200, 0.600), (1.270, 0.330, 0.420),
                                 (0.900, 0.330, 0.330), (0.860, 0.290, 0.150)])
    Conduit(Kit, 'Power.Line2', [(1.210, 0.200, 0.600), (1.150, 0.330, 0.430),
                                 (-0.860, 0.330, 0.430), (-0.860, 0.290, 0.150)])
    LampStrip(Kit, 'Frame.Lamp', (0.0, -0.096, 1.330), 0.900, 0.040, 0.070, Glow)
    Placard(Kit, 'Frame.Sign', (-0.610, 0.094, 0.500), 0.200, 0.120)
    #-- 📝 A band laid on the face a Chevrons call sweeps AWAY from is a band inside the slab:
    #   100% buried, every time, and welding does not excuse burial the way it excuses overlap.
    Chevrons(Kit, 'Frame.Hazard', (0.0, 0.144, 0.074), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 1.900,
             0.110, 0.300)

    Static = ['Frame.*', 'Power.*']
    for Index, Side in enumerate((-1.0, 1.0)):
        Static.extend(['Hoist%d.Case' % (Index + 1), 'Hoist%d.Gland' % (Index + 1),
                       'Hoist%d.Cap' % (Index + 1), 'Feed%d.*' % (Index + 1)])

    #-- the leaf, and the two arms that reach out to the rods --------------------------------------------
    Kit.Joint('Leaf', (0.0, 0.0, Top), (0.0, 0.0, 1.0), None, 'Prismatic', (0.0, Lift.Current),
              'the leaf rising out of the opening')
    with Kit.On('Leaf'):
        Kit.Weld('Leaf', 'Leaf.*', 'Hoist*.Rod')
        Slab(Kit, 'Leaf', 'RobotWhite', (0.0, 0.0, 0.760), 2.0 * Edge, 0.120, 1.260, 0.012)
        for Step, Lane in enumerate((-0.330, 0.330)):
            Slab(Kit, 'Leaf.Rib%d' % (Step + 1), 'PowderCoatGrey', (Lane, 0.078, 0.760), 0.070, 0.036,
                 1.140, 0.008)
        Chevrons(Kit, 'Leaf.Hazard', (0.0, 0.052, 0.280), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 0.560,
                 0.220, 0.190)
        LampStrip(Kit, 'Leaf.Lamp', (0.0, 0.058, 1.240), 0.500, 0.030, 0.056, Glow)
        Placard(Kit, 'Leaf.Sign', (0.0, 0.056, 0.880), 0.300, 0.150)
        Porthole(Kit, 'Leaf.Port', (0.0, 0.060, 1.060), (0.0, 1.0, 0.0), 0.090)
        for Step, Side in enumerate((-1.0, 1.0)):
            Slab(Kit, 'Leaf.Glow%d' % (Step + 1), Glow, (Side * 0.500, 0.064, 0.760), 0.030, 0.020,
                 1.100, 0.004)
        for Step, Side in enumerate((-1.0, 1.0)):
            Kit.Revolve('Leaf.Eye%d' % (Step + 1), 'ForgedSteel',
                        Spindle((Side * 0.240, 0.000, 1.372), (0.0, 1.0, 0.0)),
                        TorusProfile(0.052, 0.018), 20)
        for Step, Side in enumerate((-1.0, 1.0)):
            #-- 📝 The arm meets the rod 190 mm clear of the gland. Only 70 mm of rod shows at
            #   rest on the first draft of this ram, and 54 of those are the gland itself —
            #   an arm that grips the tip grips the cylinder with it.
            Slab(Kit, 'Leaf.Riser%d' % (Step + 1), Steel, (Side * 0.490, 0.060, 1.495), 0.140,
                 0.240, 0.390, 0.010)
            Slab(Kit, 'Leaf.Arm%d' % (Step + 1), Steel, (Side * 0.700, 0.230, 1.630), 0.560,
                 0.120, 0.120, 0.010)
    for Index, Side in enumerate((-1.0, 1.0)):
        Thruster(Kit, 'Hoist%d' % (Index + 1), (Side * 0.860, 0.230, 0.070), (0.0, 0.0, 1.0),
                 1.560, 0.0, Lift.Current, 'Leaf', Case=0.062, Bore=0.036)
        Hose(Kit, 'Feed%d' % (Index + 1), (Side * 0.860, 0.292, 0.220), (0.0, 1.0, 0.0), 0.200)

    Kit.Weld(*Static)

    Open_ = Kit.Motion('Raise Gate', 9.0, True, 'the leaf all the way up and back down onto the sill')
    Crack = Kit.Motion('Crack Open', 6.0, True, 'a quarter lift, which is how a furnace door is vented')
    Open_.Track('Leaf', [(0.0, 0.0), (0.8, 0.0), (3.8, Lift.Current), (5.2, Lift.Current), (8.2, 0.0),
                         (9.0, 0.0)])
    Crack.Track('Leaf', [(0.0, 0.0), (0.6, 0.0), (2.2, 0.300), (3.6, 0.300), (5.4, 0.0), (6.0, 0.0)])

    Kit.Note('The leaf seats on its own sill when it is down and keeps both channel faces all the way '
             'up: the only thing that leaves the frame is the top of the arms.')
    return Kit


#=======================================================================================================================
#                                          DOOR 6 — SLAT LIFT SHUTTER
#=======================================================================================================================


def BuildSlatLiftShutter():
    """📝 A shutter whose curtain is five overlapping slats on five joints, stacking into the head as
       it opens.

       A rolling shutter is the one door in this set that cannot be modelled honestly, because the
       curtain bends and nothing in this kit does. A slat on a prismatic joint travels in a line and a
       slat on a revolute travels on a circle; a curtain coiling onto a drum does both at once, so the
       usual answer is to slide a rigid panel into a hood and hope nobody asks where 1.7 m of steel
       went. This is the straight-lift shutter instead, which is a real door type and an honest one:
       every slat has its own stroke, the bottom one travels furthest, and they pack under the head.

       The overlap is what makes it a curtain rather than a ladder. Slats alternate between two layers
       48 mm apart, so each one laps 10 mm over its neighbour with no two bodies ever touching — shut,
       stacked, and at every pose in between."""
    Kit = Part(
        'SlatLiftShutter',
        'Slat Lift Shutter',
        'Straight-lift slat shutter · 1.6 m x 0.96 m opening · five overlapping slats on two layers, '
        'each with its own stroke · two 1.2 m rams in the head · stacks into the frame as it lifts',
        'A sci-fi slat shutter part raised over a loading hatch, five white and grey slats stacked '
        'under the head of a dark frame, with two chrome hydraulic rams down the sides.')

    Draw = Kit.Parameter('Slat.Draw', 1.010, 0.400, 1.060, 'how far the bottom slat lifts')

    Mouth, Deck = 0.800, 0.140                  # half the opening, and the bottom of the curtain
    Pitch, Pack = 0.200, 0.110                  # the slats' spacing shut, and stacked
    Tall, Lane = 0.210, 0.048                   # one slat, and the gap between the two layers
    Stand, Reach = 2.560, 2.315                 # where the rams hang from, and how far they reach

    #-- the frame: a sill, two guide channels the slats run in, and the head the rams hang off ----------
    Slab(Kit, 'Frame.Sill', Dark, (0.0, -0.060, 0.050), 2.300, 0.460, 0.100, 0.012)
    Kit.Profile('Frame.Wall', Dark, FrameAt((0.0, -0.240, 1.000), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                RoundedRectangle(2.000, 2.200, 0.030), 0.160,
                Inner=PolygonLoop([(Deck - 1.000, -Mouth), (0.100, -Mouth), (0.100, Mouth),
                                   (Deck - 1.000, Mouth)]), ArcSegments=4)
    for Index, Side in enumerate((-1.0, 1.0)):
        Slab(Kit, 'Frame.Channel%d' % (Index + 1), Dark, (Side * 0.850, 0.020, 1.250), 0.100, 0.160,
             2.300, 0.010)
        Slab(Kit, 'Frame.Glow%d' % (Index + 1), Glow, (Side * 0.850, 0.104, 1.250), 0.050, 0.016,
             2.200, 0.004)
    Slab(Kit, 'Frame.Head', Dark, (0.0, 0.090, 2.490), 2.300, 0.300, 0.180, 0.014)
    for Index, Side in enumerate((-1.0, 1.0)):
        Slab(Kit, 'Frame.Reveal%d' % (Index + 1), Gasket, (Side * 0.830, -0.070, 1.190), 0.060,
             0.020, 2.080, 0.004)
        Barrel(Kit, 'Gear.Block%d' % (Index + 1), Steel, (Side * 0.980, 0.300, 2.420),
               (1.0, 0.0, 0.0), 0.070, 0.090, Segments=20)
        Barrel(Kit, 'Gear.Drum%d' % (Index + 1), 'AnodizedBlack', (Side * 0.780, 0.300, 2.420),
               (1.0, 0.0, 0.0), 0.110, 0.140, Bore=0.036 + Slip, Segments=24)
    Shaft(Kit, 'Gear.Shaft', 'BrushedSteel', (-1.040, 0.300, 2.420), (1.0, 0.0, 0.0), 0.034, 2.080)
    Slab(Kit, 'Gear.Bracket', Dark, (0.0, 0.270, 2.360), 2.060, 0.080, 0.060, 0.008)
    LampStrip(Kit, 'Frame.Lamp', (0.0, -0.096, 1.900), 1.200, 0.040, 0.070, Glow)
    Placard(Kit, 'Frame.Sign', (-0.620, 0.234, 2.490), 0.240, 0.130)
    Chevrons(Kit, 'Frame.Hazard', (0.0, 0.164, 0.050), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 2.100,
             0.100, 0.300)

    Static = ['Frame.*', 'Gear.*']
    for Index in range(2):
        Static.extend(['Hoist%d.Case' % (Index + 1), 'Hoist%d.Gland' % (Index + 1),
                       'Hoist%d.Cap' % (Index + 1), 'Feed%d.*' % (Index + 1)])

    #-- five slats, two layers, each with its own stroke --------------------------------------------------
    for Index in range(5):
        Name = 'Slat%d' % (Index + 1)
        Low = Deck + Index * Pitch              # the bottom edge of this slat, shut
        Rest = Deck + 4 * Pitch + Tall - 0.060 + Index * Pack
        Lay = 0.000 if Index % 2 == 0 else Lane
        Kit.Joint(Name, (0.0, Lay, Low), (0.0, 0.0, 1.0), None, 'Prismatic', (0.0, Rest - Low),
                  'slat %d lifting into the stack' % (Index + 1))
        with Kit.On(Name):
            Kit.Weld(Name, '%s.*' % Name, 'Hoist*.Rod' if Index == 0 else '%s.Nothing' % Name)
            Slab(Kit, Name, 'RobotWhite' if Index % 2 == 0 else 'PowderCoatGrey',
                 (0.0, Lay, Low + 0.5 * Tall), 2.0 * Mouth, 0.044, Tall, 0.008)
            #-- 📝 The weather lip goes on the BACK of a near slat and the FRONT of a far one.
            #   There are only 4 mm between the two layers, so a lip that always stands forward
            #   is a lip that always stands in its neighbour.
            Slab(Kit, '%s.Lip' % Name, Glow if Index % 2 else Steel,
                 (0.0, Lay - 0.030 if Index % 2 == 0 else Lay + 0.030, Low + 0.5 * Tall), 1.500,
                 0.016, 0.060, 0.006)
            if Index % 2 == 0:
                #-- A dark seam band low on every near slat's face. It sits in the clear middle of
                #   the slat (the lap zones are the top and bottom 10 mm), so no neighbour's lip
                #   or face ever reaches it, stacked or shut.
                Slab(Kit, '%s.Band' % Name, 'AnodizedBlack', (0.0, Lay + 0.026, Low + 0.060), 1.500,
                     0.008, 0.030, 0.004)
            Barrel(Kit, '%s.Knuckle' % Name, Steel, (0.0, Lay, Low + 0.022), (1.0, 0.0, 0.0),
                   0.020, 1.560, Segments=16)
            for Step, Side in enumerate((-1.0, 1.0)):
                #-- 📝 Packed, the caps on neighbouring slats share 100 mm of height, so the
                #   only thing keeping them apart is the 48 mm between layers. A 50 mm cap
                #   spans that gap; a 38 mm one leaves 10 mm of daylight on either side.
                Slab(Kit, '%s.Cap%d' % (Name, Step + 1), Steel, (Side * 0.770,
                     Lay - 0.016 if Index % 2 == 0 else Lay + 0.016,
                     Low + 0.5 * Tall), 0.060, 0.038, Tall - 0.020, 0.006)
            if Index == 0:
                #-- 📝 Only the bottom slat is driven, and its arms have to get out past the guide
                #   channels before they can reach the rods — the same 40 mm of daylight in y that
                #   every lifted leaf in this department needs.
                for Step, Side in enumerate((-1.0, 1.0)):
                    #-- 📝 Stacked, only the bottom 110 mm of slat 1 is still clear of slat 2,
                    #   so that is the whole budget for a riser standing in front of the
                    #   curtain: 90 mm of plate at the very bottom edge of the leaf.
                    Slab(Kit, '%s.Riser%d' % (Name, Step + 1), Steel, (Side * 0.740, 0.070, 0.190),
                         0.120, 0.220, 0.090, 0.008)
                    Slab(Kit, '%s.Arm%d' % (Name, Step + 1), Steel, (Side * 0.890, 0.160, 0.220),
                         0.380, 0.080, 0.110, 0.008)

    for Index, Side in enumerate((-1.0, 1.0)):
        Thruster(Kit, 'Hoist%d' % (Index + 1), (Side * 1.020, 0.160, Stand), (0.0, 0.0, -1.0), Reach,
                 Draw.Current, 0.0, 'Slat1', Case=0.058, Bore=0.034)
        Hose(Kit, 'Feed%d' % (Index + 1), (Side * 1.078, 0.160, 2.400), (Side, 0.0, 0.0), 0.200)

    Kit.Weld(*Static)

    Lift = Kit.Motion('Lift Shutter', 11.0, True, 'the whole curtain up into the head and back down')
    Vent = Kit.Motion('Vent', 6.0, True, 'a quarter of the stroke, which is all a cooling vent needs')
    for Index in range(5):
        Name = 'Slat%d' % (Index + 1)
        Throw = Deck + 4 * Pitch + Tall - 0.060 + Index * Pack - (Deck + Index * Pitch)
        Lift.Track(Name, [(0.0, 0.0), (0.9, 0.0), (4.4, Throw), (6.0, Throw), (10.1, 0.0),
                          (11.0, 0.0)])
        Vent.Track(Name, [(0.0, 0.0), (0.6, 0.0), (2.2, 0.25 * Throw), (3.8, 0.25 * Throw),
                          (5.4, 0.0), (6.0, 0.0)])

    Kit.Note('Five strokes, all different: the bottom slat travels 1010 mm and the top one 650, which '
             'is what makes the curtain pack instead of just sliding up as one piece.')
    return Kit


#=======================================================================================================================
#                                              DOOR 7 — VAULT DOOR
#=======================================================================================================================


def BuildVaultDoor():
    """📝 A strongroom door: a 1.36 m leaf on a three-knuckle pier, with eight hydraulic bolts
       throwing out of both edges into pockets in the frame lining.

       The boltwork is the reason the leaf is 340 mm thick. A bolt has to live somewhere when it is
       withdrawn, and it cannot live inside a solid slab — a solid that spends half the clip wholly
       inside another solid is exactly what the inspector calls BURIED. So the leaf is built the way
       a real vault door is built: a face slab, a back plate 300 mm behind it, and a cavity between
       them with the crossheads and the rams in it. The mechanism is visible from the side because
       there is nowhere else for it to be.

       The hinge geometry is the other half of the problem. A plug that fills its opening cannot
       swing out of it, so the plug is 120 mm narrower than the hole and the pivot stands outboard
       of the jamb. The rule that falls out of the arithmetic is simple: measured from the hinge
       axis, the plug's own face has to be FURTHER out than the lining's face, or the two sweep
       through each other somewhere in the first ten degrees."""
    Kit = Part(
        'VaultDoor',
        'Vault Door',
        'Hydraulic strongroom door · 1.42 m x 1.90 m hole · a 340 mm leaf with a 300 mm plug, eight '
        'bolts on two crossheads thrown by two rams in the leaf cavity · three-knuckle hinge pier',
        'A heavy white vault door standing open on a massive steel hinge pier, eight chrome locking '
        'bolts thrown out of the edges of its stepped plug, a red handwheel on the face.')

    Throw = Kit.Parameter('Bolt.Throw', 0.195, 0.060, 0.210, 'how far each bolt stands out of the edge')
    Swing = Kit.Parameter('Leaf.Swing', 85.0, 15.0, 92.0, 'how far the leaf comes off the frame')

    Sill, Head, Mouth = 0.100, 2.000, 0.710     # the hole through the arch
    Clear_, Deep = 0.560, 0.420                 # the lined opening, and how deep the arch is
    Plug, Skin = 0.500, 0.300                   # half the plug, and how far it stands behind the leaf
    Axis_ = (-0.840, 0.340)                     # the hinge, outboard of the jamb and up at the face
    Lanes = (0.440, 0.880, 1.320, 1.760)        # the four bolt heights
    Pocket = 0.062                              # half the gap left in the lining for a bolt

    #-- the arch, and a lining broken into blocks so the gaps between them are the bolt pockets -------
    Kit.Profile('Frame.Arch', Dark, FrameAt((0.0, -Deep, 1.150), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                RoundedRectangle(2.300, 2.180, 0.040), Deep,
                Inner=PolygonLoop([(Sill - 1.150, -Mouth), (Head - 1.150, -Mouth),
                                   (Head - 1.150, Mouth), (Sill - 1.150, Mouth)]), ArcSegments=4)
    Edges = [Sill]
    for Height in Lanes:
        Edges.extend([Height - Pocket, Height + Pocket])
    Edges.append(Head)
    Courses = [(Edges[Index], Edges[Index + 1]) for Index in range(0, len(Edges), 2)]
    for Side in (-1.0, 1.0):
        Hand = 1 if Side > 0.0 else 2
        for Step, (Low, High) in enumerate(Courses):
            Slab(Kit, 'Frame.Lining%d%d' % (Hand, Step + 1), Dark,
                 (Side * 0.5 * (Clear_ + Mouth), -0.5 * Deep, 0.5 * (Low + High)),
                 Mouth - Clear_, Deep, High - Low, 0.008)
    Slab(Kit, 'Frame.Pier', Dark, (-1.020, 0.020, 1.150), 0.120, 0.880, 2.300, 0.014)
    Shaft(Kit, 'Frame.Pin', 'BrushedSteel', (Axis_[0], Axis_[1], 0.0), (0.0, 0.0, 1.0), 0.045, 2.300)
    for Step, Height in enumerate((0.300, 1.050, 1.800)):
        Barrel(Kit, 'Frame.Knuckle%d' % (Step + 1), Steel, (Axis_[0], Axis_[1], Height),
               (0.0, 0.0, 1.0), 0.130, 0.220, Bore=0.045 + Slip, Segments=22)
    LampStrip(Kit, 'Frame.Lamp', (0.0, -0.014, 2.200), 1.400, 0.040, 0.080, Glow)
    Placard(Kit, 'Frame.Sign', (0.880, -0.014, 1.300), 0.260, 0.140)
    #-- 📝 The striping goes OUTBOARD of the leaf, not across the sill: the one band of arch the
    #   leaf never covers is the 380 mm of jamb beyond its own edge.
    for Index, Side in enumerate((-1.0, 1.0)):
        Chevrons(Kit, 'Frame.Hazard%d' % (Index + 1), (Side * 0.885, 0.000, 0.050),
                 (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 0.360, 0.100, 0.180)

    #-- the leaf: a face slab, a plug back plate, and the cavity between them that holds the gear -----
    Kit.Joint('Leaf', (Axis_[0], Axis_[1], 0.0), (0.0, 0.0, 1.0), None, 'Revolute',
              (0.0, Swing.Current), 'the leaf coming off the frame')
    with Kit.On('Leaf'):
        #-- 📝 The leaf's weld group is declared before the rams, not after: each Thruster brings its
        #   own group, and whichever is declared last wins the captions they both claim.
        Kit.Weld('Leaf', 'Leaf.*', 'Throw1.Case', 'Throw1.Gland', 'Throw1.Cap', 'Throw1.Feed.*',
                 'Throw2.Case', 'Throw2.Gland', 'Throw2.Cap', 'Throw2.Feed.*')
        Slab(Kit, 'Leaf', 'PowderCoatWhite', (0.0, 0.170, 1.080), 1.360, 0.340, 2.080, 0.018)
        Slab(Kit, 'Leaf.Plug', 'PowderCoatGrey', (0.0, -0.250, 1.050), 2.0 * Plug, 0.100, 1.820, 0.012)
        for Step, Height in enumerate((0.170, 1.930)):
            Slab(Kit, 'Leaf.Shut%d' % (Step + 1), Steel, (0.0, -0.100, Height), 2.0 * Plug, 0.200,
                 0.060, 0.008)
        for Side in (-1.0, 1.0):
            Hand = 1 if Side > 0.0 else 2
            for Step, (Low, High) in enumerate(Courses):
                if High < 0.140 or Low > 1.960:
                    continue
                Base, Top = max(Low, 0.140), min(High, 1.960)
                Slab(Kit, 'Leaf.Rail%d%d' % (Hand, Step + 1), Steel,
                     (Side * (Plug - 0.020), -0.100, 0.5 * (Base + Top)), 0.040, 0.200, Top - Base,
                     0.006)
            for Step, Height in enumerate(Lanes):
                Barrel(Kit, 'Leaf.Guide%d%d' % (Hand, Step + 1), Steel,
                       (Side * 0.430, -0.045 if Side > 0.0 else -0.155, Height), (1.0, 0.0, 0.0),
                       0.072, 0.080, Bore=0.045 + Slip, Segments=18)
        for Step, Side in enumerate((-1.0, 1.0)):
            Slab(Kit, 'Leaf.Rib%d' % (Step + 1), 'AnodizedBlack', (Side * 0.520, 0.360, 1.080), 0.100,
                 0.040, 1.840, 0.008)
            Barrel(Kit, 'Leaf.Knuckle%d' % (Step + 1), Steel, (Axis_[0], Axis_[1], 0.675 + Step * 0.750),
                   (0.0, 0.0, 1.0), 0.110, 0.280, Bore=0.045 + Slip, Segments=22)
            #-- 📝 The strap starts ON the hinge axis and reaches inboard. A strap that overhangs the
            #   axis puts steel behind the pivot, and everything behind the pivot swings into the pier.
            Slab(Kit, 'Leaf.Strap%d' % (Step + 1), Steel, (-0.670, Axis_[1], 0.675 + Step * 0.750),
                 0.220, 0.080, 0.130, 0.010)
        #-- 📝 A spigot sunk into a big flat face is INVISIBLE to the pair test: the shared box
        #   stops exactly at the face, so the slab has no sampled skin inside it and the wheel
        #   reads as a detached island. The cure is a boss seated ON the face — two coincident
        #   planes are the one contact the inspector reads without any help at all.
        Barrel(Kit, 'Leaf.Boss', Steel, (0.0, 0.380, 1.050), (0.0, 1.0, 0.0), 0.150, 0.080,
               Bore=0.085 + Slip, Segments=26)
        HandWheel(Kit, 'Leaf.Wheel', (0.0, 0.400, 1.050), (0.0, 1.0, 0.0), 0.260, 5, 0.140)
        Barrel(Kit, 'Leaf.Dial', 'TurnedBrass', (0.0, 0.350, 1.620), (0.0, 1.0, 0.0), 0.130, 0.060,
               Segments=28)
        #-- A knurl band drawn at its barrel's own radius is a band inside the barrel: the grip
        #   has to stand proud of the dial it turns, and be a ring rather than a disc.
        Knurl(Kit, 'Leaf.Dial.Grip', (0.0, 0.332, 1.620), (0.0, 1.0, 0.0), 0.142, 0.040, 36,
              0.005, 'TurnedBrass', Bore=0.126)
        Placard(Kit, 'Leaf.Sign', (0.0, 0.334, 0.500), 0.340, 0.160)
        Chevrons(Kit, 'Leaf.Hazard', (0.0, 0.342, 0.180), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 1.200,
                 0.170, 0.300)
        LampStrip(Kit, 'Leaf.Lamp', (0.0, 0.348, 1.960), 0.900, 0.030, 0.060, Glow)
        Porthole(Kit, 'Leaf.Port', (0.0, 0.340, 1.840), (0.0, 1.0, 0.0), 0.090)

        #-- the boltwork: one crosshead a side, four bolts on it, one ram pushing it from across -------
        for Step, Side in enumerate((-1.0, 1.0)):
            Name = 'Bolt%d' % (Step + 1)
            Lane = -0.155 if Side < 0.0 else -0.045
            Kit.Joint(Name, (Side * 0.285, Lane, 1.050), (Side, 0.0, 0.0), 'Leaf', 'Prismatic',
                      (-Throw.Current, 0.0), 'the %s boltwork withdrawing'
                      % ('left' if Side < 0.0 else 'right'))
            with Kit.On(Name):
                Kit.Weld('%s.*' % Name, 'Throw%d.Rod' % (Step + 1))
                Slab(Kit, '%s.Cross' % Name, Steel, (Side * 0.285, Lane, 1.100), 0.090, 0.060, 1.440,
                     0.008)
                for Count, Height in enumerate(Lanes):
                    Kit.Cylinder('%s.Pin%d' % (Name, Count + 1), Rod,
                                 Spindle((Side * (Plug - 0.195), Lane, Height), (Side, 0.0, 0.0)),
                                 0.045, Throw.Current + 0.195, Segments=16)
            #-- 📝 The ram reaches across the leaf from the far side, because a cylinder mounted
            #   behind its own crosshead is a cylinder the crosshead retracts into.
            Thruster(Kit, 'Throw%d' % (Step + 1), (-Side * 0.400, Lane, 1.400 - Step * 0.700),
                     (Side, 0.0, 0.0), 0.685, Throw.Current, 0.0, Name, Case=0.058, Bore=0.032)
            Hose(Kit, 'Throw%d.Feed' % (Step + 1), (-Side * 0.400, Lane, 1.460 - Step * 0.700),
                 (0.0, 0.0, 1.0), 0.180)

    Kit.Weld('Frame.*')

    Unlock = Kit.Motion('Withdraw Bolts', 8.0, True, 'all eight bolts in and back out again')
    Open_ = Kit.Motion('Open Vault', 18.0, True, 'bolts, then the leaf, then both back')
    for Step in range(2):
        Name = 'Bolt%d' % (Step + 1)
        Unlock.Track(Name, [(0.0, 0.0), (0.7, 0.0), (3.0, -Throw.Current), (4.6, -Throw.Current),
                            (7.3, 0.0), (8.0, 0.0)])
        Open_.Track(Name, [(0.0, 0.0), (0.9, 0.0), (3.9, -Throw.Current), (15.4, -Throw.Current),
                           (17.6, 0.0), (18.0, 0.0)])
    Open_.Track('Leaf', [(0.0, 0.0), (4.3, 0.0), (9.0, Swing.Current), (10.6, Swing.Current),
                         (15.2, 0.0), (18.0, 0.0)])

    Kit.Note('Measured from the hinge, the plug face stands 340 mm out and the lining face 280 mm: '
             'that 60 mm is the whole reason the door can open, and it is why the plug is narrower '
             'than the hole it fills.')
    return Kit


#=======================================================================================================================
#                                           DOOR 8 — PERSONNEL HATCH
#=======================================================================================================================


def BuildPersonnelHatch():
    """📝 The door a person actually walks through: a quick-acting hatch where one rotary rod throws
       three wedge dogs at once, turned by a rack and a small ram on the face of the leaf.

       This is the mechanism every ship's door and every airlock man-door uses, and it is worth
       building once properly. The ram is linear, the dogs are rotary, and the thing between them is
       a rack on a prismatic joint meshing with a pinion on a revolute one. Three links, driven in
       step by the clip: 110 mm of rack is 90 degrees of rod, because the pinion is 70 mm in radius
       and that is what the circumference says.

       The dogs swing in a horizontal plane, so the keeps they lock under have to be ABOVE them, not
       in front. A keep placed in front of a dog that rotates about a vertical axis is a keep the dog
       swings straight through — which is the sort of thing a drawing hides and a pose audit does
       not."""
    Kit = Part(
        'PersonnelHatch',
        'Personnel Hatch',
        'Quick-acting personnel hatch · 0.70 m x 1.70 m opening over a 140 mm coaming · three wedge '
        'dogs on one rotary rod, driven by a rack and a 110 mm ram · hinge pier and bolted footings',
        'A white quick-acting ship hatch on a steel coaming frame, three wedge dogs on a vertical '
        'rod down the leading edge, a small chrome ram and rack across the face of the leaf.')

    Turn = Kit.Parameter('Dog.Turn', -90.0, -120.0, -30.0, 'how far the rod winds the dogs clear')
    Swing = Kit.Parameter('Leaf.Swing', -88.0, -110.0, -20.0, 'how far the hatch stands open')

    Mouth, Step_, Head = 0.350, 0.140, 1.840    # half the opening, the coaming, and the soffit
    Rod_, Lane = -0.300, 0.100                  # where the latch rod stands on the face of the leaf
    Pinion, Shift = 0.070, 0.110                # the pinion, and the rack travel that turns it 90
    Axis_ = (0.560, 0.100)                      # the hinge, outboard of the leaf and clear of its face
    Dogs = (0.420, 0.980, 1.540)                # the three dog heights

    #-- the coaming frame, on footings, with a keep hanging over each dog ------------------------------
    Slab(Kit, 'Frame.Coaming', Dark, (0.0, -0.080, 0.070), 1.240, 0.160, Step_, 0.014)
    Slab(Kit, 'Frame.Lintel', Dark, (0.0, -0.080, 1.910), 1.240, 0.160, 0.140, 0.014)
    for Index, Side in enumerate((-1.0, 1.0)):
        Slab(Kit, 'Frame.Jamb%d' % (Index + 1), Dark, (Side * 0.485, -0.080, 0.990), 0.270, 0.160,
             1.980, 0.012)
        Footing(Kit, 'Foot%d' % (Index + 1), (Side * 0.485, -0.080), 0.280, 0.400, 0.050, 0.240, 0.080)
    #-- 📝 A dog that swings in plan locks UNDER its keep. The leg stands clear of the dog's tip and
    #   the plate overhangs it from above, so the dog has 12 mm of daylight through the whole sweep.
    for Index, Height in enumerate(Dogs):
        Slab(Kit, 'Frame.Keep%d' % (Index + 1), Steel, (-0.490, 0.120, Height + 0.055), 0.120, 0.160,
             0.040, 0.006)
        Slab(Kit, 'Frame.Keep%d.Leg' % (Index + 1), Dark, (-0.520, 0.100, Height - 0.015), 0.060,
             0.200, 0.180, 0.008)
    LampStrip(Kit, 'Frame.Lamp', (0.0, -0.008, 1.950), 0.700, 0.034, 0.060, Glow)
    Placard(Kit, 'Frame.Sign', (-0.500, -0.008, 0.700), 0.200, 0.120)
    Chevrons(Kit, 'Frame.Hazard', (0.0, -0.080, Step_), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 1.100,
             0.130, 0.260)
    #-- 📝 The pier is set back 80 mm behind the knuckles it carries. Brought flush to the axis it
    #   stands in the arc the leaf's own straps sweep, and a strap sweeps 88 degrees of it.
    Slab(Kit, 'Frame.Pier', Dark, (0.720, 0.030, 0.990), 0.160, 0.380, 1.980, 0.012)
    Shaft(Kit, 'Frame.Pin', 'BrushedSteel', (Axis_[0], Axis_[1], 0.060), (0.0, 0.0, 1.0), 0.028,
          1.800)
    for Index, Height in enumerate((0.300, 0.960, 1.620)):
        Barrel(Kit, 'Frame.Knuckle%d' % (Index + 1), Steel, (Axis_[0], Axis_[1], Height),
               (0.0, 0.0, 1.0), 0.110, 0.200, Bore=0.028 + Slip, Segments=22)

    #-- the leaf -----------------------------------------------------------------------------------
    Kit.Joint('Leaf', (Axis_[0], Axis_[1], 0.0), (0.0, 0.0, 1.0), None, 'Revolute',
              (Swing.Current, 0.0), 'the hatch swinging out of its coaming')
    with Kit.On('Leaf'):
        Kit.Weld('Leaf', 'Leaf.*', 'Latch.Case', 'Latch.Gland', 'Latch.Cap', 'Latch.Feed.*')
        Slab(Kit, 'Leaf', 'RobotWhite', (0.0, 0.030, 0.990), 0.800, 0.060, 1.820, 0.030)
        Slab(Kit, 'Leaf.Kick', 'AnodizedBlack', (0.0, 0.070, 0.240), 0.700, 0.020, 0.240, 0.010)
        for Index, Height in enumerate((1.300, 1.700)):
            Slab(Kit, 'Leaf.Rib%d' % (Index + 1), Steel, (0.040, 0.072, Height), 0.620, 0.024, 0.070,
                 0.008)
        #-- The leaf's knuckles are smaller than the frame's and interleave with them in z: two
        #   halves of a hinge drawn at the same height are two halves in the same air.
        for Index, Height in enumerate((0.630, 1.290)):
            Barrel(Kit, 'Leaf.Knuckle%d' % (Index + 1), Steel, (Axis_[0], Axis_[1], Height),
                   (0.0, 0.0, 1.0), 0.070, 0.240, Bore=0.028 + Slip, Segments=20)
            Slab(Kit, 'Leaf.Strap%d' % (Index + 1), Steel, (0.430, 0.090, Height), 0.140, 0.100,
                 0.140, 0.010)
        for Index, Height in enumerate((0.240, 0.700, 1.260, 1.680)):
            Barrel(Kit, 'Leaf.Bearing%d' % (Index + 1), Steel, (Rod_, Lane, Height), (0.0, 0.0, 1.0),
                   0.048, 0.070, Bore=0.022 + Slip, Segments=18)
        Slab(Kit, 'Leaf.Mount', Steel, (-0.368, 0.120, 1.340), 0.064, 0.160, 0.130, 0.008)
        LampStrip(Kit, 'Leaf.Lamp', (0.040, 0.070, 1.520), 0.400, 0.026, 0.050, Glow)
        Placard(Kit, 'Leaf.Sign', (0.040, 0.054, 0.880), 0.260, 0.130)
        Porthole(Kit, 'Leaf.Port', (-0.050, 0.060, 1.050), (0.0, 1.0, 0.0), 0.085)

        #-- the rod: three dogs, a pinion and a handle, all on one revolute -------------------------
        Kit.Joint('Rod', (Rod_, Lane, 0.0), (0.0, 0.0, 1.0), 'Leaf', 'Revolute', (Turn.Current, 0.0),
                  'the rod winding all three dogs off their keeps at once')
        with Kit.On('Rod'):
            Kit.Weld('Rod.*')
            Kit.Cylinder('Rod', Steel, Spindle((Rod_, Lane, 0.200), (0.0, 0.0, 1.0)), 0.022, 1.660,
                         Segments=16)
            for Index, Height in enumerate(Dogs):
                Slab(Kit, 'Rod.Dog%d' % (Index + 1), 'SignalRed', (Rod_ - 0.085, Lane, Height), 0.170,
                     0.044, 0.046, 0.008)
            Barrel(Kit, 'Rod.Pinion', Steel, (Rod_, Lane, 1.200), (0.0, 0.0, 1.0), Pinion, 0.050,
                   Segments=26)
            Knurl(Kit, 'Rod.Pinion.Teeth', (Rod_, Lane, 1.176), (0.0, 0.0, 1.0), Pinion + 0.004,
                  0.048, 18, 0.004, Steel, Bore=Pinion - 0.006)
            Slab(Kit, 'Rod.Handle', 'SignalRed', (Rod_ - 0.065, Lane, 1.800), 0.130, 0.040, 0.044,
                 0.008)
            Barrel(Kit, 'Rod.Grip', 'GripRubber', (Rod_ - 0.110, Lane, 1.800), (0.0, 1.0, 0.0), 0.032,
                   0.100, Segments=18)

        #-- the rack, and the ram that drives it ----------------------------------------------------
        Kit.Joint('Rack', (0.0, Lane + Pinion, 1.200), (1.0, 0.0, 0.0), 'Leaf', 'Prismatic',
                  (0.0, Shift), 'the rack winding the pinion round')
        with Kit.On('Rack'):
            Kit.Weld('Rack.*', 'Latch.Rod')
            Slab(Kit, 'Rack.Bar', Steel, (-0.190, Lane + Pinion + 0.050, 1.200), 0.480, 0.040,
                 0.060, 0.006)
            #-- 📝 Teeth that MESH are teeth that interpenetrate. Six millimetres of backlash is
            #   what the eye reads as a gear train and what the pair test reads as two bodies.
            Tooth = Kit.Prism('Rack.Tooth', Steel,
                              FrameAt((-0.400, Lane + Pinion + 0.036, 1.200), (0.0, -1.0, 0.0),
                                      (0.0, 0.0, 1.0)), 0.014, 3, 0.020)
            Kit.Linear(Tooth, 16, (1.0, 0.0, 0.0), 0.028)
            Slab(Kit, 'Rack.Arm', Steel, (0.030, Lane + 0.105, 1.285), 0.080, 0.070, 0.230, 0.006)
        Thruster(Kit, 'Latch', (-0.320, 0.192, 1.340), (1.0, 0.0, 0.0), 0.360, 0.0, Shift, 'Rack',
                 Case=0.046, Bore=0.026)
        Hose(Kit, 'Latch.Feed', (-0.150, 0.238, 1.340), (0.0, 1.0, 0.0), 0.160)

    Kit.Weld('Frame.*', 'Foot1.*', 'Foot2.*')

    Free = Kit.Motion('Unlatch', 7.0, True, 'the three dogs off their keeps and back on')
    Open_ = Kit.Motion('Open Hatch', 15.0, True, 'unlatch, swing, and shut it again')
    Free.Track('Rod', [(0.0, 0.0), (0.6, 0.0), (2.6, Turn.Current), (4.0, Turn.Current), (6.4, 0.0),
                       (7.0, 0.0)])
    Free.Track('Rack', [(0.0, 0.0), (0.6, 0.0), (2.6, Shift), (4.0, Shift), (6.4, 0.0), (7.0, 0.0)])
    Open_.Track('Rod', [(0.0, 0.0), (0.8, 0.0), (3.2, Turn.Current), (12.0, Turn.Current),
                        (14.4, 0.0), (15.0, 0.0)])
    Open_.Track('Rack', [(0.0, 0.0), (0.8, 0.0), (3.2, Shift), (12.0, Shift), (14.4, 0.0),
                         (15.0, 0.0)])
    Open_.Track('Leaf', [(0.0, 0.0), (3.6, 0.0), (7.2, Swing.Current), (8.6, Swing.Current),
                         (11.6, 0.0), (15.0, 0.0)])

    Kit.Note('Rack and pinion are driven by two tracks in step rather than by contact: 110 mm of '
             'rack against 90 degrees of rod is the pinion radius doing its job, and the clip is '
             'where that relationship is written down.')
    return Kit


#=======================================================================================================================
#                                          DOOR 9 — CANTILEVER VEHICLE GATE
#=======================================================================================================================


def BuildCantileverGate():
    """📝 A 4.6 m vehicle gate that crosses a 2.2 m opening without touching the ground in it: the
       beam runs on two bogies at one side and everything in front of them is cantilevered.

       The counterweight tail is the whole idea. A gate carried at two points near one end can only
       span an opening if there is enough gate behind those points to balance what hangs in front,
       which is why a cantilever gate is always about twice the width of the hole it fills. Drawn
       without the tail it looks like it is about to topple, and it would be.

       The track is the bottom member of the gate and the infill sits on top of it. That is not a
       drawing convention, it is the only arrangement that works: the bogies stand still while the
       whole length of the gate passes over them, so anything hanging below the beam is something
       the gate tears off its own pier on the first opening.

       Everything that holds the ram up has to live beyond the end of the gate's travel for the same
       reason, which is why the two gantry legs stand at the far end, behind the point the gate's lug
       ever reaches, and why they carry the ram from underneath rather than wrapping its axis.

       The drive is two stages because 2.3 m of travel will not come out of one cylinder: a single
       stage needs about two and a half times its stroke in overall length. Stage two is a child of
       stage one in the rig, so their travels add exactly the way the steel does."""
    Kit = Part(
        'CantileverGate',
        'Cantilever Vehicle Gate',
        'Cantilever sliding vehicle gate · 2.2 m clear opening · a 4.6 m beam on two bogies with a '
        'counterweight tail · two-stage telescopic ram for 2.3 m of travel · nothing on the ground',
        'A white sci-fi cantilever gate half open across a vehicle entrance, its long steel beam '
        'running on bogie trucks on a low pier, with a telescopic hydraulic ram on a gantry above.')

    Run = Kit.Parameter('Gate.Run', 2.300, 0.400, 2.400, 'how far the gate draws back')

    Mouth, Beam = 2.200, 4.600                  # the clear opening, and the whole gate
    Middle, Axle = 0.900, 0.760                 # the beam centre when shut, and the bogie axle
    Soffit = Axle + 0.072                       # the underside of the gate's own track
    Lift = 2.450                                # the ram's axis, clear over the top of the gate

    #-- the pier: a low plinth, one tall column for the gantry, and nothing in the opening ----------
    Slab(Kit, 'Frame.Base', Dark, (1.950, -0.320, 0.130), 2.500, 0.900, 0.260, 0.016)
    for Index, Spot in enumerate((0.900, 2.340)):
        Tall = 1.980 if Index else 0.258
        Slab(Kit, 'Frame.Post%d' % (Index + 1), Dark, (Spot, -0.320, 0.260 + 0.5 * Tall), 0.180,
             0.300, Tall, 0.014)
        Slab(Kit, 'Frame.Cap%d' % (Index + 1), Steel, (Spot, -0.160, 0.553), 0.300, 0.620, 0.070,
             0.010)
        for Step, Side in enumerate((-1.0, 1.0)):
            Slab(Kit, 'Frame.Truck%d%d' % (Index + 1, Step + 1), Steel, (Spot, Side * 0.068, 0.668),
                 0.300, 0.020, 0.160, 0.008)
        #-- 📝 The wheels stand still and the gate's own channel runs over them. A cantilever gate
        #   carries its track on the moving beam, which is the only way to have none on the floor.
        Rollers(Kit, 'Wheel%d' % (Index + 1),
                [(Spot - 0.110, 0.000, Axle), (Spot + 0.110, 0.000, Axle)], (0.0, 1.0, 0.0), 0.072,
                0.056)
    Slab(Kit, 'Frame.Leg', Dark, (3.050, -0.320, 1.250), 0.180, 0.300, 1.980, 0.014)
    #-- The arms hold the ram up by its belly. An arm drawn around the axis is an arm the rod and the
    #   telescopic tube slide straight through the moment the gate moves.
    for Index, Spot in enumerate((2.340, 3.050)):
        Slab(Kit, 'Frame.Arm%d' % (Index + 1), Steel, (Spot, -0.150, 2.275), 0.180, 0.560, 0.150,
             0.012)
    LampStrip(Kit, 'Frame.Lamp', (2.340, -0.464, 1.900), 0.160, 0.034, 0.300, Glow)
    Placard(Kit, 'Frame.Sign', (2.340, -0.464, 1.000), 0.300, 0.160, (0.0, -1.0, 0.0))

    #-- the gate: channel at the bottom, everything else standing on it -----------------------------
    Kit.Joint('Gate', (0.0, 0.0, 0.0), (1.0, 0.0, 0.0), None, 'Prismatic', (0.0, Run.Current),
              'the gate drawing back over its own bogies')
    with Kit.On('Gate'):
        Kit.Weld('Gate.*', 'Ram.Rod')
        Slab(Kit, 'Gate.Channel', Steel, (Middle, 0.000, Soffit + 0.030), Beam, 0.300, 0.060, 0.008)
        for Index, Side in enumerate((-1.0, 1.0)):
            Slab(Kit, 'Gate.Cheek%d' % (Index + 1), Steel, (Middle, Side * 0.132, Soffit - 0.102),
                 Beam, 0.036, 0.204, 0.008)
        Slab(Kit, 'Gate.Kerb', 'RobotWhite', (Middle, 0.000, 0.952), Beam, 0.200, 0.120, 0.012)
        Slab(Kit, 'Gate.Brace', Steel, (Middle, 0.000, 1.522), Beam - 0.120, 0.070, 0.070, 0.008)
        Slab(Kit, 'Gate.Rail', 'RobotWhite', (Middle, 0.000, 2.092), Beam, 0.200, 0.120, 0.012)
        #-- Both ends land flat on a face: a picket run up into the rail hides its own cap inside it
        #   and the two skins never meet.
        Picket = Kit.Prism('Gate.Picket', 'PowderCoatGrey',
                           FloorFrame((Middle - 0.5 * Beam + 0.200, 0.000, 1.012)), 0.040, 4, 1.020)
        Kit.Linear(Picket, 25, (1.0, 0.0, 0.0), 0.175)
        for Index, Spot in enumerate((Middle - 0.5 * Beam + 0.070, Middle + 0.5 * Beam - 0.070)):
            Barrel(Kit, 'Gate.Stile%d' % (Index + 1), Steel, (Spot, 0.000, 1.462), (0.0, 0.0, 1.0),
                   0.060, 1.140, Segments=20)
        Slab(Kit, 'Gate.Lug', Steel, (-0.950, 0.000, 2.336), 0.140, 0.140, 0.368, 0.010)
        Chevrons(Kit, 'Gate.Hazard', (Middle, 0.094, 2.092), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0),
                 Beam - 0.200, 0.110, 0.300)
        Placard(Kit, 'Gate.Sign', (-0.400, 0.094, 0.952), 0.300, 0.110)
        Slab(Kit, 'Gate.Glow', Glow, (Middle, 0.104, 0.952), Beam - 0.400, 0.016, 0.050, 0.004)
        LampStrip(Kit, 'Gate.Lamp', (Middle - 0.5 * Beam + 0.070, 0.062, 1.400), 0.090, 0.028, 0.260, Glow)

    #-- the ram: case on the gantry, stage one out of it, stage two out of stage one -----------------
    Kit.Cylinder('Ram.Case', Steel, Spindle((3.200, 0.000, Lift), (-1.0, 0.0, 0.0)), 0.100, 1.600,
                 Inner=0.074 + Slip, Segments=20)
    Barrel(Kit, 'Ram.Gland', 'BrushedSteel', (1.582, 0.000, Lift), (1.0, 0.0, 0.0), 0.110, 0.040,
           Bore=0.074 + Slip, Segments=20)
    Barrel(Kit, 'Ram.Cap', 'BrushedSteel', (3.226, 0.000, Lift), (1.0, 0.0, 0.0), 0.110, 0.052,
           Segments=20)
    Hose(Kit, 'Feed', (3.200, 0.100, Lift), (0.0, 1.0, 0.0), 0.220)
    Kit.Joint('Stage1', (1.800, 0.000, Lift), (1.0, 0.0, 0.0), None, 'Prismatic',
              (0.0, 0.5 * Run.Current), 'the outer stage drawing back into the case')
    with Kit.On('Stage1'):
        Kit.Weld('Ram.Tube', 'Ram.Collar')
        Kit.Cylinder('Ram.Tube', Rod, Spindle((1.800, 0.000, Lift), (-1.0, 0.0, 0.0)), 0.074, 1.520,
                     Inner=0.048 + Slip, Segments=18)
        #-- 📝 Each stage carries the gland for the stage inside it at its own nose, and the nose has
        #   to stop short of the next gland out at full retraction or the two collars meet inside the
        #   case. 1430 against 1562 is that clearance, and it is the number that sets the stroke.
        Barrel(Kit, 'Ram.Collar', 'BrushedSteel', (0.298, 0.000, Lift), (1.0, 0.0, 0.0), 0.084, 0.036,
               Bore=0.048 + Slip, Segments=18)
    Kit.Joint('Stage2', (0.600, 0.000, Lift), (1.0, 0.0, 0.0), 'Stage1', 'Prismatic',
              (0.0, 0.5 * Run.Current), 'the inner stage drawing back into the outer one')
    with Kit.On('Stage2'):
        Kit.Cylinder('Ram.Rod', Rod, Spindle((0.600, 0.000, Lift), (-1.0, 0.0, 0.0)), 0.048, 1.600,
                     Segments=16)

    Kit.Weld('Frame.*', 'Wheel1*', 'Wheel2*', 'Ram.Case', 'Ram.Gland', 'Ram.Cap', 'Feed.*')

    Open_ = Kit.Motion('Open Gate', 14.0, True, 'the gate all the way back and across again')
    Crack = Kit.Motion('Let One Through', 9.0, True, 'a 1.2 m gap, which is all a person needs')
    for Name, Share in (('Gate', 1.0), ('Stage1', 0.5), ('Stage2', 0.5)):
        Open_.Track(Name, [(0.0, 0.0), (1.0, 0.0), (5.6, Share * Run.Current),
                           (7.4, Share * Run.Current), (13.0, 0.0), (14.0, 0.0)])
        Crack.Track(Name, [(0.0, 0.0), (0.7, 0.0), (3.0, Share * 1.200), (5.0, Share * 1.200),
                           (8.3, 0.0), (9.0, 0.0)])

    Kit.Note('Both ram stages run 1150 mm and the gate runs 2300: that is a telescopic cylinder '
             'written as two tracks, and it is why the retracted ram is barely longer than the '
             'gantry it hangs from.')
    return Kit


#=======================================================================================================================
#                                          DOOR 10 — FOLDING CONCERTINA
#=======================================================================================================================


def BuildFoldingConcertina():
    """📝 Four panels on four hinges: a bi-fold each side, each pair pulled by a carriage running in
       the head track rather than by anything pushing on a swinging panel.

       The arithmetic of a bi-fold is the nicest in this department. Panel one turns by alpha about
       the jamb, panel two turns by minus twice alpha about the knuckle between them, and the free
       edge comes out at the jamb plus twice the hinge pitch times cos alpha — a dead straight line
       at a constant offset. That is why a folding door can run in one straight head track while
       everything attached to it is swinging, and why the carriage, the jamb hinge and the knuckle
       are all written here from a single angle.

       The two halves fold to opposite sides and run in their own tracks 300 mm apart. Mirror them
       into one plane instead and every closed-door body — meeting stile, pintle, carriage — lands in
       the same air as its twin, which is a drawing that cannot be built.

       Hinge knuckles interleave in z. Three bands on the frame, two on the leaf, 20 mm apart, one
       pin through the lot: two halves drawn at the same height are two halves in the same air."""
    Kit = Part(
        'FoldingConcertina',
        'Folding Concertina Door',
        'Four-panel folding door · 3.2 m x 2.3 m opening · two bi-folds on 800 mm hinge pitch with '
        'interleaved knuckles · carriages in twin head tracks drawn by two 1.1 m hydraulic rams',
        'A wide sci-fi concertina door, four white and grey folding panels part stacked against the '
        'jambs of a dark steel frame, hydraulic rams and trolleys in the head beam above.')

    Fold = Kit.Parameter('Panel.Fold', 72.0, 8.0, 74.0, 'how far the leading panel folds back')

    Pitch, Gap, Thick = 0.800, 0.150, 0.040     # hinge to hinge, the knuckle gap, and the panel
    Jamb = 2.0 * Pitch                          # the jamb pin, so the free edge shuts on the centre
    Deck, Tall = 0.120, 2.280                   # the panels clear the sill and stop at 2400
    Track, Wide = 2.620, Pitch - Gap            # the lip the trolley wheels run on, and the panel
    Angle = math.radians(Fold.Current)
    Draw = 2.0 * Pitch * (1.0 - math.cos(Angle))

    #-- the frame -----------------------------------------------------------------------------------
    Slab(Kit, 'Frame.Sill', Dark, (0.0, 0.000, 0.050), 3.800, 0.640, 0.100, 0.012)
    Slab(Kit, 'Frame.Head', Dark, (0.0, 0.000, 2.980), 3.800, 0.640, 0.400, 0.016)
    LampStrip(Kit, 'Frame.Lamp', (0.0, -0.334, 2.980), 2.800, 0.040, 0.120, Glow)
    Placard(Kit, 'Frame.Sign', (1.800, -0.234, 1.800), 0.240, 0.140, (0.0, -1.0, 0.0))

    Static = ['Frame.*', 'Foot1.*', 'Foot2.*']
    for Index in range(2):
        Static.extend(['Haul%d.Case' % (Index + 1), 'Haul%d.Gland' % (Index + 1),
                       'Haul%d.Cap' % (Index + 1), 'Haul%d.Feed.*' % (Index + 1)])

    for Index, Side in enumerate((-1.0, 1.0)):
        Hand = Index + 1
        Lane = Side * 0.150                               # each leaf hangs in its own plane
        Rig = Side * 0.270                                # and its ram runs outboard of that
        Slab(Kit, 'Frame.Jamb%d' % Hand, Dark, (Side * 1.800, 0.000, 1.450), 0.200, 0.480, 2.700,
             0.014)
        Footing(Kit, 'Foot%d' % Hand, (Side * 1.800, 0.000), 0.380, 0.740, 0.160, 0.300, 0.240)
        Chevrons(Kit, 'Frame.Hazard%d' % Hand, (Side * 1.800, -0.234, 0.900), (0.0, 0.0, 1.0),
                 (0.0, -1.0, 0.0), 1.200, 0.160, 0.240)
        #-- 📝 Three frame bands at 660, 1440 and 2220 leave two 420 mm windows for the leaf's own
        #   knuckles. Drawn at matching heights the two halves are simply inside each other.
        for Step, Height in enumerate((0.660, 1.440, 2.220)):
            Slab(Kit, 'Frame.Hinge%d%d' % (Hand, Step + 1), Steel, (Side * 1.650, Lane, Height),
                 0.100, 0.026, 0.320, 0.008)
            Barrel(Kit, 'Frame.Knuckle%d%d' % (Hand, Step + 1), Steel, (Side * Jamb, Lane, Height),
                   (0.0, 0.0, 1.0), 0.072, 0.320, Bore=0.022 + Slip, Segments=20)
        Shaft(Kit, 'Frame.Pin%d' % Hand, 'BrushedSteel', (Side * Jamb, Lane, 0.420),
              (0.0, 0.0, 1.0), 0.022, 2.040)

        #-- the head track: a C hung under the beam, mouth down, one per leaf ------------------------
        Slab(Kit, 'Frame.Rail%d' % Hand, Steel, (0.0, Lane, 2.760), 3.400, 0.260, 0.040, 0.008)
        for Step, Edge in enumerate((-1.0, 1.0)):
            Slab(Kit, 'Frame.Cheek%d%d' % (Hand, Step + 1), Steel, (0.0, Lane + Edge * 0.120, 2.670),
                 3.400, 0.020, 0.140, 0.006)
            Slab(Kit, 'Frame.Lip%d%d' % (Hand, Step + 1), Steel, (0.0, Lane + Edge * 0.085, 2.610),
                 3.400, 0.090, 0.020, 0.006)
        Slab(Kit, 'Frame.Saddle%d' % Hand, Steel, (-Side * 1.600, Rig, 2.460), 0.400, 0.180, 0.080,
             0.008)

        #-- the leaf ---------------------------------------------------------------------------------
        First, Second = 2 * Hand - 1, 2 * Hand
        Knee_ = Side * (Jamb - Pitch)                     # the knuckle between the two panels
        Spin = (0.0, 0.0, -1.0)                           # both leaves fold away from each other

        Kit.Joint('Fold%d' % Hand, (Side * Jamb, Lane, 0.0), Spin, None, 'Revolute',
                  (0.0, Fold.Current), 'panel %d swinging off the jamb' % First)
        with Kit.On('Fold%d' % Hand):
            Kit.Weld('Panel%d' % First, 'Panel%d.*' % First)
            Slab(Kit, 'Panel%d' % First, 'RobotWhite', (Side * (Jamb - 0.5 * Pitch), Lane,
                 Deck + 0.5 * Tall), Wide, Thick, Tall, 0.010)
            for Step, Height in enumerate((0.800, 2.000)):
                Slab(Kit, 'Panel%d.Rail%d' % (First, Step + 1), Steel,
                     (Side * (Jamb - 0.5 * Pitch), Lane, Height), Wide - 0.270, Thick + 0.030, 0.090,
                     0.008)
            for Step, Height in enumerate((1.050, 1.830)):
                Slab(Kit, 'Panel%d.Hinge%d' % (First, Step + 1), Steel, (Side * 1.530, Lane, Height),
                     0.090, 0.026, 0.420, 0.008)
                Barrel(Kit, 'Panel%d.Eye%d' % (First, Step + 1), Steel, (Side * Jamb, Lane, Height),
                       (0.0, 0.0, 1.0), 0.072, 0.420, Bore=0.022 + Slip, Segments=20)
            for Step, (Height, Deep) in enumerate(((1.040, 0.400), (2.190, 0.300))):
                Slab(Kit, 'Panel%d.Strap%d' % (First, Step + 1), Steel, (Side * 0.855, Lane, Height),
                     0.120, 0.026, Deep, 0.008)
                Barrel(Kit, 'Panel%d.Knuckle%d' % (First, Step + 1), Steel, (Knee_, Lane, Height),
                       (0.0, 0.0, 1.0), 0.072, Deep, Bore=0.020 + Slip, Segments=20)
            Shaft(Kit, 'Panel%d.Pin' % First, 'BrushedSteel', (Knee_, Lane, 0.350), (0.0, 0.0, 1.0),
                  0.020, 2.040)

            Kit.Joint('Snap%d' % Hand, (Knee_, Lane, 0.0), Spin, 'Fold%d' % Hand, 'Revolute',
                      (-2.0 * Fold.Current, 0.0),
                      'panel %d folding back onto panel %d' % (Second, First))
            with Kit.On('Snap%d' % Hand):
                Kit.Weld('Panel%d' % Second, 'Panel%d.*' % Second)
                Slab(Kit, 'Panel%d' % Second, 'PowderCoatGrey', (Side * (Jamb - 1.5 * Pitch), Lane,
                     Deck + 0.5 * Tall), Wide, Thick, Tall, 0.010)
                for Step, Height in enumerate((0.800, 2.000)):
                    Slab(Kit, 'Panel%d.Rail%d' % (Second, Step + 1), Steel,
                         (Side * (Jamb - 1.5 * Pitch), Lane, Height), Wide - 0.270, Thick + 0.030,
                         0.090, 0.008)
                for Step, Height in enumerate((0.600, 1.800)):
                    Slab(Kit, 'Panel%d.Strap%d' % (Second, Step + 1), Steel,
                         (Side * 0.740, Lane, Height), 0.070, 0.026, 0.400, 0.008)
                    Barrel(Kit, 'Panel%d.Knuckle%d' % (Second, Step + 1), Steel, (Knee_, Lane,
                           Height), (0.0, 0.0, 1.0), 0.072, 0.400, Bore=0.020 + Slip, Segments=20)
                #-- The meeting stile runs 10 mm past the centre. The two leaves are 300 mm apart in
                #   y, so they shut against each other's faces the way a rebated pair really does.
                Slab(Kit, 'Panel%d.Meet' % Second, Steel, (Side * 0.045, Lane, Deck + 0.5 * Tall),
                     0.110, 0.070, Tall - 0.200, 0.010)
                Slab(Kit, 'Panel%d.Lift' % Second, Steel, (Side * 0.120, Lane, 2.370), 0.160, 0.026,
                     0.180, 0.008)
                Barrel(Kit, 'Panel%d.Pintle' % Second, Steel, (0.0, Lane, 2.430), (0.0, 0.0, 1.0),
                       0.072, 0.260, Bore=0.030, Segments=20)
                Placard(Kit, 'Panel%d.Sign' % Second, (Side * (Jamb - 1.5 * Pitch), Lane - 0.014,
                        1.400), 0.280, 0.150, (0.0, -1.0, 0.0))
                #-- A light line down the meeting stile's front face: the one edge of a concertina
                #   leaf an eye tracks all the way across the opening. It stands 20 mm proud on
                #   the -y face, which no fold ever brings near the other panel (its y band is
                #   the panel's own, and the strip is outside it).
                Slab(Kit, 'Panel%d.Glow' % Second, Glow, (Side * 0.045, Lane - 0.043,
                     Deck + 0.5 * Tall), 0.050, 0.024, Tall - 0.400, 0.004)

        #-- the carriage ------------------------------------------------------------------------------
        Kit.Joint('Shoe%d' % Hand, (0.0, Lane, Track), (Side, 0.0, 0.0), None, 'Prismatic',
                  (0.0, Draw), 'the trolley drawing the fold open and shut')
        with Kit.On('Shoe%d' % Hand):
            Kit.Weld('Shoe%d.*' % Hand, 'Haul%d.Rod' % Hand)
            Slab(Kit, 'Shoe%d.Plate' % Hand, Steel, (0.0, Lane, 2.630), 0.240, 0.060, 0.140, 0.008)
            Rollers(Kit, 'Shoe%d.Wheel' % Hand,
                    [(-0.080, Lane - 0.050, 2.658), (-0.080, Lane + 0.050, 2.658),
                     (0.080, Lane - 0.050, 2.658), (0.080, Lane + 0.050, 2.658)], (0.0, 1.0, 0.0),
                    0.038, 0.040)
            Slab(Kit, 'Shoe%d.Arm' % Hand, Steel, (Side * 0.200, Side * 0.250, 2.540), 0.200, 0.220,
                 0.080, 0.008)
            Shaft(Kit, 'Shoe%d.Pin' % Hand, 'BrushedSteel', (0.0, Lane, 2.620), (0.0, 0.0, -1.0),
                  0.026, 0.300)
        #-- 📝 The ram sits 100 mm outboard of the lane and reaches from the far jamb. On the lane it
        #   would run straight through the pintle at the one pose the door is drawn in.
        Thruster(Kit, 'Haul%d' % Hand, (-Side * 1.500, Rig, 2.540), (Side, 0.0, 0.0), 1.750, 0.0,
                 Draw, 'Shoe%d' % Hand, Case=0.060, Bore=0.034)
        Hose(Kit, 'Haul%d.Feed' % Hand, (-Side * 1.350, Rig + Side * 0.055, 2.540), (0.0, Side, 0.0),
             0.180)

    Kit.Weld(*Static)

    #-- 📝 The carriage is NOT a second opinion about where the leaf is, it is the same number. A
    #   track keyed straight from 0 to 1106 is a straight line, and the free edge travels a cosine:
    #   at half the fold the two disagree by 247 mm, which is a trolley dragged off its own pintle.
    #   So one angle is sampled along the sweep and all three tracks are cut from it.
    def Arc(Begin, End, From, To, Steps=16):
        Walk = []
        for Index in range(Steps + 1):
            Along = Index / float(Steps)
            Ease = Along * Along * (3.0 - 2.0 * Along)
            Walk.append((Begin + (End - Begin) * Along, From + (To - From) * Ease))
        return Walk

    Open_ = Kit.Motion('Fold Back', 13.0, True, 'both leaves folded against their jambs and back out')
    Half = Kit.Motion('One Leaf', 8.0, True, 'one side only, which is how a concertina is usually run')
    Sweeps = (
        (Open_, (1, 2), [(0.0, 0.0)] + Arc(0.9, 5.0, 0.0, Fold.Current)
         + Arc(6.6, 12.1, Fold.Current, 0.0) + [(13.0, 0.0)]),
        (Half, (1,), [(0.0, 0.0)] + Arc(0.6, 3.2, 0.0, Fold.Current)
         + Arc(4.6, 7.4, Fold.Current, 0.0) + [(8.0, 0.0)]),
    )
    for Clip, Hands, Walk in Sweeps:
        for Hand in Hands:
            Clip.Track('Fold%d' % Hand, [(Time, Turn) for Time, Turn in Walk])
            Clip.Track('Snap%d' % Hand, [(Time, -2.0 * Turn) for Time, Turn in Walk])
            Clip.Track('Shoe%d' % Hand,
                       [(Time, 2.0 * Pitch * (1.0 - math.cos(math.radians(Turn))))
                        for Time, Turn in Walk])

    Kit.Note('Three tracks per leaf, all cut from one angle: alpha at the jamb, minus two alpha at '
             'the knuckle, and 1106 mm of trolley. Move the fold parameter and all three follow.')
    return Kit
