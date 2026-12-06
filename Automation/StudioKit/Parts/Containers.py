#==========================================================================================================================================
#                                                          CONTAINERS.PY
#==========================================================================================================================================
# 🧩 Intermodal cargo containers: the 20 ft dry van, the 40 ft high cube, a 20 ft reefer with its machinery
#    end, and the 10 ft site store that materials actually live in on a job.
#
#    A container is not a box with stripes on it. It is a welded steel frame — eight corner castings, four
#    corner posts, four rails — with corrugated sheet skinned onto it, and everything about how it reads
#    comes from that frame: the castings stand proud at every corner, the sheet is recessed between the
#    rails, and the doors are a separate weldment hung on pins with locking bars running top to bottom.

import math

from Assembly import Part, RoundedRectangle
from Geometry import CircleLoop, FrameAt, PolygonLoop
from Parts.Common import Beam, Outline, Section, Sleeve

Slip = 0.0004        # the clearance a pinned or bored fit actually has
Recess = 0.1000      # how far the sealing plane of the doors sits inside the corner castings
Cam = 1.1500         # height of the cam handles: where a hand falls, not where the model is easiest
Crest = 0.0390       # inner face of a wall skin, so the finished face of the corrugation sits flush

#------------------------------------------------------------------------------------------------------------------------
#                                                     FRAMES AND SECTIONS
#------------------------------------------------------------------------------------------------------------------------


def Upright(Spot, Heading):
    """A frame standing at `Spot` with +z up and +x along `Heading`; local +y is 90° to its left, which is the
       outward face of a wall run anticlockwise round the box."""
    return FrameAt(Spot, (0.0, 0.0, 1.0), Heading)


def BoredLug(Target, Caption, Material, Spot, Bore, Back, Front, Across, Thick, Round=0.0100):
    """📝 A flat lug with a vertical bore, reaching `Back` behind the bore and `Front` in front of it.

       This is what actually holds a locking bar: a bracket that the bar runs THROUGH. A bracket that merely
       touches the bar is a bracket the bar falls out of, and one modelled as a solid block with the bar
       buried in it is two parts sharing one volume. Asymmetric on purpose — the lug has to reach back far
       enough to land on the door frame no matter where the corrugations fall."""
    Loop = Outline([(-Back, -0.5 * Across), (Front, -0.5 * Across),
                    (Front, 0.5 * Across), (-Back, 0.5 * Across)], Round)
    return Target.Profile(Caption, Material, FrameAt(Spot, (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                          Loop, Thick, Inner=CircleLoop(Bore, 16), ArcSegments=5)


def CornerCasting(Target, Caption, Material, Spot):
    """📝 The 178 × 162 × 118 cast steel block every corner of every container in the world is built around.

       It is bored: the oval aperture is how a spreader twistlock, a lashing rod or the next container in the
       stack gets hold of it, and a corner casting modelled as a plain block is the single clearest tell that
       a container was eyeballed rather than measured."""
    return Target.Profile(Caption, Material,
                          FrameAt((Spot[0], Spot[1], Spot[2] - 0.0590), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                          RoundedRectangle(0.1780, 0.1620, 0.0160), 0.1180,
                          Inner=RoundedRectangle(0.1200, 0.0620, 0.0300), ArcSegments=5)


def CorrugatedWall(Target, Caption, Material, Spot, Heading, Length, Height, Thick=0.0025, Pitch=0.2740,
                   Depth=0.0360, Crest=0.1020, Flank=0.0440, Margin=0.1500, Ribs=True):
    """📝 A corrugated panel: the skin, plus ONE live linear array of trapezoidal corrugations standing off it.

       Container sheet is pressed, not flat, and the corrugation is structural — it is the only thing stopping
       a 2 mm wall oil-canning under a stacked load. Modelling it as an array rather than a texture costs a
       few hundred triangles and keeps the pitch a slider in the document, which matters because the pitch is
       what the eye reads the size of a container by: the same 275 mm trough on a 6 m box and a 12 m box is
       the cue that tells you which one you are looking at.

       `Spot` sits on the INNER face of the skin at mid-length, on the base line. The corrugations stand out
       along the frame's local +y, so run the wall anticlockwise round the box and the ribs face outwards."""
    Carrier = Upright(Spot, Heading)
    if not Ribs:
        #   An insulated wall is foamed between two flat skins: there is no press tool anywhere near it, so
        #   there is nothing to corrugate. Give it the thickness of the panel instead of the ribs.
        Target.Profile(Caption, Material, Carrier,
                       PolygonLoop([(-0.5 * Length, 0.0), (0.5 * Length, 0.0),
                                    (0.5 * Length, Thick + 0.0075), (-0.5 * Length, Thick + 0.0075)]),
                       Height)
        return 0
    Target.Profile(Caption, Material, Carrier,
                   PolygonLoop([(-0.5 * Length, 0.0), (0.5 * Length, 0.0),
                                (0.5 * Length, Thick), (-0.5 * Length, Thick)]), Height)
    Count = max(2, int((Length - 2.0 * Margin) // Pitch) + 1)
    Half = 0.5 * Crest
    Rib = Target.Profile('%s.Rib' % Caption, Material,
                         Carrier.ShiftedLocal((-0.5 * (Count - 1) * Pitch, 0.0, 0.0)),
                         PolygonLoop([(-Half - Flank, Thick - 0.0006), (-Half, Thick + Depth),
                                      (Half, Thick + Depth), (Half + Flank, Thick - 0.0006)]), Height)
    Target.Linear(Rib, Count, Heading, Pitch)
    return Count


def RibbedRoof(Target, Caption, Material, Centre, Length, Width, Base, Thick=0.0025, Pitch=0.2740,
               Depth=0.0260, Crest=0.1020, Flank=0.0420, Margin=0.1600, Ribs=True):
    """The roof sheet: the same corrugation lying down, running across the box the way rain has to."""
    Carrier = FrameAt((Centre[0], Centre[1], Base), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0))
    Target.Profile(Caption, Material, Carrier, RoundedRectangle(Length, Width, 0.0060),
                   Thick + (0.0 if Ribs else 0.0075), ArcSegments=4)
    if not Ribs:
        return 0
    Count = max(2, int((Length - 2.0 * Margin) // Pitch) + 1)
    Half = 0.5 * Crest
    Rib = Target.Profile('%s.Rib' % Caption, Material,
                         Carrier.ShiftedLocal((-0.5 * (Count - 1) * Pitch, 0.0, 0.0)),
                         PolygonLoop([(-Half - Flank, -0.5 * Width), (-Half, -0.5 * Width),
                                      (Half, -0.5 * Width), (Half + Flank, -0.5 * Width),
                                      (Half + Flank, 0.5 * Width), (Half, 0.5 * Width),
                                      (-Half, 0.5 * Width), (-Half - Flank, 0.5 * Width)]),
                         Depth, Start=Thick)
    Target.Linear(Rib, Count, (1.0, 0.0, 0.0), Pitch)
    return Count


def Louvre(Target, Caption, Material, Spot, Normal, Width, Height, Slats=4, Deep=0.0160, Blade=0.0180):
    """📝 A bolt-on louvre vent: a shallow pan on the face of a panel with a live array of slats across it.
       `Spot` is the centre of the vent, `Normal` points out of the wall.

       It stands PROUD, and it has to. A vent set flush into a corrugated wall is a vent with two
       corrugations running straight through the middle of it, because the ribs are 36 mm deep and the
       louvre is 16 — which is exactly why the real ones are pressed pans bolted over the crests."""
    Carrier = FrameAt(Spot, Normal, (0.0, 0.0, 1.0))      # local z out of the wall, local x up it
    Target.Profile(Caption, Material, Carrier, RoundedRectangle(Height, Width, 0.0140), Deep,
                   ArcSegments=4)
    Gap = (Height - 0.0320) / Slats
    Slat = Target.Profile('%s.Slat' % Caption, Material,
                          Carrier.ShiftedLocal((-0.5 * (Height - 0.0320 - Gap), 0.0, Deep)),
                          RoundedRectangle(Blade, Width - 0.0360, 0.0040), 0.0080, ArcSegments=3)
    Target.Linear(Slat, Slats, (0.0, 0.0, 1.0), Gap)


#------------------------------------------------------------------------------------------------------------------------
#                                                        THE SHELL
#------------------------------------------------------------------------------------------------------------------------


def ContainerShell(Kit, Length, Width, Height, Skin, Steel='WeatheredSteel', Nose=True, Pockets=(),
                   Bows=0, Ribs=True, Bay=0.0):
    """📝 Everything but the doors: castings, posts, rails, understructure, deck, skin and roof, authored as
       ONE weldment because that is exactly what it is — a container is welded up as a frame and skinned, and
       pretending the side sheet is a separate part that merely touches the rails would be a lie the auditor
       would be right to flag.

       `Pockets` are forklift pocket centres; the bottom side rail is built in segments around them and a
       rectangular tube is run across at each, because a pocket is a hole right through the understructure
       and a rail drawn straight past one is the other classic container mistake.

       `Bay` recesses the nose end by that much and frames the mouth with its own header and sill — the
       machinery well of a reefer. The floor stops at the back of it, because a deck sheet carried on into
       the well is a plywood slab sitting where the compressor goes.

       Returns the door opening the leaves have to fill."""
    HalfLength, HalfWidth = 0.5 * Length, 0.5 * Width
    Post, Rail, Deck = 0.0900, 0.1180, 0.1600                 # corner post across, casting, top of the floor
    Sill, Head = 0.1500, Height - 0.1000                      # the skin runs between these

    #-- the eight castings, and the posts and rails welded between them -----------------------------------
    for Index, (SignX, SignY, Level) in enumerate(
            [(X, Y, Z) for Z in (0.0590, Height - 0.0590) for Y in (-1.0, 1.0) for X in (-1.0, 1.0)]):
        CornerCasting(Kit, 'Shell.Casting%d' % (Index + 1), Steel,
                      (SignX * (HalfLength - 0.0890), SignY * (HalfWidth - 0.0810), Level))

    for Index, (SignX, SignY) in enumerate([(X, Y) for Y in (-1.0, 1.0) for X in (-1.0, 1.0)]):
        Beam(Kit, 'Shell.Post%d' % (Index + 1), Skin,
             (SignX * (HalfLength - 0.0600), SignY * (HalfWidth - 0.0450), Rail),
             (0.0, 0.0, 1.0), Height - 2.0 * Rail, 0.0900, 0.0800, 0.0120)

    for Index, SignY in enumerate((-1.0, 1.0)):
        Beam(Kit, 'Shell.RailTop%d' % (Index + 1), Skin,
             (-HalfLength + Rail, SignY * (HalfWidth - 0.0380), Height - 0.0640), (1.0, 0.0, 0.0),
             Length - 2.0 * Rail, 0.0760, 0.1080, 0.0100)
        #-- the bottom rail, in segments where a forklift pocket runs through it --------------------------
        Edges = [-HalfLength + Rail] + [Value for Spot in Pockets for Value in
                                        (Spot - 0.2050, Spot + 0.2050)] + [HalfLength - Rail]
        for Piece in range(len(Edges) // 2):
            Start, Finish = Edges[2 * Piece], Edges[2 * Piece + 1]
            Beam(Kit, 'Shell.RailLow%d%d' % (Index + 1, Piece + 1), Skin,
                 (Start, SignY * (HalfWidth - 0.0340), 0.0900), (1.0, 0.0, 0.0),
                 Finish - Start, 0.0680, 0.1240, 0.0090)

    for Spot in Pockets:
        Beam(Kit, 'Shell.Pocket%d' % (Pockets.index(Spot) + 1), Steel,
             (Spot, -HalfWidth + 0.0340, 0.0900), (0.0, 1.0, 0.0), Width - 0.0680,
             0.4100, 0.1240, 0.0090, Bore=0.0080)

    #-- understructure: cross members on edge under the deck, and the plywood floor on top of them --------
    Gauge = 0.4800
    Spans = max(2, int((Length - 0.5) // Gauge) + 1)
    Cross = Beam(Kit, 'Shell.Cross', Steel, (-0.5 * (Spans - 1) * Gauge, -HalfWidth + 0.0400, 0.0960),
                 (0.0, 1.0, 0.0), Width - 0.0800, 0.0600, 0.1100, 0.0060)
    Kit.Linear(Cross, Spans, (1.0, 0.0, 0.0), Gauge)
    #   The floor stops behind the door sill, and behind the back wall of the machinery well rather than
    #   flush with it. A deck sheet run to the full length pokes its edge out under the doors, and an edge
    #   left in the same plane as a panel's face is a stripe of plywood flickering through it — both read
    #   as bare chipboard along the bottom of a closed container.
    Head_, Foot_ = HalfLength - Recess - Post, -HalfLength + (Bay + 0.0400 if Bay else Post)
    Kit.Profile('Shell.Deck', 'Plywood',
                FrameAt((0.5 * (Head_ + Foot_), 0.0, Deck - 0.0280), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                RoundedRectangle(Head_ - Foot_, Width - 2.0 * 0.0680, 0.0080), 0.0280, ArcSegments=4)

    #-- the skin. Run the walls anticlockwise so every corrugation stands outward ---------------------------
    CorrugatedWall(Kit, 'Shell.Side1', Skin, (0.0, -HalfWidth + Crest, Sill), (-1.0, 0.0, 0.0),
                   Length - 0.1800, Head - Sill, Ribs=Ribs)
    CorrugatedWall(Kit, 'Shell.Side2', Skin, (0.0, HalfWidth - Crest, Sill), (1.0, 0.0, 0.0),
                   Length - 0.1800, Head - Sill, Ribs=Ribs)
    if Nose:
        CorrugatedWall(Kit, 'Shell.Nose', Skin, (-HalfLength + Crest, 0.0, Sill), (0.0, 1.0, 0.0),
                       Width - 0.1600, Head - Sill, Margin=0.1200, Ribs=Ribs)
    RibbedRoof(Kit, 'Shell.Roof', Skin, (0.0, 0.0, 0.0), Length - 2.0 * Rail, Width - 0.0900,
               Height - 0.0260, Ribs=Ribs)

    #-- the door end: header and sill between the two door posts ------------------------------------------
    Opening = (Width - 2.0 * Post - 0.0120, Height - 0.2600 - Deck)
    Mouths = [('Shell', HalfLength - Recess)] + ([('Nose', -HalfLength + 0.0300)] if Bay else [])
    for Caption, Mouth in Mouths:
        Sense = 1.0 if Caption == 'Shell' else -1.0
        Beam(Kit, '%s.Header' % Caption, Skin,
             (Mouth - Sense * 0.0450, -HalfWidth + 0.0850, Height - 0.1355),
             (0.0, 1.0, 0.0), Width - 0.1700, 0.0900, 0.2190, 0.0100)
        Beam(Kit, '%s.Sill' % Caption, Skin, (Mouth - Sense * 0.0450, -HalfWidth + 0.0850, 0.1015),
             (0.0, 1.0, 0.0), Width - 0.1700, 0.0900, 0.1470, 0.0100)

    #-- roof bows, on the long boxes that need them -------------------------------------------------------
    if Bows:
        Bow = Beam(Kit, 'Shell.Bow', Skin, (-0.5 * (Bows - 1) * (Length / (Bows + 1.0)),
                                             -HalfWidth + 0.0420, Height - 0.0900),
                   (0.0, 1.0, 0.0), Width - 0.0840, 0.0620, 0.0620, 0.0070)
        Kit.Linear(Bow, Bows, (1.0, 0.0, 0.0), Length / (Bows + 1.0))

    Kit.Weld('Shell.*', 'Nose.*')
    return Opening


def ContainerDoors(Kit, Length, Width, Height, Skin, Steel='WeatheredSteel', Ribs=True):
    """📝 Two leaves on pinned hinges, each with two locking bars running the full height into cam keepers on
       the header and the sill.

       The hinge is the joint worth getting right, and it is a joint in two planes. The PIN stands on a blade
       welded to the door post; the BARREL is bored on the leaf and drops over it — so the two weldments are
       held together by a fit rather than by touching. The blade and the barrel then have to be stacked in z
       rather than side by side, because in plan they occupy the same ring of space: that is why a real hinge
       has a gap between its knuckles, and a hinge modelled without one is two castings sharing a volume.

       Each bar runs through two bored guide lugs on its own leaf and into a keeper lug on the frame above
       and below, so it is captive at four points up its length — which is what lets a container door be
       slammed — and the cam handle stands off it at hand height, between the guides, where a hand falls."""
    HalfLength, HalfWidth = 0.5 * Length, 0.5 * Width
    Face = HalfLength - Recess                                # the plane the leaves hang in
    Low, High = 0.1800, Height - 0.2500                       # the opening the leaves fill
    Clear, Thick = 0.0060, 0.0480
    Leaf = 0.5 * (Width - 0.1800) - Clear      # the leaves meet the posts, with a seal's worth of gap
    BarX = Face + 0.0620                                      # the locking bars stand clear of the crests
    Step = 0.5 * (High - Low - 0.1900)

    for Index, SignY in enumerate((-1.0, 1.0)):
        Name = 'Leaf%d' % (Index + 1)
        Middle = SignY * (0.5 * Leaf + 0.5 * Clear)
        Hinge = SignY * (HalfWidth - 0.1310)           # between the leaf's edge and the corner post

        #-- the leaf: a perimeter frame with a corrugated panel let into it ------------------------------
        Kit.Profile('%s.Frame' % Name, Skin, Section((Face, Middle, 0.5 * (Low + High)), (1.0, 0.0, 0.0)),
                    RoundedRectangle(High - Low, Leaf, 0.0120), Thick,
                    Inner=RoundedRectangle(High - Low - 0.1600, Leaf - 0.1600, 0.0080), ArcSegments=4)
        CorrugatedWall(Kit, '%s.Skin' % Name, Skin, (Face + 0.0060, Middle, Low), (0.0, -1.0, 0.0),
                       Leaf - 0.0400, High - Low, Pitch=0.2480, Depth=0.0300, Crest=0.0900,
                       Flank=0.0380, Margin=0.0800, Ribs=Ribs)

        #-- hinges: a blade and pin on the post, a bored barrel on the leaf, stacked clear of each other -
        Pivot = Face + 0.0700                      # the pin line, clear in front of the leaf's own face
        for Knuckle in range(3):
            Root = Low + 0.0200 + Knuckle * Step
            Kit.Cylinder('Shell.Pin%d%d' % (Index + 1, Knuckle + 1), Steel,
                         FrameAt((Pivot, Hinge, Root), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                         0.0140, 0.1500, Segments=18)
            Kit.Profile('Shell.Blade%d%d' % (Index + 1, Knuckle + 1), Steel,
                        Section((Pivot + 0.0020, SignY * (HalfWidth - 0.1390), Root + 0.0240),
                                (0.0, SignY, 0.0)),
                        RoundedRectangle(0.0360, 0.0400, 0.0070), 0.0900, ArcSegments=4)
            Sleeve(Kit, '%s.Hinge%d' % (Name, Knuckle + 1),
                   (Pivot, Hinge, Root + 0.0580), (0.0, 0.0, 1.0),
                   0.0140 + Slip, 0.0255, 0.0700, Steel, 0.0030, 20)

        #-- two locking bars per leaf, through bored lugs, into keepers on the header and the sill -------
        for Side, Offset in enumerate((-0.2300, 0.2300)):
            Spot = Middle + Offset
            Kit.Cylinder('%s.Bar%d' % (Name, Side + 1), Steel,
                         FrameAt((BarX, Spot, Low - 0.0520), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                         0.0145, High - Low + 0.1440, Segments=18)
            for Level, Height_ in (('Low', Cam - 0.4500), ('Top', Cam + 0.7700)):
                BoredLug(Kit, '%s.Guide%d%s' % (Name, Side + 1, Level), Steel,
                         (BarX, Spot, Height_), 0.0145 + Slip, 0.0640, 0.0320, 0.0600, 0.0260)
            for Level, Height_ in (('Low', Low - 0.0440), ('Top', High + 0.0180)):
                BoredLug(Kit, 'Shell.Keeper%d%d%s' % (Index + 1, Side + 1, Level), Steel,
                         (BarX, Spot, Height_), 0.0145 + Slip, 0.0750, 0.0300, 0.0580, 0.0260)
            #-- the cam handle, at hand height between the two guides ----------------------------------
            Kit.Profile('%s.Handle%d' % (Name, Side + 1), Steel,
                        Section((BarX, Spot, Cam), (0.0, -SignY, 0.0)),
                        RoundedRectangle(0.0290, 0.0280, 0.0090), 0.2200, ArcSegments=4)

        #-- the CSC plate, riveted to the crests where it always is --------------------------------------
        if Index == 0:
            Kit.Profile('%s.Plate' % Name, 'SatinAluminium',
                        Section((Face + 0.0052 + (0.0325 if Ribs else 0.0100), Middle + 0.2600, 1.3400),
                                (1.0, 0.0, 0.0)),
                        RoundedRectangle(0.2000, 0.2800, 0.0060), 0.0032, ArcSegments=4)

        Kit.Weld('%s.Frame' % Name, '%s.Skin*' % Name, '%s.Guide*' % Name, '%s.Hinge*' % Name,
                 '%s.Plate' % Name, '%s.Lock*' % Name, '%s.Vent*' % Name)
        Kit.Weld('%s.Bar1' % Name, '%s.Handle1' % Name)
        Kit.Weld('%s.Bar2' % Name, '%s.Handle2' % Name)


#------------------------------------------------------------------------------------------------------------------------
#                                                      20 FT DRY VAN
#------------------------------------------------------------------------------------------------------------------------


def BuildShippingContainer20():
    """📝 The 1AAA-series 20 ft dry van: 6058 × 2438 × 2591 over the castings, forklift pockets through the
       understructure, doors on the aft end."""
    Kit = Part(
        'ShippingContainer20',
        'Shipping Container 20 ft',
        'ISO 1CC dry van · 6058 x 2438 x 2591 mm · corrugated steel · forklift pockets · twin cargo doors',
        'Standard 20-foot intermodal shipping container with cargo doors and forklift pockets.')

    Long = Kit.Parameter('Container.Length', 6.058, 2.991, 12.192, 'length over the corner castings')
    Tall = Kit.Parameter('Container.Height', 2.591, 2.200, 2.896, 'height over the corner castings')
    Wide = 2.438

    ContainerShell(Kit, Long.Current, Wide, Tall.Current, 'ContainerBlue', Pockets=(-1.0250, 1.0250))
    ContainerDoors(Kit, Long.Current, Wide, Tall.Current, 'ContainerBlue')

    Kit.Note('Container.Length re-counts the corrugations and re-spans the understructure.')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                    40 FT HIGH CUBE
#------------------------------------------------------------------------------------------------------------------------


def BuildHighCubeContainer40():
    """📝 The 40 ft high cube: 12192 mm long and 2896 mm tall — 305 mm taller than a standard box, which is why
       it carries roof bows across the span and no forklift pockets. Nothing picks a 40 up from the side."""
    Kit = Part(
        'HighCubeContainer40',
        'High Cube Container 40 ft',
        'ISO 1AAA high cube · 12192 x 2438 x 2896 mm · roof bows · twin cargo doors',
        '40-foot high-cube intermodal container in oxide red, the long box of the stack.')

    Long = Kit.Parameter('Container.Length', 12.192, 6.058, 13.716, 'length over the corner castings')
    Tall = Kit.Parameter('Container.Height', 2.896, 2.400, 2.896, 'height over the corner castings')
    Wide = 2.438

    ContainerShell(Kit, Long.Current, Wide, Tall.Current, 'ContainerOxide', Bows=5)
    ContainerDoors(Kit, Long.Current, Wide, Tall.Current, 'ContainerOxide')

    Kit.Note('Container.Length drives the corrugation count, the cross members and the roof bows together.')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                      20 FT REEFER
#------------------------------------------------------------------------------------------------------------------------


def BuildReeferContainer():
    """📝 The 20 ft integral reefer. Two things make it read as one rather than as a white dry van: the walls
       are FLAT, because the insulation is foamed between skins and there is nothing to press a corrugation
       into, and one whole end is the machinery — condenser grille, two fans, the control panel and the
       plug box, recessed back behind the line of the castings so nothing hangs outside the ISO envelope."""
    Kit = Part(
        'ReeferContainer',
        'Reefer Container 20 ft',
        'ISO 1CC integral reefer · flat insulated skins · recessed machinery end · twin condenser fans',
        'Refrigerated 20-foot container with its machinery end: condenser fans, control panel and plug box.')

    Long = Kit.Parameter('Container.Length', 6.058, 5.000, 12.192, 'length over the corner castings')
    Tall = Kit.Parameter('Container.Height', 2.591, 2.400, 2.896, 'height over the corner castings')
    Fans = Kit.Parameter('Reefer.FanBlades', 6.0, 3.0, 9.0, 'blades on each condenser fan')
    Wide = 2.438

    ContainerShell(Kit, Long.Current, Wide, Tall.Current, 'ReeferSkin', Nose=False, Ribs=False,
                   Bay=0.4500, Pockets=(-1.0250, 1.0250))
    ContainerDoors(Kit, Long.Current, Wide, Tall.Current, 'ReeferSkin', Ribs=False)

    #-- the machinery, standing in the well and facing OUT of it ------------------------------------------
    #   Everything here is built from the back wall of the well forwards, towards -x. Built the other way
    #   round — which is the easy mistake, because the rest of the box is drawn from the middle out — the
    #   fans, the panel and the plug all end up inside the cargo space behind a blank white end.
    Back = -0.5 * Long.Current + 0.4500
    Kit.Profile('Shell.Plant', 'ReeferSkin', Section((Back, 0.0, 1.2600), (1.0, 0.0, 0.0)),
                RoundedRectangle(2.4600, Wide - 0.1400, 0.0300), 0.0400, ArcSegments=5)

    Blades = int(round(Fans.Current))
    for Index, Spot in enumerate((-0.5200, 0.5200)):
        Sleeve(Kit, 'Shell.Fan%d' % (Index + 1), (Back, Spot, 1.8000), (-1.0, 0.0, 0.0),
               0.2700, 0.3200, 0.0900, 'WeatheredSteel', 0.0040, 36)
        Kit.Cylinder('Shell.Fan%d.Hub' % (Index + 1), 'WeatheredSteel',
                     FrameAt((Back - 0.0260, Spot, 1.8000), (-1.0, 0.0, 0.0), (0.0, 0.0, 1.0)),
                     0.0620, 0.0460, Segments=24)
        Blade = Kit.Profile('Shell.Fan%d.Blade' % (Index + 1), 'MattPlastic',
                            Section((Back - 0.0480, Spot + 0.0560, 1.8000), (0.0, 1.0, 0.0)),
                            RoundedRectangle(0.1300, 0.0170, 0.0060), 0.2080, ArcSegments=4)
        Kit.Radial(Blade, Blades, (Back, Spot, 1.8000), (1.0, 0.0, 0.0))
        Guard = Kit.Profile('Shell.Fan%d.Guard' % (Index + 1), 'WeatheredSteel',
                            Section((Back - 0.0880, Spot - 0.2720, 1.8000), (0.0, 1.0, 0.0)),
                            RoundedRectangle(0.0150, 0.0090, 0.0035), 0.5440, ArcSegments=3)
        Kit.Radial(Guard, 3, (Back, Spot, 1.8000), (1.0, 0.0, 0.0), math.pi)

    #-- the condenser intake, the control panel and the plug box ------------------------------------------
    Louvre(Kit, 'Shell.Grille', 'WeatheredSteel', (Back, 0.0, 0.6000), (-1.0, 0.0, 0.0),
           1.5600, 0.5200, 9, 0.0200, 0.0260)
    Kit.Profile('Shell.Panel', 'MattPlastic', Section((Back - 0.0700, -0.8000, 1.1400), (1.0, 0.0, 0.0)),
                RoundedRectangle(0.3400, 0.4600, 0.0180), 0.0700, ArcSegments=5)
    Kit.Profile('Shell.Panel.Screen', 'ScreenPanel',
                Section((Back - 0.0760, -0.8000, 1.1900), (1.0, 0.0, 0.0)),
                RoundedRectangle(0.1300, 0.2200, 0.0090), 0.0070, ArcSegments=5)
    Kit.Profile('Shell.Plug', 'WeatheredSteel', Section((Back - 0.1300, 0.8000, 1.0600), (1.0, 0.0, 0.0)),
                RoundedRectangle(0.3000, 0.2600, 0.0160), 0.1300, ArcSegments=5)

    Kit.Note('Reefer.FanBlades is a live circular array on both condenser fans; the guards are a\n              second one.')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                   10 FT SITE STORE
#------------------------------------------------------------------------------------------------------------------------


def BuildSiteStoreContainer():
    """📝 The 10 ft site store — the one materials actually live in. Same ISO frame, half the length, and the
       two things that turn a shipping box into a store: a welded lock box over the right-hand cam handle so
       nobody gets a bolt cropper to the padlock, and louvre vents in both side walls so what is inside does
       not sweat."""
    Kit = Part(
        'SiteStoreContainer',
        'Site Store Container 10 ft',
        'ISO 1D site store · 2991 x 2438 x 2591 mm · welded lock box · louvre vents both sides',
        '10-foot site storage container: the lockable green box tools and materials live in on a job.')

    Long = Kit.Parameter('Container.Length', 2.991, 2.400, 6.058, 'length over the corner castings')
    Tall = Kit.Parameter('Container.Height', 2.591, 2.200, 2.896, 'height over the corner castings')
    Vents = Kit.Parameter('Store.VentSlats', 5.0, 3.0, 9.0, 'slats in each louvre vent')
    Wide = 2.438

    ContainerShell(Kit, Long.Current, Wide, Tall.Current, 'ContainerGreen')
    ContainerDoors(Kit, Long.Current, Wide, Tall.Current, 'ContainerGreen')

    #   The vents go on the doors, not the side walls. A side wall has 36 mm corrugations and no room
    #   inside the envelope for a hood to clear them; a door leaf is recessed 100 mm, so a vent bolted over
    #   its crests still sits well inside the castings — which is where the real ones are for the same
    #   reason.
    Slats = int(round(Vents.Current))
    Leaf = 0.5 * (Wide - 0.1800) - 0.0060
    for Index, SignY in enumerate((-1.0, 1.0)):
        Louvre(Kit, 'Leaf%d.Vent' % (Index + 1), 'ContainerGreen',
               (0.5 * Long.Current - Recess + 0.0385, SignY * (0.5 * Leaf + 0.0030), 1.7400),
               (1.0, 0.0, 0.0), 0.4000, 0.3000, Slats, 0.0160, 0.0220)

    #-- the lock box: a steel hood welded over the right-hand handle --------------------------------------
    #   A C-section, open on the side the handle swings in from. A sealed box would be a box with the locking
    #   bar driven through its roof and its floor; the hood has to stop short of the bar, which is exactly
    #   what the real pressing does.
    Face = 0.5 * Long.Current - Recess
    Hood = [(Cam - 0.0700, 0.0300), (Cam - 0.0700, 0.2800), (Cam - 0.0350, 0.2800),
            (Cam - 0.0350, 0.0650), (Cam + 0.0350, 0.0650), (Cam + 0.0350, 0.2800),
            (Cam + 0.0700, 0.2800), (Cam + 0.0700, 0.0300)]
    Kit.Profile('Leaf2.Lock', 'WeatheredSteel',
                Section((Face + 0.0220, 0.0000, 0.0000), (1.0, 0.0, 0.0)),
                Outline([(Z, -Y) for Z, Y in Hood], 0.0100), 0.0620, ArcSegments=4)
    Kit.Profile('Leaf2.Lock.Lip', 'WeatheredSteel',
                Section((Face + 0.0840, 0.1550, Cam), (1.0, 0.0, 0.0)),
                RoundedRectangle(0.1400, 0.2500, 0.0120), 0.0080, ArcSegments=4)

    Kit.Note('Store.VentSlats is a live array in both louvres; the lock box hoods the right-hand handle.')
    return Kit
