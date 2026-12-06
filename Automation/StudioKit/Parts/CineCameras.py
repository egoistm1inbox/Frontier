#==========================================================================================================================================
#                                                          CINECAMERAS.PY
#==========================================================================================================================================
# 🧩 Four 2026-generation cinema camera bodies: a Super 35 flagship, a large-format brain, a compact box camera and a
#    studio shoulder build. Metres, Z up, origin on the floor under the rig; every camera looks along +x.
#
# 📝 What dates a camera model is not its silhouette, it is its surface. The body this module replaced was a smooth
#    slab with 16 mm soft radii, one flat screen and a white radiator — the language of a 2005 render. A camera built
#    this decade is MILLED: shallow pockets with a raised land around them, louvred intakes, connector banks sunk
#    below the skin, 1/4-20 boss fields, hard 2 mm chamfers, and hardware in contrasting anodising. The block of
#    helpers below is exactly that vocabulary, so all four bodies are machined the same way and a fix to the language
#    reaches every one of them.
#
#    References used for the shapes: the ARRI ALEXA 35 (203 x 152.5 x 147 mm, S35, stepped side pockets and sunk
#    connector panels), the RED V-RAPTOR 8K VV (157 x 108 x 100 mm, deep machined pockets, louvre intake, eject
#    lever, integrated handle rail), the RED KOMODO-X (129 x 101 x 95 mm cube, 1/4-20 fields on every face) and the
#    Blackmagic URSA Cine (shoulder body, side control panel, studio viewfinder on an arm).

import math

from Assembly import Part, RoundedRectangle
from Geometry import (CircleLoop, Cross, FloorFrame, FrameAt, Length, Normalize, PolygonLoop,
                      RoundCorners)
from Parts.Common import (BallProfile, ChamferRing, FilletRing, Knob, Knurl, Lathe, RodClamp,
                          RoundedLathe, Sleeve, ThumbScrew)


#------------------------------------------------------------------------------------------------------------------------
#                                               THE MACHINED LANGUAGE
#------------------------------------------------------------------------------------------------------------------------

def WallFrame(Origin, Outward):
    """📝 A sketch plane lying ON a wall of the body: +z out of the wall, +y world up, +x along the wall.

       Getting this by hand is where mirrored sub-assemblies come from — on the right-hand wall the natural x
       runs backwards, and a frame built with the wrong hint is either refused as left-handed or silently
       rotates every feature placed through it."""
    Normal = Normalize(Outward)
    Hint = Cross((0.0, 0.0, 1.0), Normal)
    if Length(Hint) < 1.0e-6:
        Hint = (1.0, 0.0, 0.0)
    return FrameAt(Origin, Normal, Hint)


def MilledPocket(Target, Caption, Skin, Width, Height, Wall=0.0050, Lip=0.0038, Round=0.008,
                 Material='CameraShell', Floor='AnodizedBlack', Depth=0.0013):
    """📝 A pocket milled into a wall: the raised land that frames it and the floor sunk inside it.

       A flat panel glued onto a flat wall is the thing that reads as moulded plastic. A pocket reads as
       machined because of the step: the land stands `Lip` proud and the floor sits almost flush, so the eye
       gets a shadow line all the way round. Caption these as children of the shell (`Body.Shell.Something`)
       and the auditor treats them as the casting's own features rather than as parts leaning on it."""
    Inner = RoundedRectangle(Width - 2.0 * Wall, Height - 2.0 * Wall, max(0.0015, Round - Wall))
    Target.Profile('%s.Land' % Caption, Material, Skin,
                   RoundedRectangle(Width, Height, Round), Lip, Inner=Inner)
    Target.Profile('%s.Floor' % Caption, Floor, Skin,
                   RoundedRectangle(Width - 2.0 * Wall - 0.0020, Height - 2.0 * Wall - 0.0020,
                                    max(0.0012, Round - Wall)), Depth)
    return Depth


def LouvreVent(Target, Caption, Skin, Width, Height, Count=8, Material='CameraShell',
               Throat='MattPlastic', Lip=0.0036, Blade=0.0024):
    """A louvred intake: the pocket, a dark throat behind it and the blades across the opening."""
    Floor = MilledPocket(Target, Caption, Skin, Width, Height, Wall=0.0045, Lip=Lip, Round=0.005,
                         Material=Material, Floor=Throat)
    Run = Height - 0.013
    Pitch = Run / max(1, Count - 1)
    Vane = Target.Block('%s.Blade' % Caption, Material,
                        Skin.ShiftedLocal((0.0, -0.5 * Run, Floor)),
                        Width - 0.016, Blade, max(0.0014, Lip - Floor - 0.0012))
    Target.Linear(Vane, Count, Skin.Direct((0.0, 1.0, 0.0)), Pitch)


def ThreadBoss(Target, Caption, Skin, Spot, Radius=0.0059, Bore=0.0031, Rise=0.0014,
               Material='SatinAluminium'):
    """One 1/4-20 mounting point: a bored counterbore standing a hair proud of its plate."""
    Sleeve(Target, Caption, Skin.Place((Spot[0], Spot[1], 0.0)), Skin.ZAxis, Bore, Radius, Rise,
           Material, 0.0005, 14)


def BossGrid(Target, Caption, Skin, Columns, Rows, Pitch, Radius=0.0059, Bore=0.0031, Rise=0.0014,
             Material='SatinAluminium', Centre=(0.0, 0.0)):
    """📝 The 1/4-20 hole field a modern plate carries, as one live array rather than twenty copied bodies.
       Every hole is bored: a plain stud here would read as a rivet."""
    Origin = Skin.Place((Centre[0] - (Columns - 1) * 0.5 * Pitch,
                         Centre[1] - (Rows - 1) * 0.5 * Pitch, 0.0))
    Boss = Target.Revolve(Caption, Material, FrameAt(Origin, Skin.ZAxis),
                          Lathe([(Bore, 0.0), (Radius, 0.0), (Radius, Rise), (Bore, Rise)]), 14)
    if Columns > 1:
        Boss = Target.Linear(Boss, Columns, Skin.Direct((1.0, 0.0, 0.0)), Pitch)
    if Rows > 1:
        Boss = Target.Linear(Boss, Rows, Skin.Direct((0.0, 1.0, 0.0)), Pitch)
    return Boss


def PortBank(Target, Caption, Skin, Spots, Radius=0.0072, Stick=0.0090, Material='BrushedSteel',
             Collar='AnodizedBlack'):
    """📝 Round connectors coming THROUGH a panel: each is a bored escutcheon with its barrel inside the bore.

       A cylinder parked on a wall is the classic giveaway. The barrel is captioned as a child of its own
       escutcheon so the two union into one fitting instead of reading as a peg on a washer."""
    Barrel = Radius - 0.0030
    for Index, (Across, Up) in enumerate(Spots):
        Origin = Skin.Place((Across, Up, 0.0))
        Sleeve(Target, '%s%d' % (Caption, Index + 1), Origin, Skin.ZAxis, Barrel - 0.0004, Radius,
               0.0032, Collar, 0.0006, 16)
        Target.Revolve('%s%d.Barrel' % (Caption, Index + 1), Material, FrameAt(Origin, Skin.ZAxis),
                       RoundedLathe([(0.0, 0.0), (Barrel, 0.0), (Barrel, Stick * 0.58),
                                     (Barrel - 0.0011, Stick * 0.58), (Barrel - 0.0011, Stick),
                                     (0.0, Stick)], 0.0006, Skip=(0, 5)), 16)


def Rosette(Target, Caption, Origin, Axis, Radius=0.0155, Material='AnodizedBlack', Teeth=24):
    """The ARRI rosette: the raised disc and its ring of teeth — the accessory interface on every modern body."""
    Carrier = FrameAt(Origin, Axis)
    Target.Revolve(Caption, Material, Carrier, RoundedLathe(
        [(0.0, 0.0), (Radius, 0.0), (Radius, 0.0050), (Radius * 0.54, 0.0074), (0.0, 0.0074)],
        0.0010, Skip=(0, 4)), 28)
    Tooth = Target.Block('%s.Tooth' % Caption, Material,
                         FrameAt(Carrier.Place((Radius * 0.76, 0.0, 0.0050)), Axis, Carrier.XAxis),
                         Radius * 0.52, 0.0021, 0.0017)
    Target.Radial(Tooth, Teeth, Origin, Axis)


def LockLever(Target, Caption, Origin, Axis, Swing, Reach=0.026, Material='AnodizedBlue', Boss=0.0068):
    """The paddle that locks a lens mount or a battery: a pivot boss and the lever swung off it."""
    Carrier = FrameAt(Origin, Axis, Swing)
    Target.Revolve('%s' % Caption, Material, Carrier, RoundedLathe(
        [(0.0, 0.0), (Boss, 0.0), (Boss, 0.0094), (0.0, 0.0094)], 0.0014, Skip=(0, 3)), 16)
    Target.Profile('%s.Paddle' % Caption, Material,
                   FrameAt(Carrier.Place((0.0, 0.0, 0.0030)), Axis, Carrier.XAxis),
                   RoundCorners([(-Boss * 0.92, -0.0050), (Reach, -0.0036), (Reach, 0.0036),
                                 (-Boss * 0.92, 0.0050)], 0.0030), 0.0042)


def TouchPanel(Target, Caption, Skin, Width, Height, Material='AnodizedBlack', Round=0.004,
               Glass='ScreenPanel'):
    """A display sunk into its own bezel: the frame proud of the skin, the glass set below its lip."""
    Target.Profile('%s.Bezel' % Caption, Material, Skin, RoundedRectangle(Width, Height, Round), 0.0054,
                   Inner=RoundedRectangle(Width - 0.0092, Height - 0.0092, max(0.0012, Round - 0.0040)))
    Target.Profile('%s.Glass' % Caption, Glass, Skin,
                   RoundedRectangle(Width - 0.0100, Height - 0.0100, max(0.0010, Round - 0.0044)), 0.0036)


def KeyPad(Target, Caption, Skin, Columns, Rows, Pitch, Size=0.0088, Rise=0.0026,
           Material='MattPlastic', Centre=(0.0, 0.0)):
    """A block of soft keys as one live array."""
    Origin = Skin.Place((Centre[0] - (Columns - 1) * 0.5 * Pitch,
                         Centre[1] - (Rows - 1) * 0.5 * Pitch, 0.0))
    Key = Target.Block(Caption, Material, FrameAt(Origin, Skin.ZAxis, Skin.XAxis),
                       Size, Size * 0.72, Rise, 0.0012)
    if Columns > 1:
        Key = Target.Linear(Key, Columns, Skin.Direct((1.0, 0.0, 0.0)), Pitch)
    if Rows > 1:
        Key = Target.Linear(Key, Rows, Skin.Direct((0.0, 1.0, 0.0)), Pitch)
    return Key


def NatoRail(Target, Caption, Origin, Along, Length_, Material='AnodizedBlack', Width=0.0190,
             Height=0.0092, Across=(0.0, 1.0, 0.0)):
    """A 19 mm NATO dovetail — wider at the top than at the root, which is the whole point of it."""
    Half = 0.5 * Width
    Target.Profile(Caption, Material, FrameAt(Origin, Normalize(Along), Across), PolygonLoop(
        [(-Half + 0.0032, 0.0), (Half - 0.0032, 0.0), (Half, Height * 0.52), (Half, Height),
         (-Half, Height), (-Half, Height * 0.52)]), Length_)


def BallArm(Target, Caption, Root, Stations, Tube=0.0078, Ball=0.0115, Material='MachinedAlloy',
            Collar='SatinAluminium', Knuckle='AnodizedBlack', Extra=()):
    """📝 The articulated arm a monitor or a viewfinder hangs on, locked where the operator left it: a ball at
       every station, a tube between them, a stud down to whatever it is rooted in, and a knurled lock collar on
       the tube beside each ball.

       It is ONE weld group. A chain of separate balls and tubes is the classic way to open a dozen
       interpenetrations in a single accessory: every tube ends inside the ball it pivots on, which is correct
       geometry and a fault unless the chain is declared to be the one piece that it is. The collars stay out of
       the group because they are the parts that grip it.

       Three finishes, not one: black knuckles, a machined tube and bright knurled lock rings. A monochrome
       arm reads as a string of beads, which is what the first cut of this looked like."""
    Names = []
    for Index, Spot in enumerate(Stations):
        Names.append('%s.Ball%d' % (Caption, Index + 1))
        Target.Revolve(Names[-1], Knuckle, FloorFrame((Spot[0], Spot[1], Spot[2] - Ball)),
                       Lathe(BallProfile(Ball, 14)), 20)
    if Root is not None:
        First = Stations[0]
        Rise = Length((First[0] - Root[0], First[1] - Root[1], First[2] - Root[2]))
        Target.Cylinder('%s.Stud' % Caption, Knuckle,
                        FrameAt(Root, Normalize((First[0] - Root[0], First[1] - Root[1],
                                                 First[2] - Root[2]))), Tube * 0.92, Rise, Segments=14)
        Names.append('%s.Stud' % Caption)
    for Index in range(len(Stations) - 1):
        A, B = Stations[Index], Stations[Index + 1]
        Names.append('%s.Tube%d' % (Caption, Index + 1))
        Target.Pipe(Names[-1], Material, [A, B], Tube, 14)
        Lead = Normalize((B[0] - A[0], B[1] - A[1], B[2] - A[2]))
        Clear = Ball + 0.0055
        for Tag, Base in (('A', tuple(A[Axis] + Lead[Axis] * Clear for Axis in range(3))),
                          ('B', tuple(B[Axis] - Lead[Axis] * (Clear + 0.0120) for Axis in range(3)))):
            Sleeve(Target, '%s.Lock%d%s' % (Caption, Index + 1, Tag), Base, Lead,
                   Tube + 0.0004, Tube + 0.0048, 0.0120, Collar, 0.0010, 16)
    Target.Weld(*(Names + list(Extra)))


def BatteryBlock(Target, Caption, Seat, Out, Width=0.092, Tall=0.090, Deep=0.052,
                 Material='MattPlastic', Plate='AnodizedBlack', Lock='AnodizedBlue'):
    """📝 The battery interface: a mount plate with its two slide rails, the pack on them and the fuel gauge.

       The rails matter. A pack sitting flat on a plate is a brick glued to a wall; the rails are what make it
       read as something that slides on and latches."""
    Skin = WallFrame(Seat, Out)
    Target.Profile('%s.Plate' % Caption, Plate, Skin,
                   RoundedRectangle(Width + 0.026, Tall + 0.010, 0.007), 0.0052,
                   Inner=RoundedRectangle(Width - 0.034, Tall - 0.034, 0.004))
    for Name, Sign in (('Upper', 1.0), ('Lower', -1.0)):
        Target.Profile('%s.Rail%s' % (Caption, Name), 'SatinAluminium',
                       Skin.ShiftedLocal((0.0, Sign * (Tall * 0.5 - 0.005), 0.0052)),
                       PolygonLoop([(-Width * 0.46, -0.0050), (Width * 0.46, -0.0050),
                                    (Width * 0.46, 0.0050), (-Width * 0.46, 0.0050)]), 0.0072)
    #-- the latch stands OUTBOARD of the pack: put it under the rails and the pack swallows it --------
    LockLever(Target, '%s.Latch' % Caption, Skin.Place((Width * 0.5 + 0.0092, Tall * 0.26, 0.0054)),
              Skin.ZAxis, Skin.Direct((0.0, -1.0, 0.0)), 0.026, Lock)
    Pack = Skin.ShiftedLocal((0.0, 0.0, 0.0126))
    Target.Loft('%s.Pack' % Caption, Material, Pack, [
        (RoundedRectangle(Width - 0.004, Tall - 0.004, 0.005), 0.0),
        (RoundedRectangle(Width, Tall, 0.007), 0.0045),
        (RoundedRectangle(Width, Tall, 0.007), Deep - 0.0055),
        (RoundedRectangle(Width - 0.008, Tall - 0.008, 0.005), Deep)])
    Target.Profile('%s.Pack.Label' % Caption, 'SignalRed',
                   Pack.ShiftedLocal((0.0, Tall * 0.28, Deep)), RoundedRectangle(0.050, 0.015, 0.003), 0.0013)
    Cell = Target.Cylinder('%s.Pack.Gauge' % Caption, 'LampEmissive',
                           FrameAt(Pack.Place((-0.026, -Tall * 0.30, Deep)), Pack.ZAxis), 0.0032, 0.0013,
                           Segments=10)
    Target.Linear(Cell, 4, Pack.Direct((1.0, 0.0, 0.0)), 0.0135)


def MountRing(Target, Caption, Face, Axis, Flange=0.0455, Bore=0.0310, Material='BrushedSteel',
              Lock='AnodizedBlue', Levers=2):
    """📝 A modern locking lens mount: the bored flange, the four shoulder screws holding it to the casting, and
       the rotating lock collar with its paddles. Both rings are bored to the same clear aperture, so the lens
       shank runs down INSIDE the mount instead of standing on its rim. Returns the collar's front face."""
    Carrier = FrameAt(Face, Axis)
    Target.Revolve('%s.Flange' % Caption, Material, Carrier, Lathe(
        [(Bore, 0.0), (Flange, 0.0), (Flange, 0.0068), (Flange - 0.0062, 0.0068),
         (Flange - 0.0062, 0.0155), (Bore, 0.0155)]), 44)
    for Step in range(4):
        Angle = math.pi * 0.25 + 0.5 * math.pi * Step
        Target.Revolve('%s.Flange.Screw%d' % (Caption, Step + 1), 'AnodizedBlack',
                       FrameAt(Carrier.Place(((Flange - 0.0036) * math.cos(Angle),
                                              (Flange - 0.0036) * math.sin(Angle), 0.0068)), Axis),
                       Lathe([(0.0, 0.0), (0.0030, 0.0), (0.0030, 0.0022), (0.0, 0.0022)]), 10)
    Ring = Flange - 0.0058
    Target.Revolve('%s.Collar' % Caption, Lock, FrameAt(Carrier.Place((0.0, 0.0, 0.0155)), Axis),
                   Lathe([(Bore, 0.0), (Ring, 0.0), (Ring, 0.0120), (Bore, 0.0120)]), 44)
    #-- the paddles swing TANGENTIALLY, the way a bayonet lock ring is actually turned: a lever pointed
    #   straight out of the ring reads as a crescent bolted to the front of the camera. They live in the
    #   upper half, clear of a lens support or a rod clamp, and never closer to the axis than the shank
    #   running down the bore. -------------------------------------------------------------------------
    Pose = max(Ring - 0.0030, Bore + 0.0077)
    for Step in range(Levers):
        Angle = math.pi * (0.22 + 0.56 * Step)
        Tangent = Carrier.Direct((-math.sin(Angle), math.cos(Angle), 0.0))
        Spot = Carrier.Place((Pose * math.cos(Angle), Pose * math.sin(Angle), 0.0170))
        LockLever(Target, '%s.Collar.Lever%d' % (Caption, Step + 1), Spot, Axis, Tangent, 0.022, Lock,
                  Boss=0.0055)
    return Carrier.Place((0.0, 0.0, 0.0275))


def CineLens(Target, Caption, Seat, Axis, Reach=0.176, Barrel=0.0455, Mount=0.0300,
             Material='AnodizedBlack', Hood=True):
    """📝 A 2026 cine prime: a shank that runs down into the camera's mount, a geared focus barrel, the iris
       ring, and the front element recessed in a real front bore behind the hood. Every ring is bored to the
       barrel it turns on — a solid disc dropped over a tube is the way a lens falls apart under a close-up."""
    Carrier = FrameAt(Seat, Axis)
    Nose = Reach - 0.034
    #-- the shank goes DOWN the mount bore, then the collar's shoulder lands just clear of the collar face --
    Target.Revolve('%s.Collar' % Caption, 'BrushedSteel', Carrier, Lathe(
        [(Mount * 0.70, -0.0215), (Mount - 0.0004, -0.0215), (Mount - 0.0004, 0.0002),
         (Barrel * 0.76, 0.0002), (Barrel * 0.76, 0.0140), (Mount * 0.70, 0.0140)]), 36)
    Target.Revolve('%s.Barrel' % Caption, Material, Carrier, RoundedLathe(
        [(Mount * 0.74, 0.0146), (Barrel * 0.82, 0.0146), (Barrel * 0.82, 0.029), (Barrel, 0.038),
         (Barrel, Nose), (Barrel - 0.0082, Nose), (Barrel - 0.0082, Nose - 0.022),
         (Mount * 0.74, Nose - 0.036)], 0.0026, Skip=(0, 4, 5, 6, 7)), 36)
    #-- focus and iris rings: geared, bored to the barrel, standing proud of it ----------------------------
    #-- the rings are placed along the barrel this lens actually has. Fixed millimetres put the iris ring
    #   inside the hood the moment a shorter focal length is asked for.
    Span = Nose - 0.022
    Knurl(Target, '%s.FocusRing' % Caption, Carrier.Place((0.0, 0.0, 0.022 + 0.06 * Span)), Axis,
          Barrel + 0.0038, 0.34 * Span, 36, 0.0011, Material, Bore=Barrel + 0.0004, Segments=36)
    Target.Revolve('%s.FocusScale' % Caption, 'SatinAluminium',
                   FrameAt(Carrier.Place((0.0, 0.0, 0.022 + 0.42 * Span)), Axis), Lathe(
                       [(Barrel + 0.0004, 0.0), (Barrel + 0.0020, 0.0),
                        (Barrel + 0.0020, 0.075 * Span), (Barrel + 0.0004, 0.075 * Span)]), 36)
    Knurl(Target, '%s.IrisRing' % Caption, Carrier.Place((0.0, 0.0, 0.022 + 0.56 * Span)), Axis,
          Barrel + 0.0034, 0.20 * Span, 36, 0.0010, Material, Bore=Barrel + 0.0004, Segments=36)
    Target.Revolve('%s.Element' % Caption, 'LensGlass',
                   FrameAt(Carrier.Place((0.0, 0.0, Nose - 0.020)), Axis), RoundedLathe(
                       [(0.0, 0.0), (Barrel - 0.0086, 0.0), (Barrel - 0.0104, 0.0112), (0.0, 0.0146)],
                       0.0046, Skip=(0, 3)), 36)
    if Hood:
        Target.Revolve('%s.Hood' % Caption, Material,
                       FrameAt(Carrier.Place((0.0, 0.0, Nose - 0.010)), Axis), Lathe(
                           [(Barrel + 0.0004, 0.0), (Barrel + 0.0046, 0.0), (Barrel + 0.0062, 0.0460),
                            (Barrel + 0.0014, 0.0460)]), 36)
    return Carrier.Place((0.0, 0.0, Reach))


def Eyepiece(Target, Caption, Seat, Axis, Material='AnodizedBlack', Loupe=0.0225, Length_=0.084):
    """An electronic viewfinder: the body, the diopter ring, the eyecup and the loupe glass."""
    Carrier = FrameAt(Seat, Axis)
    Neck = Length_ * 0.70
    Target.Loft('%s.Body' % Caption, Material, Carrier, [
        (RoundedRectangle(0.048, 0.044, 0.008), 0.0),
        (RoundedRectangle(0.054, 0.050, 0.010), 0.0050),
        (RoundedRectangle(0.054, 0.050, 0.010), Length_ * 0.54),
        (RoundedRectangle(2.0 * Loupe + 0.0040, 2.0 * Loupe + 0.0040, Loupe), Neck)])
    #-- the diopter turns on a round neck. Slid straight onto the end of a lofted shell it either floats
    #   or cuts through the taper, because a loft's section between two keys is neither of them.
    Target.Cylinder('%s.Body.Neck' % Caption, Material,
                    FrameAt(Carrier.Place((0.0, 0.0, Neck - 0.004)), Axis), Loupe + 0.0020, 0.0190,
                    Inner=Loupe - 0.0040, Segments=40)
    Knurl(Target, '%s.Diopter' % Caption, Carrier.Place((0.0, 0.0, Neck + 0.0020)), Axis,
          Loupe + 0.0070, 0.0140, 40, 0.0010, 'AnodizedBlack', Bore=Loupe + 0.0024, Segments=40)
    Target.Revolve('%s.Loupe' % Caption, 'LensGlass',
                   FrameAt(Carrier.Place((0.0, 0.0, Neck + 0.0094)), Axis), RoundedLathe(
                       [(0.0, 0.0), (Loupe - 0.0044, 0.0), (Loupe - 0.0044, 0.0036), (0.0, 0.0036)],
                       0.0014, Skip=(0, 3)), 40)
    Target.Revolve('%s.Cup' % Caption, 'GripRubber',
                   FrameAt(Carrier.Place((0.0, 0.0, Neck + 0.0120)), Axis), Lathe(
                       [(Loupe + 0.0092, 0.0), (Loupe + 0.0136, 0.0), (Loupe + 0.0225, 0.0215),
                        (Loupe + 0.0162, 0.0215)]), 28)
    return '%s.Body' % Caption


def QuickRelease(Target, Caption, Centre, Length_, Width, Height=0.013, Material='AnodizedBlack'):
    """📝 The dovetail plate the camera stands on: wedge section, a rubber anti-twist pad and the index pins.
       Authored as a loft so the dovetail is a real undercut rather than a painted-on bevel."""
    Target.Loft(Caption, Material, FloorFrame((Centre[0], Centre[1], 0.0)), [
        (RoundedRectangle(Length_, Width - 0.011, 0.005), 0.0),
        (RoundedRectangle(Length_, Width, 0.006), 0.0052),
        (RoundedRectangle(Length_, Width - 0.013, 0.005), Height)])
    Pad = Target.Block('%s.Pad' % Caption, 'GripRubber',
                       FloorFrame((Centre[0] - Length_ * 0.5 + 0.020, Centre[1], Height - 0.0012)),
                       0.013, Width - 0.026, 0.0024, 0.0010)
    Step = (Length_ - 0.040) / 5.0
    Target.Linear(Pad, 6, (1.0, 0.0, 0.0), Step)
    return Height


#------------------------------------------------------------------------------------------------------------------------
#                                           1 · FLAGSHIP SUPER 35 CINE CAMERA
#------------------------------------------------------------------------------------------------------------------------

def BuildFlagshipCineCamera():
    """📝 The hero body of the kit: a Super 35 production camera in the 203 x 152 x 147 mm class, machined rather
       than moulded. Operator side carries a sunk touch display and a key block; the assistant side carries two
       recessed connector banks and a louvre intake; the top is a cheese plate with a NATO rail and a hot-swap
       viewfinder on a rosette arm."""
    Kit = Part(
        'CineCameraFlagship',
        'Flagship Super 35 Cine Camera',
        'S35 flagship · internal ND block · LPL locking mount · sunk connector banks · B-mount power · EVF on a rosette arm',
        'Hero camera: machined S35 body with internal ND, locking mount, side display and hot-swap viewfinder.')

    BodyLength = Kit.Parameter('Camera.BodyLength', 0.186, 0.150, 0.280, 'shell length along the optical axis')
    BodyWidth = Kit.Parameter('Camera.BodyWidth', 0.149, 0.110, 0.200, 'shell width across the optical axis')
    LensReach = Kit.Parameter('Camera.LensReach', 0.176, 0.120, 0.320, 'mount flange to the front ring')

    Plate = 0.014
    Base = Plate + 0.011
    Tall = 0.132
    Top = Base + Tall
    Half = 0.5 * BodyWidth.Current
    Axis = Base + 0.069
    Back, Front = -BodyLength.Current, 0.0
    Middle = 0.5 * Back
    Chamfer = 0.0075

    #======================================================================================================================
    #  BASE — the dovetail the camera really sits on
    #======================================================================================================================
    QuickRelease(Kit, 'Base.Dovetail', (Middle + 0.012, 0.0), 0.212, 0.086, Plate)
    Kit.Loft('Base.Bridge', 'SatinAluminium', FloorFrame((Middle + 0.012, 0.0, Plate)), [
        (RoundedRectangle(0.206, 0.094, 0.008), 0.0),
        (RoundedRectangle(0.212, 0.102, 0.010), 0.0032),
        (RoundedRectangle(0.212, 0.102, 0.010), 0.0078),
        (RoundedRectangle(0.204, 0.094, 0.008), 0.011)])
    #-- the spare 1/4-20 pair lives on the strip of bridge that stands PROUD of the shell nose: under
    #   the shell it is buried hardware nobody can reach and nothing can see.
    BossGrid(Kit, 'Base.Bridge.Boss', WallFrame((Middle + 0.012, 0.0, Plate + 0.011), (0.0, 0.0, 1.0)),
             1, 2, 0.042, Centre=(0.094, 0.0))

    #======================================================================================================================
    #  SHELL — a machined block, hard chamfers, 6 mm corner radii
    #======================================================================================================================
    Kit.Loft('Body.Shell', 'CameraShell', FloorFrame((Middle, 0.0, Base)), [
        (RoundedRectangle(BodyLength.Current - 2 * Chamfer, 2 * Half - 2 * Chamfer, 0.004), 0.0),
        (RoundedRectangle(BodyLength.Current, 2 * Half, 0.0065), Chamfer),
        (RoundedRectangle(BodyLength.Current, 2 * Half, 0.0065), Tall - Chamfer),
        (RoundedRectangle(BodyLength.Current - 2 * Chamfer, 2 * Half - 2 * Chamfer, 0.004), Tall)],
        ArcSegments=8)

    #-- the internal-ND block: the stepped nose every current S35 body has in front of the sensor ----------
    Kit.Loft('Body.Nose', 'CameraShell', FrameAt((Front, 0.0, Axis), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)), [
        (RoundedRectangle(2 * Half - 0.012, Tall - 0.014, 0.0065), -0.004),
        (RoundedRectangle(2 * Half - 0.020, Tall - 0.022, 0.0060), 0.0),
        (RoundedRectangle(2 * Half - 0.042, Tall - 0.040, 0.0060), 0.0260),
        (RoundedRectangle(2 * Half - 0.050, Tall - 0.048, 0.0055), 0.0300)])
    #-- the internal-ND cassette hatch, on the nose's own flank rather than floating inside it -----
    Kit.Profile('Body.Nose.Filter', 'AnodizedBlack',
                WallFrame((0.0105, -0.0570, Axis + 0.030), (0.0, -1.0, 0.0)),
                RoundedRectangle(0.019, 0.030, 0.003), 0.0028)
    ThreadBoss(Kit, 'Body.Nose.Filter.Screw', WallFrame((0.0105, -0.0598, Axis + 0.030),
                                                        (0.0, -1.0, 0.0)), (0.0, -0.0105), 0.0046, 0.0022)
    Kit.Weld('Body.Shell', 'Body.Nose')

    #======================================================================================================================
    #  OPERATOR SIDE — the display pocket, the key block and the milled identity channel
    #======================================================================================================================
    Left = WallFrame((Middle + 0.006, -Half, Axis + 0.004), (0.0, -1.0, 0.0))
    MilledPocket(Kit, 'Body.Shell.ScreenPocket', Left.ShiftedLocal((0.016, 0.012, 0.0)),
                 0.108, 0.070, Wall=0.0062, Lip=0.0040, Round=0.007)
    TouchPanel(Kit, 'Panel.Display', Left.ShiftedLocal((0.016, 0.012, 0.0016)), 0.092, 0.054)
    KeyPad(Kit, 'Panel.Key', Left.ShiftedLocal((0.016, -0.038, 0.0)), 4, 1, 0.0190)
    Kit.Revolve('Panel.Record', 'SignalRed', FrameAt(Left.Place((0.070, -0.038, 0.0)), Left.ZAxis),
                RoundedLathe([(0.0, 0.0), (0.0098, 0.0), (0.0098, 0.0052), (0.0, 0.0052)], 0.0020,
                             Skip=(0, 3)), 20)
    Knob(Kit, 'Panel.Jog', Left.Place((-0.034, -0.038, 0.0)), 0.0115, 0.0070, Left.ZAxis, 'AnodizedBlack', 12)
    #-- the milled identity channel: a sunk strip with the lit badge inside it ------------------------------
    Kit.Profile('Body.Shell.Channel', 'AnodizedBlack', Left.ShiftedLocal((0.016, -0.057, 0.0)),
                RoundedRectangle(0.100, 0.012, 0.004), 0.0012)
    Kit.Profile('Panel.Badge', 'LampEmissive', Left.ShiftedLocal((-0.010, -0.057, 0.0014)),
                RoundedRectangle(0.044, 0.0068, 0.002), 0.0012)

    #======================================================================================================================
    #  ASSISTANT SIDE — two sunk connector banks and the intake
    #======================================================================================================================
    Right = WallFrame((Middle + 0.006, Half, Axis + 0.004), (0.0, 1.0, 0.0))
    MilledPocket(Kit, 'Body.Shell.PortPocket', Right.ShiftedLocal((0.040, 0.014, 0.0)),
                 0.064, 0.068, Wall=0.0058, Lip=0.0042, Round=0.006)
    PortBank(Kit, 'Ports.Video', Right.ShiftedLocal((0.040, 0.014, 0.0016)),
             [(-0.016, 0.018), (0.016, 0.018), (-0.016, -0.009), (0.016, -0.009)], 0.0074, 0.0098)
    MilledPocket(Kit, 'Body.Shell.AuxPocket', Right.ShiftedLocal((-0.046, 0.014, 0.0)),
                 0.058, 0.068, Wall=0.0058, Lip=0.0042, Round=0.006)
    PortBank(Kit, 'Ports.Aux', Right.ShiftedLocal((-0.046, 0.014, 0.0016)),
             [(-0.013, 0.017), (0.013, 0.017), (-0.013, -0.011), (0.013, -0.011)], 0.0066, 0.0082)
    LouvreVent(Kit, 'Body.Shell.Intake', Right.ShiftedLocal((-0.004, -0.044, 0.0)), 0.118, 0.028, 6)
    for Name, Spot in (('Fore', 0.078), ('Aft', -0.084)):
        ThreadBoss(Kit, 'Body.Boss%s' % Name, Right.ShiftedLocal((Spot, -0.044, 0.0)), (0.0, 0.0))

    #======================================================================================================================
    #  TOP — cheese plate, NATO rail, antennas and the viewfinder arm
    #======================================================================================================================
    Deck = WallFrame((Middle, 0.0, Top), (0.0, 0.0, 1.0))
    Kit.Loft('Body.Cheese', 'AnodizedBlack', FloorFrame((Middle, 0.0, Top)), [
        (RoundedRectangle(BodyLength.Current - 2 * Chamfer, 2 * Half - 2 * Chamfer, 0.004), 0.0),
        (RoundedRectangle(BodyLength.Current - 0.016, 2 * Half - 0.016, 0.005), 0.0036),
        (RoundedRectangle(BodyLength.Current - 0.016, 2 * Half - 0.016, 0.005), 0.0090)])
    Lid = WallFrame((Middle, 0.0, Top + 0.009), (0.0, 0.0, 1.0))
    BossGrid(Kit, 'Body.Cheese.Boss', Lid, 7, 2, 0.0254, Centre=(0.0, 0.0))
    NatoRail(Kit, 'Body.Rail', (Middle - 0.062, 0.0, Top + 0.009), (1.0, 0.0, 0.0), 0.124)
    for Name, Spot in (('Left', -0.050), ('Right', 0.050)):
        Kit.Revolve('Body.Antenna%s.Root' % Name, 'AnodizedBlack',
                    FrameAt(Lid.Place((-0.074, Spot, 0.0)), (0.0, 0.0, 1.0)), RoundedLathe(
                        [(0.0, 0.0), (0.0062, 0.0), (0.0062, 0.0115), (0.0, 0.0115)], 0.0018, Skip=(0, 3)), 14)
        Lean = Normalize((-0.26, 0.10 * (1.0 if Spot > 0 else -1.0), 1.0))
        Kit.Revolve('Body.Antenna%s' % Name, 'MattPlastic',
                    FrameAt(Lid.Place((-0.074, Spot, 0.0088)), Lean), RoundedLathe(
                        [(0.0, 0.0), (0.0046, 0.0), (0.0040, 0.056), (0.0, 0.062)], 0.0030, Skip=(0, 3)), 14)

    #-- the viewfinder: rosette on the deck, a locked ball arm, the finder on the end ---------------------
    Pivot = Lid.Place((0.058, -0.048, 0.0))
    Rosette(Kit, 'Finder.Rosette', Pivot, (0.0, 0.0, 1.0), 0.0150)
    Ankle = (Pivot[0], Pivot[1], Pivot[2] + 0.0250)
    Elbow = (Pivot[0] + 0.012, Pivot[1] - 0.026, Pivot[2] + 0.082)
    Wrist = (Elbow[0] - 0.060, Elbow[1] - 0.012, Elbow[2] + 0.016)
    Body = Eyepiece(Kit, 'Finder', Wrist, Normalize((-1.0, -0.10, 0.07)))
    BallArm(Kit, 'Finder.Arm', (Pivot[0], Pivot[1], Pivot[2] + 0.0074),
            [Ankle, Elbow, Wrist], 0.0076, 0.0115, Extra=(Body,))

    #======================================================================================================================
    #  REAR — power and the tail ports
    #======================================================================================================================
    BatteryBlock(Kit, 'Power', (Back, 0.0, Axis + 0.004), (-1.0, 0.0, 0.0), 0.094, 0.094, 0.050)
    PortBank(Kit, 'Ports.Tail', WallFrame((Back, 0.0, Base + 0.012), (-1.0, 0.0, 0.0)),
             [(-0.046, 0.0), (-0.022, 0.0), (0.022, 0.0), (0.046, 0.0)], 0.0070, 0.0090)

    #======================================================================================================================
    #  FRONT — the locking mount and the prime on it
    #======================================================================================================================
    Nose = Front + 0.030
    FilletRing(Kit, 'Body.Nose.MountFillet', (Nose, 0.0, Axis), (1.0, 0.0, 0.0), 0.0462, 0.0050,
               'CameraShell', 40)
    Seat = MountRing(Kit, 'Mount', (Nose, 0.0, Axis), (1.0, 0.0, 0.0), 0.0462, 0.0312)
    CineLens(Kit, 'Lens', Seat, (1.0, 0.0, 0.0), LensReach.Current, 0.0478, 0.0314)

    Kit.Note('Camera.BodyWidth drives the shell, the nose block and both side panels together.')
    Kit.Weld('Base.Dovetail', 'Base.Dovetail.Pad', 'Base.Bridge')
    Kit.Weld('Body.Cheese', 'Body.Rail', 'Body.Cheese.Boss')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                        2 · LARGE-FORMAT 8K CINE CAMERA BRAIN
#------------------------------------------------------------------------------------------------------------------------

def BuildLargeFormatCineCamera():
    """📝 The large-format brain: a tall 8K VV body in the 157 x 108 x 100 mm class whose whole character is the
       machining — deep pockets both sides, a full-length louvre intake, a media door with its eject paddle, and
       the handle rail milled into the top casting instead of bolted on."""
    Kit = Part(
        'CineCameraLargeFormat',
        'Large-Format 8K Cine Camera Brain',
        'Full-frame 8K brain · global shutter · machined pocket sides · integrated handle rail · V-lock power · 7-inch touch arm',
        'Large-format brain: tall machined body, integrated handle, media door and a touch monitor on an arm.')

    BodyLength = Kit.Parameter('Camera.BodyLength', 0.158, 0.120, 0.240, 'brain length along the optical axis')
    BodyHeight = Kit.Parameter('Camera.BodyHeight', 0.150, 0.100, 0.200, 'brain height above the plate')
    LensReach = Kit.Parameter('Camera.LensReach', 0.168, 0.110, 0.320, 'mount flange to the front ring')

    Plate = 0.013
    Base = Plate + 0.009
    Tall = BodyHeight.Current
    Top = Base + Tall
    Half = 0.054
    Axis = Base + 0.070
    Back, Front = -BodyLength.Current, 0.0
    Middle = 0.5 * Back
    Chamfer = 0.0070

    QuickRelease(Kit, 'Base.Plate', (Middle + 0.010, 0.0), 0.170, 0.078, Plate)
    Kit.Loft('Base.Riser', 'AnodizedBlack', FloorFrame((Middle + 0.006, 0.0, Plate)), [
        (RoundedRectangle(0.150, 0.082, 0.006), 0.0),
        (RoundedRectangle(0.156, 0.090, 0.008), 0.0030),
        (RoundedRectangle(0.150, 0.086, 0.007), 0.009)])

    #-- the brain: a tall block with a canted rear shoulder --------------------------------------------------
    Kit.Loft('Body.Brain', 'CameraShell', FloorFrame((Middle, 0.0, Base)), [
        (RoundedRectangle(BodyLength.Current - 2 * Chamfer, 2 * Half - 2 * Chamfer, 0.004), 0.0),
        (RoundedRectangle(BodyLength.Current, 2 * Half, 0.006), Chamfer),
        (RoundedRectangle(BodyLength.Current, 2 * Half, 0.006), Tall - 0.022),
        (RoundedRectangle(BodyLength.Current - 0.016, 2 * Half, 0.006), Tall - Chamfer),
        (RoundedRectangle(BodyLength.Current - 0.026, 2 * Half - 2 * Chamfer, 0.004), Tall)],
        ArcSegments=8)

    #======================================================================================================================
    #  SIDES — the deep pockets this camera is known for
    #======================================================================================================================
    Left = WallFrame((Middle + 0.004, -Half, Axis + 0.010), (0.0, -1.0, 0.0))
    MilledPocket(Kit, 'Body.Brain.MarquePocket', Left.ShiftedLocal((0.004, 0.040, 0.0)),
                 0.112, 0.040, Wall=0.0060, Lip=0.0044, Round=0.008)
    Kit.Profile('Panel.Marque', 'SatinAluminium', Left.ShiftedLocal((0.004, 0.040, 0.0014)),
                RoundedRectangle(0.072, 0.019, 0.004), 0.0016)
    LouvreVent(Kit, 'Body.Brain.Intake', Left.ShiftedLocal((-0.028, -0.020, 0.0)), 0.058, 0.052, 7)
    MilledPocket(Kit, 'Body.Brain.MediaPocket', Left.ShiftedLocal((0.040, -0.020, 0.0)),
                 0.050, 0.052, Wall=0.0055, Lip=0.0044, Round=0.006)
    Kit.Profile('Media.Door', 'AnodizedBlack', Left.ShiftedLocal((0.040, -0.020, 0.0014)),
                RoundedRectangle(0.036, 0.040, 0.004), 0.0036)
    Kit.Profile('Media.Door.Grip', 'SatinAluminium', Left.ShiftedLocal((0.040, -0.034, 0.0050)),
                RoundedRectangle(0.026, 0.0060, 0.0020), 0.0016)
    LockLever(Kit, 'Media.Eject', Left.Place((0.040, -0.058, 0.0)), Left.ZAxis, Left.XAxis, 0.019, 'SignalRed')

    Right = WallFrame((Middle + 0.004, Half, Axis + 0.010), (0.0, 1.0, 0.0))
    MilledPocket(Kit, 'Body.Brain.PortPocket', Right.ShiftedLocal((-0.034, 0.014, 0.0)),
                 0.066, 0.086, Wall=0.0058, Lip=0.0044, Round=0.007)
    PortBank(Kit, 'Ports.Video', Right.ShiftedLocal((-0.034, 0.014, 0.0014)),
             [(-0.017, 0.027), (0.017, 0.027), (-0.017, -0.002), (0.017, -0.002),
              (-0.017, -0.029), (0.017, -0.029)], 0.0072, 0.0094)
    MilledPocket(Kit, 'Body.Brain.CtrlPocket', Right.ShiftedLocal((0.040, 0.020, 0.0)),
                 0.052, 0.046, Wall=0.0055, Lip=0.0042, Round=0.006)
    TouchPanel(Kit, 'Panel.Status', Right.ShiftedLocal((0.040, 0.020, 0.0014)), 0.038, 0.032, Round=0.003)
    KeyPad(Kit, 'Panel.Key', Right.ShiftedLocal((0.040, -0.026, 0.0)), 3, 1, 0.0150)
    for Name, Spot in (('Fore', 0.052), ('Aft', -0.050)):
        ThreadBoss(Kit, 'Body.Boss%s' % Name, Right.ShiftedLocal((Spot, -0.052, 0.0)), (0.0, 0.0))

    #======================================================================================================================
    #  TOP — the handle rail machined into the casting, and the 1/4-20 line down it
    #======================================================================================================================
    Deck = WallFrame((Middle - 0.013, 0.0, Top), (0.0, 0.0, 1.0))
    Kit.Loft('Body.Brain.Deck', 'CameraShell', FloorFrame((Middle - 0.013, 0.0, Top - 0.001)), [
        (RoundedRectangle(BodyLength.Current - 0.026, 2 * Half - 2 * Chamfer, 0.004), 0.0),
        (RoundedRectangle(BodyLength.Current - 0.030, 2 * Half - 0.012, 0.005), 0.0040),
        (RoundedRectangle(BodyLength.Current - 0.030, 2 * Half - 0.012, 0.005), 0.0105)])
    Grab = WallFrame((Middle - 0.013, 0.0, Top + 0.0095), (0.0, 0.0, 1.0))
    #-- the 1/4-20 line runs either side of the rail, never under it ---------------------------------------
    BossGrid(Kit, 'Body.Brain.Deck.BossLeft', Grab, 3, 1, 0.0254, Centre=(-0.008, -0.030))
    BossGrid(Kit, 'Body.Brain.Deck.BossRight', Grab, 3, 1, 0.0254, Centre=(-0.008, 0.030))
    NatoRail(Kit, 'Body.Handle', (Middle - 0.064, 0.0, Top + 0.0095), (1.0, 0.0, 0.0), 0.080)
    Kit.Revolve('Body.Antenna.Root', 'AnodizedBlack',
                FrameAt(Grab.Place((-0.056, 0.030, 0.0)), (0.0, 0.0, 1.0)), RoundedLathe(
                    [(0.0, 0.0), (0.0060, 0.0), (0.0060, 0.0105), (0.0, 0.0105)], 0.0018, Skip=(0, 3)), 14)
    Kit.Revolve('Body.Antenna', 'MattPlastic',
                FrameAt(Grab.Place((-0.056, 0.030, 0.0082)), Normalize((-0.22, 0.14, 1.0))), RoundedLathe(
                    [(0.0, 0.0), (0.0044, 0.0), (0.0038, 0.050), (0.0, 0.056)], 0.0028, Skip=(0, 3)), 14)

    #-- the 7-inch touch monitor on its own locked arm ------------------------------------------------------
    Root = Grab.Place((0.042, -0.030, 0.0))
    Rosette(Kit, 'Monitor.Rosette', Root, (0.0, 0.0, 1.0), 0.0150)
    Ankle = (Root[0], Root[1], Root[2] + 0.0250)
    Elbow = (Root[0] - 0.030, Root[1] - 0.070, Root[2] + 0.064)
    Screen = WallFrame((Elbow[0] - 0.0070, Elbow[1] - 0.0180, Elbow[2] - 0.004),
                       Normalize((-0.34, -1.0, 0.0)))
    Kit.Loft('Monitor.Shell', 'AnodizedBlack', Screen, [
        (RoundedRectangle(0.142, 0.090, 0.006), -0.020),
        (RoundedRectangle(0.152, 0.100, 0.008), -0.015),
        (RoundedRectangle(0.152, 0.100, 0.008), -0.003)])
    TouchPanel(Kit, 'Monitor.Panel', Screen.ShiftedLocal((0.0, 0.0, -0.003)), 0.150, 0.098, Round=0.006)
    BallArm(Kit, 'Monitor.Arm', (Root[0], Root[1], Root[2] + 0.0074), [Ankle, Elbow],
            0.0078, 0.0118, Extra=('Monitor.Shell',))

    #======================================================================================================================
    #  REAR AND FRONT
    #======================================================================================================================
    BatteryBlock(Kit, 'Power', (Back, 0.0, Axis + 0.008), (-1.0, 0.0, 0.0), 0.090, 0.092, 0.046)
    PortBank(Kit, 'Ports.Tail', WallFrame((Back, 0.0, Base + 0.011), (-1.0, 0.0, 0.0)),
             [(-0.030, 0.0), (0.0, 0.0), (0.030, 0.0)], 0.0070, 0.0088)

    Kit.Loft('Body.Brain.Nose', 'CameraShell', FrameAt((Front, 0.0, Axis), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)), [
        (RoundedRectangle(2 * Half - 0.010, Tall - 0.016, 0.006), -0.004),
        (RoundedRectangle(2 * Half - 0.018, Tall - 0.026, 0.006), 0.0),
        (RoundedRectangle(2 * Half - 0.034, Tall - 0.060, 0.006), 0.0200)])
    Mount = Front + 0.020
    FilletRing(Kit, 'Body.Brain.MountFillet', (Mount, 0.0, Axis), (1.0, 0.0, 0.0), 0.0468, 0.0048,
               'CameraShell', 40)
    Seat = MountRing(Kit, 'Mount', (Mount, 0.0, Axis), (1.0, 0.0, 0.0), 0.0468, 0.0320, Lock='SignalRed')
    CineLens(Kit, 'Lens', Seat, (1.0, 0.0, 0.0), LensReach.Current, 0.0486, 0.0322)

    Kit.Note('Camera.BodyHeight drives the brain, its deck and the handle rail together.')
    Kit.Weld('Base.Plate', 'Base.Plate.Pad', 'Base.Riser')
    Kit.Weld('Body.Brain', 'Body.Brain.Deck', 'Body.Brain.Nose', 'Body.Handle', 'Body.Brain.Deck.Boss')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                              3 · COMPACT BOX CAMERA
#------------------------------------------------------------------------------------------------------------------------

def BuildCompactBoxCamera():
    """📝 The gimbal and crash body: a milled cube in the 129 x 101 x 95 mm class with a 1/4-20 field on every
       face, a canted front shoulder, a status display rather than a monitor, and nothing sticking out that a
       gimbal would have to balance around."""
    Kit = Part(
        'CineCameraCompactBox',
        'Compact Box Cine Camera',
        'S35 global-shutter box · milled cube · 1/4-20 field on every face · canted shoulder · status display · short NATO rail',
        'Box camera: a machined cube for gimbals and crash rigs, with mount fields on every face.')

    BodySide = Kit.Parameter('Camera.BodySide', 0.100, 0.070, 0.150, 'cube width and depth')
    BodyHeight = Kit.Parameter('Camera.BodyHeight', 0.102, 0.070, 0.150, 'cube height above the plate')
    LensReach = Kit.Parameter('Camera.LensReach', 0.112, 0.070, 0.240, 'mount flange to the front ring')

    Plate = 0.011
    Base = Plate + 0.006
    Tall = BodyHeight.Current
    Top = Base + Tall
    Half = 0.5 * BodySide.Current
    Axis = Base + 0.050
    Depth = 0.112
    Back, Front = -Depth, 0.0
    Middle = 0.5 * Back
    Chamfer = 0.0060

    QuickRelease(Kit, 'Base.Plate', (Middle + 0.004, 0.0), 0.104, 0.064, Plate)
    Kit.Loft('Base.Riser', 'AnodizedBlack', FloorFrame((Middle + 0.002, 0.0, Plate)), [
        (RoundedRectangle(0.092, 0.070, 0.006), 0.0),
        (RoundedRectangle(0.098, 0.078, 0.007), 0.0026),
        (RoundedRectangle(0.094, 0.074, 0.006), 0.006)])

    #-- the cube, with the front-top corner cut away the way a box camera's shoulder is -----------------
    Kit.Loft('Body.Cube', 'CameraShell', FloorFrame((Middle, 0.0, Base)), [
        (RoundedRectangle(Depth - 2 * Chamfer, 2 * Half - 2 * Chamfer, 0.004), 0.0),
        (RoundedRectangle(Depth, 2 * Half, 0.006), Chamfer),
        (RoundedRectangle(Depth, 2 * Half, 0.006), Tall - 0.020),
        (RoundedRectangle(Depth - 0.014, 2 * Half, 0.006), Tall - Chamfer),
        (RoundedRectangle(Depth - 0.024, 2 * Half - 2 * Chamfer, 0.004), Tall)],
        ArcSegments=8)

    #-- operator side: a status display and the record key, nothing else ------------------------------------
    Left = WallFrame((Middle + 0.004, -Half, Axis + 0.006), (0.0, -1.0, 0.0))
    MilledPocket(Kit, 'Body.Cube.StatusPocket', Left.ShiftedLocal((-0.008, 0.012, 0.0)),
                 0.058, 0.042, Wall=0.0055, Lip=0.0040, Round=0.006)
    TouchPanel(Kit, 'Panel.Status', Left.ShiftedLocal((-0.008, 0.012, 0.0014)), 0.044, 0.028, Round=0.003)
    Kit.Revolve('Panel.Record', 'SignalRed', FrameAt(Left.Place((0.034, 0.016, 0.0)), Left.ZAxis),
                RoundedLathe([(0.0, 0.0), (0.0090, 0.0), (0.0090, 0.0050), (0.0, 0.0050)], 0.0020,
                             Skip=(0, 3)), 20)
    BossGrid(Kit, 'Body.Cube.LeftBoss', Left.ShiftedLocal((0.0, -0.026, 0.0)), 3, 1, 0.0254)
    PortBank(Kit, 'Ports.Side', Left.ShiftedLocal((0.040, -0.008, 0.0)), [(0.0, 0.0)], 0.0070, 0.0086)

    #-- assistant side: the media door and the 1/4-20 field -------------------------------------------------
    Right = WallFrame((Middle + 0.004, Half, Axis + 0.006), (0.0, 1.0, 0.0))
    MilledPocket(Kit, 'Body.Cube.MediaPocket', Right.ShiftedLocal((0.004, 0.014, 0.0)),
                 0.062, 0.044, Wall=0.0055, Lip=0.0042, Round=0.006)
    Kit.Profile('Media.Door', 'AnodizedBlack', Right.ShiftedLocal((0.004, 0.014, 0.0014)),
                RoundedRectangle(0.048, 0.032, 0.004), 0.0036)
    LockLever(Kit, 'Media.Eject', Right.Place((0.036, -0.016, 0.0)), Right.ZAxis, Right.XAxis, 0.016, 'SignalRed')
    BossGrid(Kit, 'Body.Cube.RightBoss', Right.ShiftedLocal((-0.020, -0.026, 0.0)), 2, 1, 0.0254)

    #-- top: a short rail and the mount field ---------------------------------------------------------------
    Lid = WallFrame((Middle - 0.008, 0.0, Top), (0.0, 0.0, 1.0))
    Kit.Loft('Body.Cube.Lid', 'CameraShell', FloorFrame((Middle - 0.008, 0.0, Top - 0.001)), [
        (RoundedRectangle(Depth - 0.024, 2 * Half - 2 * Chamfer, 0.004), 0.0),
        (RoundedRectangle(Depth - 0.028, 2 * Half - 0.012, 0.005), 0.0034),
        (RoundedRectangle(Depth - 0.028, 2 * Half - 0.012, 0.005), 0.0088)])
    Cap = WallFrame((Middle - 0.008, 0.0, Top + 0.0078), (0.0, 0.0, 1.0))
    BossGrid(Kit, 'Body.Cube.TopBossLeft', Cap, 3, 1, 0.0254, Centre=(0.0, -0.020))
    BossGrid(Kit, 'Body.Cube.TopBossRight', Cap, 3, 1, 0.0254, Centre=(0.0, 0.020))
    NatoRail(Kit, 'Body.Rail', (Middle - 0.040, 0.0, Top + 0.0078), (1.0, 0.0, 0.0), 0.062)

    #-- rear: the bored fan throat, its guard spokes and the power inlet ------------------------------------
    Tail = WallFrame((Back, 0.0, Axis + 0.004), (-1.0, 0.0, 0.0))
    Kit.Revolve('Body.Cube.FanRing', 'CameraShell', FrameAt(Tail.Place((0.0, 0.010, 0.0)), Tail.ZAxis),
                Lathe([(0.0215, 0.0), (0.0290, 0.0), (0.0290, 0.0046), (0.0215, 0.0046)]), 28)
    Kit.Cylinder('Body.Cube.FanThroat', 'MattPlastic',
                 FrameAt(Tail.Place((0.0, 0.010, 0.0)), Tail.ZAxis), 0.0220, 0.0030, Inner=0.0, Segments=28)
    Spoke = Kit.Block('Body.Cube.FanThroat.Spoke', 'AnodizedBlack',
                      FrameAt(Tail.Place((0.0, 0.010, 0.0030)), Tail.ZAxis, Tail.XAxis),
                      0.0440, 0.0026, 0.0016)
    Kit.Radial(Spoke, 5, Tail.Place((0.0, 0.010, 0.0)), Tail.ZAxis, math.pi)
    PortBank(Kit, 'Ports.Tail', Tail.ShiftedLocal((0.0, -0.034, 0.0)),
             [(-0.020, 0.0), (0.020, 0.0)], 0.0070, 0.0088)

    #-- front: the compact locking mount and a small prime --------------------------------------------------
    Nose = Front + 0.009
    Kit.Loft('Body.Cube.Nose', 'CameraShell', FrameAt((Front, 0.0, Axis), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)), [
        (RoundedRectangle(2 * Half - 0.008, Tall - 0.012, 0.006), -0.004),
        (RoundedRectangle(2 * Half - 0.016, Tall - 0.022, 0.006), 0.0),
        (RoundedRectangle(2 * Half - 0.030, Tall - 0.044, 0.006), 0.0090)])
    FilletRing(Kit, 'Body.Cube.MountFillet', (Nose, 0.0, Axis), (1.0, 0.0, 0.0), 0.0366, 0.0042,
               'CameraShell', 36)
    Seat = MountRing(Kit, 'Mount', (Nose, 0.0, Axis), (1.0, 0.0, 0.0), 0.0366, 0.0240, Lock='SignalRed',
                     Levers=1)
    CineLens(Kit, 'Lens', Seat, (1.0, 0.0, 0.0), LensReach.Current, 0.0372, 0.0242)

    Kit.Note('Camera.BodySide and Camera.BodyHeight keep the cube square as either is driven.')
    Kit.Weld('Base.Plate', 'Base.Plate.Pad', 'Base.Riser')
    Kit.Weld('Body.Cube', 'Body.Cube.Lid', 'Body.Cube.Nose', 'Body.Rail',
             'Body.Cube.TopBossLeft', 'Body.Cube.TopBossRight')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                           4 · STUDIO SHOULDER CINE CAMERA
#------------------------------------------------------------------------------------------------------------------------

def BuildStudioShoulderCamera():
    """📝 The built-up studio body: a long shoulder camera on a sliding baseplate, with the side control panel a
       1st AC drives, a carbon top handle on a slotted cheese plate, a studio viewfinder on a long arm, and a
       15 mm rod train carrying a two-stage carbon matte box."""
    Kit = Part(
        'CineCameraStudioShoulder',
        'Studio Shoulder Cine Camera',
        'Shoulder-build cine camera · sliding baseplate · side control panel · carbon top handle · studio viewfinder · 15 mm rods and matte box',
        'Studio build: shoulder body with control panel, carbon handle, studio finder and a matte box on rods.')

    BodyLength = Kit.Parameter('Camera.BodyLength', 0.268, 0.200, 0.360, 'shell length along the optical axis')
    RodLength = Kit.Parameter('Camera.RodLength', 0.290, 0.200, 0.700, '15 mm LWS rod length')
    LensReach = Kit.Parameter('Camera.LensReach', 0.182, 0.120, 0.320, 'mount flange to the front ring')

    Pad = 0.020
    Plate = Pad + 0.013
    Base = Plate + 0.010
    Tall = 0.138
    Top = Base + Tall
    Half = 0.069
    Axis = Base + 0.072
    Back, Front = -BodyLength.Current, 0.0
    Middle = 0.5 * Back
    Chamfer = 0.0075
    RodHeight = Axis - 0.0685
    RodSpread, RodRadius = 0.030, 0.0075

    #======================================================================================================================
    #  SUPPORT — shoulder pad, sliding baseplate, rod train
    #======================================================================================================================
    Kit.Loft('Base.ShoulderPad', 'GripRubber', FloorFrame((Middle - 0.030, 0.0, 0.0)), [
        (RoundedRectangle(0.168, 0.074, 0.016), 0.0),
        (RoundedRectangle(0.178, 0.086, 0.020), 0.0060),
        (RoundedRectangle(0.172, 0.082, 0.018), Pad)])
    Kit.Loft('Base.Slide', 'AnodizedBlack', FloorFrame((Middle + 0.010, 0.0, Pad)), [
        (RoundedRectangle(0.244, 0.086, 0.005), 0.0),
        (RoundedRectangle(0.250, 0.096, 0.007), 0.0040),
        (RoundedRectangle(0.250, 0.096, 0.007), 0.0110),
        (RoundedRectangle(0.244, 0.092, 0.005), 0.013)])
    #-- the sliding scale is milled on the shoulders of the plate, outboard of the dovetail: a serration
    #   under the carrier it slides in is 2 mm of machining nobody will ever see -------------------------
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Rib = Kit.Block('Base.Slide.Serration%s' % Side, 'SatinAluminium',
                        FloorFrame((Middle - 0.100, Sign * 0.040, Plate)), 0.0070, 0.0105, 0.0022, 0.0008)
        Kit.Linear(Rib, 16, (1.0, 0.0, 0.0), 0.0132)
    #-- the dovetail carrier: narrower than the plate it rides on, and carried forward past the mount as a
    #   tongue, so the rod bracket bolts to the camera instead of hanging off the lens -------------------
    Kit.Loft('Base.Bridge', 'SatinAluminium', FloorFrame((Middle + 0.014, 0.0, Plate)), [
        (RoundedRectangle(0.248, 0.060, 0.006), 0.0),
        (RoundedRectangle(0.254, 0.068, 0.008), 0.0030),
        (RoundedRectangle(0.248, 0.062, 0.006), 0.010)])
    Kit.Block('Base.Bridge.Nose', 'SatinAluminium', FloorFrame((0.044, 0.0, Plate)),
              0.100, 0.064, 0.0035, 0.004)
    LockLever(Kit, 'Base.Slide.Lock', (Middle + 0.118, -0.0450, Pad + 0.0065), (0.0, -1.0, 0.0),
              (1.0, 0.0, 0.0), Reach=0.030, Boss=0.0060)

    ClampSpot, ClampLength, RodStart = 0.056, 0.052, 0.036
    RodClamp(Kit, 'Rods.Clamp', ClampSpot, ClampLength, RodHeight, RodSpread, RodRadius + 0.0004,
             Rise=0.0115, Drop=0.0135, Width=0.034, Extra=('Base.Bridge.Nose',))
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        ThumbScrew(Kit, 'Rods.ClampScrew%s' % Side,
                   (ClampSpot, Sign * 0.040, RodHeight + 0.0115), (0.0, 0.0, 1.0), 0.0086)
        Kit.Cylinder('Rods.%s' % Side, 'PolishedChrome',
                     FrameAt((RodStart, Sign * RodSpread, RodHeight), (1.0, 0.0, 0.0)),
                     RodRadius, RodLength, Segments=18)
        ChamferRing(Kit, 'Rods.%sTip' % Side,
                    (RodStart + RodLength.Current - 0.0024, Sign * RodSpread, RodHeight), (1.0, 0.0, 0.0),
                    RodRadius, 0.0022, 'PolishedChrome', 18, Inner=0.0)
        Kit.Weld('Rods.%s' % Side, 'Rods.%sTip' % Side)

    #======================================================================================================================
    #  SHELL
    #======================================================================================================================
    Kit.Loft('Body.Shell', 'CameraShell', FloorFrame((Middle, 0.0, Base)), [
        (RoundedRectangle(BodyLength.Current - 2 * Chamfer, 2 * Half - 2 * Chamfer, 0.004), 0.0),
        (RoundedRectangle(BodyLength.Current, 2 * Half, 0.0065), Chamfer),
        (RoundedRectangle(BodyLength.Current, 2 * Half, 0.0065), Tall - 0.026),
        (RoundedRectangle(BodyLength.Current - 0.020, 2 * Half, 0.0065), Tall - Chamfer),
        (RoundedRectangle(BodyLength.Current - 0.032, 2 * Half - 2 * Chamfer, 0.004), Tall)],
        ArcSegments=8)
    Kit.Loft('Body.Shell.Nose', 'CameraShell', FrameAt((Front, 0.0, Axis), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)), [
        (RoundedRectangle(2 * Half - 0.012, Tall - 0.016, 0.0065), -0.004),
        (RoundedRectangle(2 * Half - 0.022, Tall - 0.028, 0.0060), 0.0),
        (RoundedRectangle(2 * Half - 0.048, Tall - 0.056, 0.0060), 0.0240)])

    #-- the control panel a 1st AC actually drives ----------------------------------------------------------
    Left = WallFrame((Middle + 0.030, -Half, Axis + 0.012), (0.0, -1.0, 0.0))
    MilledPocket(Kit, 'Body.Shell.CtrlPocket', Left.ShiftedLocal((0.0, 0.0, 0.0)),
                 0.156, 0.080, Wall=0.0065, Lip=0.0042, Round=0.008)
    TouchPanel(Kit, 'Panel.Display', Left.ShiftedLocal((0.030, 0.006, 0.0014)), 0.062, 0.044)
    KeyPad(Kit, 'Panel.Key', Left.ShiftedLocal((0.030, -0.023, 0.0014)), 4, 1, 0.0165, 0.0082, 0.0024)
    KeyPad(Kit, 'Panel.Soft', Left.ShiftedLocal((-0.048, 0.004, 0.0014)), 2, 3, 0.0160, 0.0092, 0.0026)
    Kit.Revolve('Panel.Record', 'SignalRed', FrameAt(Left.Place((-0.020, 0.020, 0.0014)), Left.ZAxis),
                RoundedLathe([(0.0, 0.0), (0.0100, 0.0), (0.0100, 0.0054), (0.0, 0.0054)], 0.0020,
                             Skip=(0, 3)), 20)
    Knob(Kit, 'Panel.Jog', Left.Place((-0.020, -0.016, 0.0014)), 0.0120, 0.0075, Left.ZAxis,
         'AnodizedBlack', 12)
    Toggle = Kit.Block('Panel.Toggle', 'SatinAluminium',
                       FrameAt(Left.Place((-0.066, 0.022, 0.0014)), Left.ZAxis, Left.XAxis),
                       0.0040, 0.0105, 0.0032, 0.0014)
    Kit.Linear(Toggle, 3, Left.Direct((0.0, -1.0, 0.0)), 0.0140)
    #-- the rosette sits low and forward on the casting, in a band the pocket's land never reaches --------
    Rosette(Kit, 'Body.Rosette', Left.Place((0.062, -0.060, 0.0)), Left.ZAxis, 0.0160)

    #-- assistant side: connector bank, intake, accessory pads ----------------------------------------------
    Right = WallFrame((Middle + 0.030, Half, Axis + 0.012), (0.0, 1.0, 0.0))
    MilledPocket(Kit, 'Body.Shell.PortPocket', Right.ShiftedLocal((0.044, 0.012, 0.0)),
                 0.074, 0.084, Wall=0.0060, Lip=0.0044, Round=0.007)
    PortBank(Kit, 'Ports.Video', Right.ShiftedLocal((0.044, 0.012, 0.0014)),
             [(-0.020, 0.026), (0.020, 0.026), (-0.020, -0.002), (0.020, -0.002),
              (-0.020, -0.028), (0.020, -0.028)], 0.0074, 0.0098)
    LouvreVent(Kit, 'Body.Shell.Intake', Right.ShiftedLocal((-0.058, 0.010, 0.0)), 0.080, 0.062, 8)
    Kit.Profile('Body.Shell.Pad', 'CameraShell', Right.ShiftedLocal((0.0, -0.046, 0.0)),
                RoundedRectangle(0.056, 0.018, 0.0085), 0.0030)
    ThreadBoss(Kit, 'Body.Pad.BossFore', Right.ShiftedLocal((0.012, -0.046, 0.0030)), (0.0, 0.0))
    ThreadBoss(Kit, 'Body.Pad.BossAft', Right.ShiftedLocal((-0.012, -0.046, 0.0030)), (0.0, 0.0))

    #======================================================================================================================
    #  TOP — slotted cheese plate and the carbon handle
    #======================================================================================================================
    Kit.Loft('Body.Cheese', 'AnodizedBlack', FloorFrame((Middle - 0.016, 0.0, Top - 0.001)), [
        (RoundedRectangle(BodyLength.Current - 0.032, 2 * Half - 2 * Chamfer, 0.004), 0.0),
        (RoundedRectangle(BodyLength.Current - 0.036, 2 * Half - 0.014, 0.005), 0.0040),
        (RoundedRectangle(BodyLength.Current - 0.036, 2 * Half - 0.014, 0.005), 0.0100)])
    Lid = WallFrame((Middle - 0.016, 0.0, Top + 0.009), (0.0, 0.0, 1.0))
    BossGrid(Kit, 'Body.Cheese.Boss', Lid, 8, 2, 0.0254)
    for Name, Spot in (('Fore', 0.062), ('Aft', -0.058)):
        Kit.Loft('Handle.%sRiser' % Name, 'AnodizedBlack', FloorFrame((Middle - 0.016 + Spot, 0.0, Top + 0.009)), [
            (RoundedRectangle(0.030, 0.042, 0.005), 0.0),
            (RoundedRectangle(0.025, 0.036, 0.005), 0.0040),
            (RoundedRectangle(0.025, 0.036, 0.005), 0.0300),
            (RoundedRectangle(0.030, 0.040, 0.006), 0.0340)])
        FilletRing(Kit, 'Handle.%sFillet' % Name, (Middle - 0.016 + Spot, 0.0, Top + 0.009),
                   (0.0, 0.0, 1.0), 0.0210, 0.0048, 'AnodizedBlack', 20)
    HandleTop = Top + 0.009 + 0.034
    Kit.Loft('Handle.Beam', 'AnodizedBlack', FloorFrame((Middle - 0.016, 0.0, HandleTop)), [
        (RoundedRectangle(0.176, 0.034, 0.006), 0.0),
        (RoundedRectangle(0.184, 0.042, 0.008), 0.0035),
        (RoundedRectangle(0.184, 0.042, 0.008), 0.0145),
        (RoundedRectangle(0.176, 0.034, 0.006), 0.0180)])
    BossGrid(Kit, 'Handle.Beam.Boss', WallFrame((Middle - 0.016, 0.0, HandleTop + 0.018), (0.0, 0.0, 1.0)),
             6, 1, 0.0254)
    Kit.Revolve('Handle.Grip', 'CarbonFibre',
                FrameAt((Middle - 0.056, 0.0, HandleTop + 0.009), (1.0, 0.0, 0.0)), Lathe(
                    [(0.0, 0.0), (0.0145, 0.0), (0.0145, 0.082), (0.0, 0.082)]), 24)
    Kit.Weld('Handle.Beam', 'Handle.Grip', 'Handle.Beam.Boss')

    #-- the studio viewfinder on its arm --------------------------------------------------------------------
    Root = Lid.Place((0.098, -0.040, 0.0))
    Rosette(Kit, 'Finder.Rosette', Root, (0.0, 0.0, 1.0), 0.0155)
    Ankle = (Root[0], Root[1], Root[2] + 0.0260)
    Elbow = (Root[0] - 0.030, Root[1] - 0.038, Root[2] + 0.092)
    Wrist = (Elbow[0] - 0.072, Elbow[1] + 0.002, Elbow[2] + 0.004)
    Body = Eyepiece(Kit, 'Finder', Wrist, Normalize((-1.0, -0.06, 0.05)), Loupe=0.0265, Length_=0.098)
    BallArm(Kit, 'Finder.Arm', (Root[0], Root[1], Root[2] + 0.0074), [Ankle, Elbow, Wrist],
            0.0080, 0.0118, Extra=(Body,))

    #======================================================================================================================
    #  REAR
    #======================================================================================================================
    BatteryBlock(Kit, 'Power', (Back, 0.0, Axis + 0.008), (-1.0, 0.0, 0.0), 0.096, 0.096, 0.052)
    PortBank(Kit, 'Ports.Tail', WallFrame((Back, 0.0, Base + 0.013), (-1.0, 0.0, 0.0)),
             [(-0.048, 0.0), (-0.024, 0.0), (0.024, 0.0), (0.048, 0.0)], 0.0070, 0.0090)

    #======================================================================================================================
    #  FRONT — mount, prime and the matte box on the rods
    #======================================================================================================================
    Nose = Front + 0.024
    FilletRing(Kit, 'Body.Shell.MountFillet', (Nose, 0.0, Axis), (1.0, 0.0, 0.0), 0.0470, 0.0050,
               'CameraShell', 40)
    Seat = MountRing(Kit, 'Mount', (Nose, 0.0, Axis), (1.0, 0.0, 0.0), 0.0470, 0.0318)
    CineLens(Kit, 'Lens', Seat, (1.0, 0.0, 0.0), LensReach.Current, 0.0482, 0.0320, Hood=False)

    #-- a two-stage carbon matte box carried BY the rods: the bracket jaws run up into the box's own floor,
    #   the opening stays concentric with the glass while the body is lifted clear of the rod train, and the
    #   whole box plus its bracket is one weld group, because that is one bolted-together object ----------
    BoxSpot = 0.040 + 0.70 * RodLength.Current
    RodClamp(Kit, 'Matte.Clamp', BoxSpot, 0.044, RodHeight, RodSpread, RodRadius + 0.0004,
             Rise=0.0195, Drop=0.0140, Width=0.032,
             Extra=('Matte.Rear', 'Matte.Core', 'Matte.StageA', 'Matte.StageB', 'Matte.Shade',
                    'Matte.FlagHinge', 'Matte.TopFlag'))
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        ThumbScrew(Kit, 'Matte.ClampScrew%s' % Side, (BoxSpot, Sign * RodSpread, RodHeight - 0.0140),
                   (0.0, 0.0, -1.0), 0.0080)

    Lift = 0.012
    Stage = FrameAt((0.0, 0.0, Axis + Lift), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0))
    Trap = FrameAt((0.0, 0.0, Axis), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0))
    Kit.Profile('Matte.Rear', 'AnodizedBlack', Trap, RoundedRectangle(0.112, 0.102, 0.006),
                BoxSpot - 0.016, Start=BoxSpot - 0.030, Inner=CircleLoop(0.0430, 28))
    Kit.Profile('Matte.Core', 'CarbonFibre', Stage, RoundedRectangle(0.158, 0.126, 0.008),
                BoxSpot + 0.048, Start=BoxSpot - 0.020, Inner=CircleLoop(0.0420, 28, (0.0, -Lift)))
    for Name, Offset in (('A', 0.004), ('B', 0.022)):
        Kit.Profile('Matte.Stage%s' % Name, 'AnodizedBlack', Stage,
                    RoundedRectangle(0.166, 0.134, 0.008), BoxSpot + Offset + 0.008,
                    Start=BoxSpot + Offset, Inner=RoundedRectangle(0.140, 0.108, 0.006))
    Kit.Profile('Matte.Shade', 'CarbonFibre', Stage, RoundedRectangle(0.172, 0.134, 0.009),
                BoxSpot + 0.058, Start=BoxSpot + 0.044, Inner=RoundedRectangle(0.148, 0.112, 0.007))

    #-- the French flag: a plate on a hinge bar across the box's roof, raked forward --------------------
    Kit.Block('Matte.FlagHinge', 'AnodizedBlack',
              FloorFrame((BoxSpot - 0.008, 0.0, Axis + Lift + 0.059)), 0.016, 0.120, 0.010, 0.003)
    Hinge = FrameAt((BoxSpot - 0.008, 0.0, Axis + Lift + 0.066), Normalize((-0.30, 0.0, 1.0)),
                    (1.0, 0.0, 0.0))
    Kit.Profile('Matte.TopFlag', 'CarbonFibre', Hinge.ShiftedLocal((0.055, 0.0, 0.0)),
                RoundedRectangle(0.110, 0.168, 0.006), 0.0035)

    Kit.Note('Camera.RodLength drives the rod train and the matte box station together.')
    Kit.Weld('Base.Slide', 'Base.Slide.SerrationLeft', 'Base.Slide.SerrationRight', 'Base.Bridge')
    Kit.Weld('Body.Shell', 'Body.Shell.Nose')
    Kit.Weld('Body.Cheese', 'Body.Cheese.Boss', 'Handle.ForeRiser', 'Handle.AftRiser',
             'Handle.ForeFillet', 'Handle.AftFillet')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                        5 · MIRRORLESS CAMERA BODY (A7 IV CLASS)
#------------------------------------------------------------------------------------------------------------------------

def BuildMirrorlessCameraBody():
    """📝 The stills body: a full-frame mirrorless camera in the 131 x 96 x 80 mm class, modelled from the
       Sony a7 IV schematic (131.3 x 96.4 x 79.8 mm, 658 g with battery). Deep hand grip on the operator's
       right, central EVF hump with hot shoe, E-mount throat with the sensor's home behind the prime, tilting
       rear screen, mode and exposure dials on the top plate and the shutter button riding the grip's shoulder.
       Where the flagship cine bodies are machined blocks, this one is a moulded shell over the same skeleton:
       dovetail base, lofted shell, bored mount, geared rings on the lens."""
    Kit = Part(
        'MirrorlessCameraBody',
        'Mirrorless Camera Body',
        'Full-frame mirrorless · deep grip · EVF hump · E-mount prime · tilting rear screen · top dials',
        'Mirrorless camera: body, grip, EVF, mount and compact prime lens.')

    BodyWidth = Kit.Parameter('Mirrorless.BodyWidth', 0.1313, 0.110, 0.150, 'shell width across the optical axis')

    Width = BodyWidth.Current
    Tall = 0.734 * Width
    Depth = 0.054
    Half = 0.5 * Width
    Back, Front = -0.5 * Depth, 0.5 * Depth
    Middle = 0.0

    #======================================================================================================================
    #  BASE — the ARCA dovetail the body really stands on
    #======================================================================================================================
    QuickRelease(Kit, 'Base.Dovetail', (Middle, 0.0), 0.118, 0.058, 0.010)
    Kit.Loft('Base.Bridge', 'SatinAluminium', FloorFrame((Middle, 0.0, 0.010)), [
        (RoundedRectangle(0.116, 0.062, 0.005), 0.0),
        (RoundedRectangle(0.122, 0.066, 0.006), 0.0025),
        (RoundedRectangle(0.120, 0.064, 0.006), 0.0060)])
    Base = 0.016
    Top = Base + Tall
    AxisZ = Base + 0.047

    #======================================================================================================================
    #  SHELL AND GRIP — moulded body with the deep operator's grip sweeping up the right flank
    #======================================================================================================================
    Kit.Loft('Body.Shell', 'CameraShell', FloorFrame((Middle, 0.0, Base)), [
        (RoundedRectangle(Depth - 0.008, Width - 0.008, 0.004), 0.0),
        (RoundedRectangle(Depth, Width, 0.007), 0.006),
        (RoundedRectangle(Depth, Width, 0.007), Tall - 0.006),
        (RoundedRectangle(Depth - 0.008, Width - 0.008, 0.004), Tall)], ArcSegments=8)
    Kit.Loft('Body.Grip', 'CameraShell', FloorFrame((Front - 0.005, -Half + 0.014, Base)), [
        (RoundedRectangle(0.050, 0.032, 0.012), 0.002),
        (RoundedRectangle(0.058, 0.034, 0.014), 0.030),
        (RoundedRectangle(0.056, 0.033, 0.013), 0.055),
        (RoundedRectangle(0.048, 0.030, 0.011), 0.078)], ArcSegments=8)
    #-- shutter button on the grip's shoulder and the front command dial on its brow --------------------------
    Kit.Cylinder('Body.Shutter', 'BrushedSteel', FloorFrame((Front + 0.010, -Half + 0.014, Base + 0.077)), 0.0055, 0.004, Segments=16)
    Knob(Kit, 'Body.FrontDial', (Front + 0.0259, -Half + 0.014, Base + 0.062), 0.0090, 0.0060, (1.0, 0.0, 0.0),
         'AnodizedBlack', 12, Stem=0.004)
    #-- strap lugs and the side port door ----------------------------------------------------------------------
    for Sign, Name in ((-1.0, 'L'), (1.0, 'R')):
        Kit.Block('Body.Lug%s' % Name, 'AnodizedBlack',
                  FloorFrame((0.008, Sign * (Half + 0.0015), Top - 0.021)), 0.018, 0.003, 0.010)
    Kit.Block('Body.PortDoor', 'MattPlastic', FloorFrame((Middle - 0.005, Half + 0.001, AxisZ - 0.020)),
              0.030, 0.002, 0.040)

    #======================================================================================================================
    #  EVF HUMP AND HOT SHOE
    #======================================================================================================================
    Kit.Loft('Body.Hump', 'CameraShell', FloorFrame((0.002, 0.0, Top - 0.006)), [
        (RoundedRectangle(0.048, 0.034, 0.009), 0.0),
        (RoundedRectangle(0.054, 0.042, 0.012), 0.010),
        (RoundedRectangle(0.050, 0.040, 0.011), 0.020),
        (RoundedRectangle(0.040, 0.031, 0.008), 0.026)], ArcSegments=8)
    for Sign, Name in ((-1.0, 'L'), (1.0, 'R')):
        Kit.Block('Body.ShoeRail%s' % Name, 'BrushedSteel',
                  FloorFrame((0.002, Sign * 0.0093, Top + 0.0205)), 0.019, 0.0026, 0.0032)
    Kit.Block('Body.ShoePlate', 'BrushedSteel', FloorFrame((0.002, 0.0, Top + 0.0202)), 0.019, 0.016, 0.0012)
    #-- eyepiece: neck out of the hump's rear face, diopter ring, rubber cup and loupe glass -------------------
    Kit.Cylinder('Finder.Eyecup', 'AnodizedBlack', FrameAt((-0.018, 0.0, Top + 0.008), (-1.0, 0.0, 0.0)),
                 0.0135, 0.016, Segments=24)
    Knurl(Kit, 'Finder.Diopter', (-0.0285, 0.0, Top + 0.008), (-1.0, 0.0, 0.0), 0.0155, 0.005, 20, 0.0012,
          'AnodizedBlack', Bore=0.0135)
    Kit.Revolve('Finder.Cup', 'GripRubber', FrameAt((-0.034, 0.0, Top + 0.008), (-1.0, 0.0, 0.0)),
                RoundedLathe([(0.0115, 0.0), (0.0175, 0.0), (0.0180, 0.008), (0.0155, 0.014), (0.0120, 0.014)], 0.002), 24)
    Kit.Cylinder('Finder.Glass', 'FresnelGlass', FrameAt((-0.047, 0.0, Top + 0.008), (-1.0, 0.0, 0.0)),
                 0.0122, 0.002, Segments=20)

    #======================================================================================================================
    #  REAR — tilting screen on its hinge, control dial, joystick and buttons
    #======================================================================================================================
    LcdFrame = FrameAt((Back, 0.006, AxisZ + 0.002), (-1.0, 0.0, 0.0), (0.0, 0.0, 1.0))
    Kit.Block('Lcd.Bezel', 'AnodizedBlack', LcdFrame, 0.052, 0.076, 0.006, Round=0.003)
    Kit.Block('Lcd.Glass', 'ScreenPanel', FrameAt((Back - 0.006, 0.006, AxisZ + 0.002), (-1.0, 0.0, 0.0), (0.0, 0.0, 1.0)),
              0.046, 0.070, 0.002)
    Kit.Cylinder('Lcd.Hinge', 'AnodizedBlack', FrameAt((Back - 0.0045, 0.006 - 0.028, AxisZ + 0.030), (0.0, 1.0, 0.0)),
                 0.0040, 0.056, Segments=14)
    Kit.Weld('Lcd.Bezel', 'Lcd.Glass', 'Lcd.Hinge')
    Knob(Kit, 'Rear.Dial', (Back - 0.0043, -Half + 0.020, AxisZ + 0.012), 0.0100, 0.0080, (-1.0, 0.0, 0.0),
         'AnodizedBlack', 12, Stem=0.004)
    Kit.Cylinder('Rear.Joystick', 'MattPlastic', FrameAt((Back, -Half + 0.020, AxisZ + 0.028), (-1.0, 0.0, 0.0)),
                 0.0040, 0.005, Segments=14)
    Kit.Cylinder('Rear.AfOn', 'AnodizedBlack', FrameAt((Back, -0.030, AxisZ + 0.036), (-1.0, 0.0, 0.0)),
                 0.0050, 0.003, Segments=16)

    #======================================================================================================================
    #  TOP PLATE — mode dial, exposure dial, and the front furniture
    #======================================================================================================================
    Knurl(Kit, 'Top.ModeDial', (0.010, Half - 0.019, Top), (0.0, 0.0, 1.0), 0.0145, 0.009, 24, 0.0015,
          'AnodizedBlack', Bore=0.0135)
    Kit.Cylinder('Top.ModeCap', 'BrushedSteel', FloorFrame((0.010, Half - 0.019, Top + 0.009)), 0.0135, 0.002, Segments=24)
    Knurl(Kit, 'Top.ExpoDial', (Front - 0.016, -Half + 0.017, Top), (0.0, 0.0, 1.0), 0.0125, 0.008, 24, 0.0015,
          'AnodizedBlack', Bore=0.0115)
    Kit.Cylinder('Top.ExpoCap', 'BrushedSteel', FloorFrame((Front - 0.016, -Half + 0.017, Top + 0.008)), 0.0115, 0.002, Segments=20)
    Kit.Cylinder('Body.LensRelease', 'AnodizedBlack', FrameAt((Front + 0.0236, -0.048, AxisZ + 0.002), (1.0, 0.0, 0.0)),
                 0.0050, 0.004, Segments=16)
    Kit.Cylinder('Body.AfLamp', 'SignalRed', FrameAt((Front + 0.0193, -0.048, AxisZ + 0.030), (1.0, 0.0, 0.0)),
                 0.0032, 0.002, Segments=12)

    #======================================================================================================================
    #  FRONT — the E-mount and the compact prime riding on it
    #======================================================================================================================
    FilletRing(Kit, 'Body.MountFillet', (Front, 0.0, AxisZ), (1.0, 0.0, 0.0), 0.0340, 0.0040, 'CameraShell', 36)
    Seat = MountRing(Kit, 'Mount', (Front, 0.0, AxisZ), (1.0, 0.0, 0.0), Flange=0.0320, Bore=0.0233)
    Kit.Cylinder('Lens.Shank', 'AnodizedBlack', FrameAt((Front + 0.010, 0.0, AxisZ), (1.0, 0.0, 0.0)),
                 0.0200, Seat[0] - Front - 0.010, Segments=24)
    Kit.Revolve('Lens.Barrel', 'AnodizedBlack', FrameAt(Seat, (1.0, 0.0, 0.0)),
                RoundedLathe([(0.019, 0.0), (0.0335, 0.0), (0.0335, 0.020), (0.0345, 0.028), (0.0345, 0.044),
                              (0.0320, 0.052), (0.0270, 0.052), (0.0270, 0.046), (0.024, 0.040), (0.019, 0.0)], 0.0015), 36)
    Kit.Revolve('Lens.Glass', 'FresnelGlass', FrameAt((Seat[0] + 0.044, 0.0, AxisZ), (1.0, 0.0, 0.0)),
                RoundedLathe([(0.0, 0.0), (0.0268, 0.0), (0.0268, 0.0025), (0.012, 0.0045), (0.0, 0.005)], 0.0012,
                             Skip=(0, 4)), 32)
    Knurl(Kit, 'Lens.Focus', (Seat[0] + 0.024, 0.0, AxisZ), (1.0, 0.0, 0.0), 0.0375, 0.016, 36, 0.0018,
          'AnodizedBlack', Bore=0.0345)
    Knurl(Kit, 'Lens.Aperture', (Seat[0] + 0.004, 0.0, AxisZ), (1.0, 0.0, 0.0), 0.0362, 0.008, 32, 0.0015,
          'AnodizedBlack', Bore=0.0335)

    Kit.Note('Mirrorless.BodyWidth drives the shell, grip, hump and rear screen together.')
    Kit.Weld('Base.Dovetail', 'Base.Dovetail.Pad', 'Base.Bridge')
    Kit.Weld('Body.Shell', 'Body.Grip', 'Body.Hump', 'Body.ShoeRail*', 'Body.ShoePlate', 'Body.Lug*',
             'Body.PortDoor', 'Body.Shutter', 'Body.MountFillet', 'Body.FrontDial.Stem', 'Body.LensRelease',
             'Body.AfLamp', 'Finder.Eyecup', 'Finder.Cup', 'Finder.Glass')
    Kit.Weld('Lens.Barrel', 'Lens.Shank', 'Lens.Glass')
    return Kit
