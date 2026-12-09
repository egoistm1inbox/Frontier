#==========================================================================================================================================
#                                                          TITANWALKER.PY
#==========================================================================================================================================
# 🧩 HASF-HF-TITAN — heavy armoured assault frame, "Titan series", drone unit S127238IOOA1.
#
#    A two-legged walker on reverse-jointed (digitigrade) legs and tracked feet, carrying a 150 mm cannon
#    two-handed with a belt of rounds looping out of the receiver, and a pair of hinged "82" armour shields
#    on the upper arms. Olive field grey over dark structure, hazard yellow on every edge a crew can walk
#    into, stencil white hull numbers and green sensor glass.
#
#    Like the robots in Robots.py, the machine is authored standing still, in the one pose the SolidArc
#    document and the previews show, and every motion is a second reading of the same geometry:
#
#      · the legs are solved, not keyframed by eye. Each foot follows a planted/swing path on the ground and
#        a closed-form solver turns that path into hip, knee, hock and ankle angles, so a planted track
#        never slides or sinks while the body travels over it;
#      · the arms are solved against the gun. Both fists close round cylindrical handles on the cannon, and
#        a damped least-squares solver keeps them there whatever the elevation;
#      · every hydraulic ram is two links aimed at each other — barrel on one limb, rod on the next — so the
#        rod slides in its barrel as the joint between them works.
#
#    Units are metres, Z up, X forward (the muzzle points along +X), Y to the machine's left.

import math

from Assembly import DomeProfile, Part, RigApply, RigMultiply, RoundedRectangle
from Geometry import (Add, Cross, Dot, FrameAt, Length, Normalize, PolygonLoop, RoundCorners, Scale,
                      Subtract)
from Parts.Robots import Barrel, Casting, Shaft
from Parts.Tracks import TrackBelt

Olive = 'TitanOlive'
Deep = 'TitanOliveDeep'
Hazard = 'TitanHazard'
Stencil = 'TitanStencil'
Lens = 'TitanLens'
Structure = 'RobotGraphite'
Alloy = 'MachinedAlloy'
Seal = 'JointSeal'
GunSteel = 'TitanGunSteel'
Chrome = 'PolishedChrome'
Brass = 'TitanCartridge'
Rubber = 'TyreRubber'
Hose = 'CableJacket'
Amber = 'WarningAmber'
Exhaust = 'ExhaustMetal'

Lateral = (0.0, 1.0, 0.0)
Upward = (0.0, 0.0, 1.0)
Forward = (1.0, 0.0, 0.0)
SideView = (0.0, -1.0, 0.0)          # positive turn about this axis is counter-clockwise seen from the right

#-- 📝 The leg. One number set drives the geometry, the rig and the solver, so they cannot disagree. ----------
HipHeight = 2.950
HipStation = -0.100
LegLane = 0.800
ThighLength = 1.150
ShinLength = 1.350
HockRamHead = 0.70                  # metres down the shin to the hock ram's barrel eye
CannonLength = 0.500                 # the metatarsal: hock to ankle, always parallel to the thigh
ThighRest = math.radians(-55.0)
ShinRest = math.radians(-118.0)

#-- the tracked foot ------------------------------------------------------------------------------------------
TrackRadius = 0.110
TrackThick = 0.030
TrackWidth = 0.360
TrackHub = TrackRadius + TrackThick  # the belt stands on z = 0, which fixes the axle height

#-- the upper body --------------------------------------------------------------------------------------------
WaistPivot = (-0.050, 0.0, 3.250)
LeanPivot = (-0.050, 0.0, 3.331)         # the chest's lean drum rides on top of the turntable ring
ShoulderPoint = (0.000, 0.860, 3.860)
UpperArmLength = 1.000
WristReach = 0.215                  # grip centre back along the forearm to the wrist ball's centre
WristBall = 0.070
ForearmLength = 1.050                # elbow to the centre of the closed fist
NeckPivot = (0.300, 0.0, 4.120)
NodPivot = (0.320, 0.0, 4.160)

#-- the cannon: bore axis, handles, recoil ------------------------------------------------------------------
BoreLane = -0.300
BoreHeight = 3.020
AimPivot = (1.200, BoreLane, BoreHeight)
GripLeft = (0.780, 0.520, 3.150)
GripRight = (1.550, -0.660, 3.000)
MuzzleStation = 6.450
RecoilTravel = 0.450

#-- the walk ------------------------------------------------------------------------------------------------
Stride = 1.100                       # metres a planted foot travels under the body per step
WalkPeriod = 2.400                   # seconds for a full left-right cycle
StanceShare = 0.600                  # fraction of the cycle each foot spends on the ground
StepLift = 0.240
GroundSpeed = Stride / (StanceShare * WalkPeriod)
SampleRate = 24.0
#-- 📝 Every revolute joint is a pin of the child link turning in a bore of the parent: coaxial, so it can turn
#   through any angle without biting, and close enough (one millimetre of play) to read as a bearing.
PinPlay = 0.001
HipShaft = 0.090
KneePin = 0.060
HockPin = 0.050
AnklePin = 0.040
ShieldTrunnion = 0.045
ElbowPin = 0.050
Socket = 0.2015                      # the shoulder cups: one and a half millimetres round the 200 mm ball                    # keys per second written into every baked clip


#------------------------------------------------------------------------------------------------------------------------
#                                                    SMALL GEOMETRY HELPERS
#------------------------------------------------------------------------------------------------------------------------

def Mix(Start, End, Fraction):
    return tuple(Start[Axis] + (End[Axis] - Start[Axis]) * Fraction for Axis in range(3))


def Along2(Angle):
    return (math.cos(Angle), 0.0, math.sin(Angle))


def Plate(Kit, Caption, Material, Centre, Along, Normal, Width, Depth, Thick, Round=0.0):
    """📝 A block centred on `Centre`: `Width` along `Along`, `Depth` across it in the face, `Thick` through
       `Normal`. Every armour panel, rib and strap on the walker is one of these."""
    Through = Normalize(Normal)
    Base = Add(Centre, Scale(Through, -0.5 * Thick))
    return Kit.Block(Caption, Material, FrameAt(Base, Through, Along), Width, Depth, Thick, Round)


def Rod(Kit, Caption, Material, Start, End, Radius, Bore=None, Segments=20):
    Run = Subtract(End, Start)
    return Shaft(Kit, Caption, Material, Start, Normalize(Run), Radius, Length(Run), Bore, Segments)


def Drum(Kit, Caption, Material, Centre, Axis, Radius, Width, Bore=None, Segments=28):
    return Barrel(Kit, Caption, Material, Centre, Axis, Radius, Width, Bore, Segments)


def BoltRow(Kit, Caption, Start, Along, Normal, Count, Step, Head=0.012, Proud=0.008, Material=Alloy):
    """Hex cap screws standing proud of a face, stepped along it — one authored head and a live array."""
    Seat = FrameAt(Add(Start, Scale(Normalize(Normal), -0.002)), Normal, Along)
    One = Kit.Prism(Caption, Material, Seat, Head, 6, Proud + 0.002)
    if Count > 1:
        return Kit.Linear(One, Count, Normalize(Along), Step)
    return One


def BoltCircle(Kit, Caption, Centre, Axis, Circle, Count, Head=0.012, Proud=0.008, Material=Alloy):
    Unit = Normalize(Axis)
    Seat = FrameAt(Add(Centre, Scale(Unit, -0.002)), Unit)
    One = Kit.Prism(Caption, Material, Seat.ShiftedLocal((Circle, 0.0, 0.0)), Head, 6, Proud + 0.002)
    return Kit.Radial(One, Count, Centre, Unit)


def RectLoop(Left, Bottom, Right, Top, Round=0.0):
    Corners = [(Left, Bottom), (Right, Bottom), (Right, Top), (Left, Top)]
    if Round <= 0.0:
        return PolygonLoop(Corners)
    return RoundCorners(Corners, min(Round, 0.45 * min(Right - Left, Top - Bottom)))


def FacePlane(Origin, Right, Out):
    """Sketch plane on a face: x to the reader's right, y up the face, z out of it toward the reader."""
    return FrameAt(Origin, Out, Right)


def Lamp(Kit, Caption, Centre, Facing, Radius=0.045, Glass=Lens, Depth=0.050):
    """A sensor or marker lamp: a dark housing, a machined bezel and the glass set into it."""
    Out = Normalize(Facing)
    #-- `Centre` is on the face it mounts to: the housing sinks a third of its depth into it, the rest stands proud
    Drum(Kit, '%s.Housing' % Caption, Structure, Add(Centre, Scale(Out, 0.2 * Depth)), Out, Radius + 0.018, Depth,
         Segments=24)
    Front = Add(Centre, Scale(Out, 0.7 * Depth))
    Drum(Kit, '%s.Bezel' % Caption, Alloy, Add(Front, Scale(Out, 0.004)), Out, Radius + 0.012, 0.012,
         Radius - 0.004, Segments=24)
    Drum(Kit, '%s.Glass' % Caption, Glass, Add(Front, Scale(Out, 0.003)), Out, Radius, 0.010, Segments=24)


#------------------------------------------------------------------------------------------------------------------------
#                                                     STENCIL NUMERALS
#------------------------------------------------------------------------------------------------------------------------
# 📝 Hull numbers are stencils, so they are drawn the way a stencil is cut: square strokes, no curves to
#    sag, every counter closed by a bar. Each numeral is a raised two-millimetre film of white paint.

def NumeralTwo(Size):
    W, T = 0.60 * Size, 0.15 * Size
    Mid = 0.5 * Size
    Points = [(0.0, 0.0), (W, 0.0), (W, T), (T, T), (T, Mid - 0.5 * T), (W, Mid - 0.5 * T), (W, Size),
              (0.0, Size), (0.0, Size - T), (W - T, Size - T), (W - T, Mid + 0.5 * T), (0.0, Mid + 0.5 * T)]
    return RoundCorners(Points, 0.025 * Size)


def NumeralEight(Size):
    W, T = 0.60 * Size, 0.15 * Size
    Waist = 0.515 * Size
    Lower = (RectLoop(0.0, 0.0, W, Waist, 0.10 * Size), RectLoop(T, T, W - T, Waist - T, 0.03 * Size))
    Inset = 0.05 * Size
    Upper = (RectLoop(Inset, Waist - T, W - Inset, Size, 0.10 * Size),
             RectLoop(Inset + T, Waist, W - Inset - T, Size - T, 0.03 * Size))
    return Lower, Upper


def StencilEightyTwo(Kit, Caption, Origin, Right, Out, Size, Material=Stencil):
    """'82' with its lower-left corner at `Origin` on a face."""
    Film = 0.004
    Lower, Upper = NumeralEight(Size)
    Plane = FacePlane(Origin, Right, Out)
    Kit.Profile('%s.EightLower' % Caption, Material, Plane, Lower[0], Film, Inner=Lower[1])
    Kit.Profile('%s.EightUpper' % Caption, Material, Plane, Upper[0], Film, Inner=Upper[1])
    Kit.Weld('%s.EightLower' % Caption, '%s.EightUpper' % Caption)
    Second = Add(Origin, Scale(Normalize(Plane.XAxis), 0.76 * Size))
    Kit.Profile('%s.Two' % Caption, Material, FacePlane(Second, Right, Out), NumeralTwo(Size), Film)


def StencilChevron(Kit, Caption, Origin, Right, Out, Size, Material=Stencil):
    """The downward chevron under the hull number — which way the plate swings."""
    T = 0.16 * Size
    Points = [(0.0, Size), (0.5 * Size, 0.0), (Size, Size), (Size - T, Size), (0.5 * Size, 2.0 * T),
              (T, Size)]
    Kit.Profile(Caption, Material, FacePlane(Origin, Right, Out), PolygonLoop(Points), 0.004)


#------------------------------------------------------------------------------------------------------------------------
#                                                         LIMB SEGMENT
#------------------------------------------------------------------------------------------------------------------------

class Segment:
    """📝 A straight limb from one joint centre to the next, in the side plane of its lane.

       `At(S, Fore, Out)` is a point `S` metres down the limb, `Fore` toward its front face and `Out`
       outboard (away from the machine's centre line). The front face of a limb is the one its joint
       folds away from, which on a digitigrade leg alternates: thigh front looks up-forward, shin front
       looks down-forward."""

    def __init__(self, Start, End, Side, Normal=Lateral):
        self.Start = Start
        self.End = End
        self.Side = Side
        self.Span = Length(Subtract(End, Start))
        self.Along = Normalize(Subtract(End, Start))
        self.Normal = Normalize(Normal)
        self.Front = Normalize(Cross(self.Along, self.Normal))
        self.Outboard = Scale(self.Normal, Side if Dot(self.Normal, Lateral) >= 0.0 else -Side)

    def At(self, S, Fore=0.0, Out=0.0):
        return Add(Add(Add(self.Start, Scale(self.Along, S)), Scale(self.Front, Fore)), Scale(self.Outboard, Out))


#------------------------------------------------------------------------------------------------------------------------
#                                                        HYDRAULIC RAM
#------------------------------------------------------------------------------------------------------------------------

class Ram:
    """📝 One linear actuator spanning a joint: a barrel link pivoting on one limb and a rod link pivoting
       on the next, each aimed at the other's eye every frame. Declared once; posed by `Aim`."""

    def __init__(self, Name, BarrelParent, RodParent, BarrelEye, RodEye, Stroke, Axis=SideView):
        self.Name = Name
        self.Stroke = Stroke                        # (shortest, longest) eye spacing the clips reach, / rest
        self.BarrelParent = BarrelParent
        self.RodParent = RodParent
        self.BarrelEye = BarrelEye
        self.RodEye = RodEye
        self.Axis = Axis
        self.Rest = Length(Subtract(RodEye, BarrelEye))

    def Declare(self, Kit, Radius=0.062, Rod_=0.034):
        Barrel_ = '%sBarrel' % self.Name
        Piston = '%sRod' % self.Name
        Kit.Joint(Barrel_, self.BarrelEye, self.Axis, self.BarrelParent, 'Revolute', (-170.0, 170.0),
                  'ram barrel, aimed at its rod eye')
        Kit.Joint(Piston, self.RodEye, self.Axis, self.RodParent, 'Revolute', (-170.0, 170.0),
                  'ram rod, aimed back at its barrel eye')
        Run = Normalize(Subtract(self.RodEye, self.BarrelEye))
        #-- Size the two halves from the stroke. Fully closed, the shank's end must stop short of the solid
        #   cap (0.125) and the gland must stop short of the rod eye; fully open, the shank must still be
        #   0.07 inside the gland. Both windows are open only if the closed length is at least the stroke
        #   plus 0.257 m, which is what `Feasible` checks.
        Closed, Open = self.Stroke[0] * self.Rest, self.Stroke[1] * self.Rest
        Feasible = Closed - (Open - Closed) - 0.257
        assert Feasible >= 0.0, '%s cannot close to %.3f m over a %.3f m stroke' % (self.Name, Closed, Open - Closed)
        RodSpan = Closed - 0.130 - 0.5 * Feasible
        BarrelSpan = 0.5 * ((Open - RodSpan + 0.070) + (Closed - 0.057))
        Eye = Normalize(self.Axis)
        with Kit.On(Barrel_):
            Drum(Kit, '%s.Eye' % Barrel_, Structure, self.BarrelEye, Eye, 0.050, 0.090, 0.020, Segments=20)
            Rod(Kit, '%s.Neck' % Barrel_, Structure, Add(self.BarrelEye, Scale(Run, 0.030)),
                Add(self.BarrelEye, Scale(Run, 0.070)), 0.032)
            Rod(Kit, '%s.Cap' % Barrel_, Structure, Add(self.BarrelEye, Scale(Run, 0.065)),
                Add(self.BarrelEye, Scale(Run, 0.125)), Radius + 0.008)
            Rod(Kit, '%s.Tube' % Barrel_, Olive, Add(self.BarrelEye, Scale(Run, 0.120)),
                Add(self.BarrelEye, Scale(Run, BarrelSpan)), Radius, Bore=Rod_ + 0.004)
            Rod(Kit, '%s.Gland' % Barrel_, Alloy, Add(self.BarrelEye, Scale(Run, BarrelSpan - 0.050)),
                Add(self.BarrelEye, Scale(Run, BarrelSpan + 0.012)), Radius + 0.010, Bore=Rod_ + 0.004)
            Rod(Kit, '%s.Band' % Barrel_, Hazard, Add(self.BarrelEye, Scale(Run, 0.18)),
                Add(self.BarrelEye, Scale(Run, 0.24)), Radius + 0.003, Bore=Radius - 0.010)
            Kit.Weld('%s.*' % Barrel_)
        with Kit.On(Piston):
            Back = Scale(Run, -1.0)
            Drum(Kit, '%s.Eye' % Piston, Structure, self.RodEye, Eye, 0.042, 0.080, 0.020, Segments=20)
            Rod(Kit, '%s.Shank' % Piston, Chrome, Add(self.RodEye, Scale(Back, 0.035)),
                Add(self.RodEye, Scale(Back, RodSpan)), Rod_, Segments=18)
            Kit.Weld('%s.*' % Piston)
        return Barrel_, Piston

    def Aim(self, World, Links):
        """Joint values (degrees) that point barrel and rod at each other in this pose."""
        Values = {}
        for Name, Parent, Own, Other, OtherParent in (
                ('%sBarrel' % self.Name, self.BarrelParent, self.BarrelEye, self.RodEye, self.RodParent),
                ('%sRod' % self.Name, self.RodParent, self.RodEye, self.BarrelEye, self.BarrelParent)):
            Carrier = World[Parent]
            Here = RigApply(Carrier, Own)
            There = RigApply(World[OtherParent], Other)
            Rows = Carrier[0]
            Run = Subtract(There, Here)
            Local = tuple(sum(Rows[Row][Column] * Run[Row] for Row in range(3)) for Column in range(3))
            Rest = Subtract(Other, Own)
            Values[Name] = SignedTurn(Rest, Local, self.Axis)
        return Values

    def Extension(self, World):
        Here = RigApply(World[self.BarrelParent], self.BarrelEye)
        There = RigApply(World[self.RodParent], self.RodEye)
        return Length(Subtract(There, Here)) / self.Rest


def SignedTurn(Start, End, Axis):
    """Degrees that turn `Start` onto `End` about `Axis` (both projected into the plane normal to it)."""
    Unit = Normalize(Axis)
    A = Subtract(Start, Scale(Unit, Dot(Start, Unit)))
    B = Subtract(End, Scale(Unit, Dot(End, Unit)))
    return math.degrees(math.atan2(Dot(Cross(A, B), Unit), Dot(A, B)))


#------------------------------------------------------------------------------------------------------------------------
#                                                       LEG GEOMETRY
#------------------------------------------------------------------------------------------------------------------------

def LegPoints(Side):
    Hip = (HipStation, Side * LegLane, HipHeight)
    Knee = Add(Hip, Scale(Along2(ThighRest), ThighLength))
    Hock = Add(Knee, Scale(Along2(ShinRest), ShinLength))
    Ankle = Add(Hock, Scale(Along2(ThighRest), CannonLength))
    return Hip, Knee, Hock, Ankle


def SolveLeg(Side, Bob, Reach, Lift, Pitch):
    """📝 Closed-form digitigrade solve. The metatarsal stays parallel to the thigh (a pantograph leg), so
       hip to ankle is two bones — thigh plus metatarsal, then shin — and the knee always folds forward.
       `Reach`/`Lift` move the ankle from its rest spot; `Pitch` tips the foot, toe up positive."""
    Hip, _Knee, _Hock, Ankle = LegPoints(Side)
    Dx = Ankle[0] + Reach - Hip[0]
    Dz = Ankle[2] + Lift - (Hip[2] + Bob)
    Long, Short = ThighLength + CannonLength, ShinLength
    Span = math.hypot(Dx, Dz)
    Span = max(abs(Long - Short) + 1.0e-6, min(Long + Short - 1.0e-6, Span))
    Heading = math.atan2(Dz, Dx)
    Open = math.acos(max(-1.0, min(1.0, (Long * Long + Span * Span - Short * Short) / (2.0 * Long * Span))))
    Thigh = Heading + Open
    Bend = math.atan2(Dz - Long * math.sin(Thigh), Dx - Long * math.cos(Thigh))
    HipTurn = math.degrees(Thigh - ThighRest)
    ShinTurn = math.degrees(Bend - ShinRest)
    return {'Hip': HipTurn, 'Knee': ShinTurn - HipTurn, 'Hock': HipTurn - ShinTurn, 'Ankle': -HipTurn + Pitch}


def BuildLeg(Kit, Side, Name):
    """One leg from the hip drum down: thigh, shin, metatarsal and tracked foot, with its three rams."""
    Hip, Knee, Hock, Ankle = LegPoints(Side)
    Out = (0.0, Side, 0.0)

    Kit.Joint('%sHip' % Name, Hip, SideView, 'Bob', 'Revolute', (-80.0, 80.0), 'hip pitch drive')
    Kit.Joint('%sKnee' % Name, Knee, SideView, '%sHip' % Name, 'Revolute', (-120.0, 120.0), 'knee')
    Kit.Joint('%sHock' % Name, Hock, SideView, '%sKnee' % Name, 'Revolute', (-120.0, 120.0),
              'hock — the reverse joint')
    Kit.Joint('%sAnkle' % Name, Ankle, SideView, '%sHock' % Name, 'Revolute', (-120.0, 120.0),
              'ankle, keeps the tracked foot flat')

    #-- THIGH -----------------------------------------------------------------------------------------------
    Thigh = Segment(Hip, Knee, Side)
    with Kit.On('%sHip' % Name):
        C = '%sThigh' % Name
        Drum(Kit, '%s.HubSleeve' % C, Structure, (Hip[0], Side * 0.800, Hip[2]), Lateral, 0.270, 0.300,
             Segments=36)
        Drum(Kit, '%s.HipShaft' % C, Alloy, (Hip[0], Side * 0.590, Hip[2]), Lateral, HipShaft, 0.180, Segments=28)
        Drum(Kit, '%s.HubCap' % C, Alloy, (Hip[0], Side * 0.965, Hip[2]), Lateral, 0.170, 0.030, Segments=32)
        Drum(Kit, '%s.HubBoss' % C, Structure, (Hip[0], Side * 0.990, Hip[2]), Lateral, 0.085, 0.024,
             Segments=24)
        BoltCircle(Kit, '%s.HubBolts' % C, (Hip[0], Side * 0.980, Hip[2]), Out, 0.130, 10)
        Drum(Kit, '%s.HubBand' % C, Hazard, (Hip[0], Side * 0.800, Hip[2]), Lateral, 0.274, 0.050,
             0.250, Segments=36)
        Casting(Kit, '%s.Casting' % C, Structure, Thigh.At(0.18), Thigh.At(Thigh.Span - 0.14),
                (0.300, 0.360), (0.260, 0.260), 0.030, Hint=Lateral)
        Drum(Kit, '%s.KneeKnuckle' % C, Structure, Knee, Lateral, 0.175, 0.400, KneePin + PinPlay, Segments=32)
        #-- layered armour: dark backing plate, two olive panels with a seam between, a hazard bar --------
        Plate(Kit, '%s.SideBacking' % C, Deep, Thigh.At(0.58, 0.040, 0.168), Thigh.Along, Out, 0.86, 0.34, 0.024,
              0.035)
        Plate(Kit, '%s.SidePanelUpper' % C, Olive, Thigh.At(0.38, 0.045, 0.186), Thigh.Along, Out, 0.42, 0.31,
              0.014, 0.025)
        Plate(Kit, '%s.SidePanelLower' % C, Olive, Thigh.At(0.82, 0.045, 0.186), Thigh.Along, Out, 0.40, 0.29,
              0.014, 0.025)
        Plate(Kit, '%s.SideHazard' % C, Hazard, Thigh.At(0.25, 0.045, 0.196), Thigh.Along, Out, 0.07, 0.31,
              0.006, 0.0)
        BoltRow(Kit, '%s.SideBoltsFore' % C, Thigh.At(0.22, 0.165, 0.193), Thigh.Along, Out, 7, 0.115)
        BoltRow(Kit, '%s.SideBoltsAft' % C, Thigh.At(0.22, -0.085, 0.193), Thigh.Along, Out, 7, 0.115)
        Plate(Kit, '%s.InnerPlate' % C, Deep, Thigh.At(0.66, 0.0, -0.160), Thigh.Along, Scale(Out, -1.0), 0.68,
              0.34, 0.020, 0.03)
        Plate(Kit, '%s.FrontArmour' % C, Olive, Thigh.At(0.55, 0.195, 0.0), Thigh.Along, Thigh.Front, 0.78,
              0.30, 0.040, 0.030)
        Plate(Kit, '%s.FrontRidge' % C, Deep, Thigh.At(0.55, 0.222, 0.0), Thigh.Along, Thigh.Front, 0.62,
              0.08, 0.016, 0.008)
        BoltRow(Kit, '%s.FrontBolts' % C, Thigh.At(0.22, 0.215, 0.115), Thigh.Along, Thigh.Front, 6, 0.13,
                Head=0.010)
        BoltRow(Kit, '%s.FrontBoltsIn' % C, Thigh.At(0.22, 0.215, -0.115), Thigh.Along, Thigh.Front, 6, 0.13,
                Head=0.010)
        #-- two hydraulic lines down the back, in the lane between the hip ram and the knee ram ------------
        Kit.Pipe('%s.HoseOuter' % C, Hose, [Thigh.At(0.22, -0.150, 0.012), Thigh.At(0.50, -0.195, 0.012),
                                           Thigh.At(0.85, -0.195, 0.012), Thigh.At(1.02, -0.150, 0.012)], 0.018)
        Kit.Pipe('%s.HoseInner' % C, Hose, [Thigh.At(0.22, -0.150, -0.024), Thigh.At(0.50, -0.190, -0.024),
                                           Thigh.At(0.85, -0.190, -0.024), Thigh.At(1.02, -0.150, -0.024)], 0.014)
        Kit.Weld('%s.*' % C)

    #-- SHIN ------------------------------------------------------------------------------------------------
    Shin = Segment(Knee, Hock, Side)
    with Kit.On('%sKnee' % Name):
        C = '%sShin' % Name
        for Lane, Tag in ((0.245, 'Outer'), (-0.245, 'Inner')):
            Drum(Kit, '%s.Cheek%s' % (C, Tag), Olive, Shin.At(0.0, 0.0, Lane), Lateral, 0.215, 0.070, Segments=36)
            Plate(Kit, '%s.Fork%s' % (C, Tag), Structure, Shin.At(0.36, 0.0, 0.81 * Lane), Shin.Along, Out,
                  0.34, 0.26, 0.090, 0.03)
        Drum(Kit, '%s.PinCap' % C, Alloy, Shin.At(0.0, 0.0, 0.290), Lateral, 0.105, 0.024, Segments=28)
        Drum(Kit, '%s.KneePin' % C, Alloy, Knee, Lateral, KneePin, 0.560, Segments=24)
        BoltCircle(Kit, '%s.PinBolts' % C, Shin.At(0.0, 0.0, 0.304), Out, 0.075, 6, Head=0.010)
        Casting(Kit, '%s.Casting' % C, Structure, Shin.At(0.22), Shin.At(Shin.Span - 0.15),
                (0.300, 0.320), (0.240, 0.250), 0.030, Hint=Lateral)
        Drum(Kit, '%s.HockKnuckle' % C, Structure, Hock, Lateral, 0.150, 0.360, HockPin + PinPlay, Segments=32)
        Plate(Kit, '%s.Guard' % C, Olive, Shin.At(0.66, 0.185, 0.0), Shin.Along, Shin.Front, 0.94, 0.34,
              0.040, 0.035)
        Plate(Kit, '%s.GuardUpper' % C, Olive, Shin.At(0.42, 0.217, 0.0), Shin.Along, Shin.Front, 0.36, 0.28,
              0.024, 0.020)
        Plate(Kit, '%s.GuardLower' % C, Olive, Shin.At(0.86, 0.217, 0.0), Shin.Along, Shin.Front, 0.40, 0.28,
              0.024, 0.020)
        Plate(Kit, '%s.GuardHazard' % C, Hazard, Shin.At(0.63, 0.212, 0.0), Shin.Along, Shin.Front, 0.035,
              0.30, 0.016, 0.0)
        Plate(Kit, '%s.SideBacking' % C, Deep, Shin.At(0.70, 0.0, 0.160), Shin.Along, Out, 0.96, 0.36, 0.022,
              0.03)
        Plate(Kit, '%s.SidePanel' % C, Olive, Shin.At(0.70, 0.0, 0.177), Shin.Along, Out, 0.88, 0.32, 0.012,
              0.022)
        for Index, Station in enumerate((0.36, 0.44)):
            Plate(Kit, '%s.SideStripe%d' % (C, Index + 1), Hazard, Shin.At(Station, 0.0, 0.185), Shin.Along, Out,
                  0.045, 0.30, 0.004, 0.0)
        BoltRow(Kit, '%s.SideBoltsFore' % C, Shin.At(0.32, 0.140, 0.183), Shin.Along, Out, 8, 0.11)
        BoltRow(Kit, '%s.SideBoltsAft' % C, Shin.At(0.32, -0.140, 0.183), Shin.Along, Out, 8, 0.11)
        #-- the hull number on the outer shin, read from the side the leg faces --------------------------
        Reader = Scale(Forward, -Side)
        Right = Reader
        Size = 0.130
        Origin = Shin.At(0.82, 0.0, 0.183)
        Origin = Add(Origin, Add(Scale(Right, -0.62 * Size), Scale(Cross(Out, Right), -0.5 * Size)))
        StencilEightyTwo(Kit, '%s.Number' % C, Origin, Right, Out, Size)
        Kit.Weld('%s.*' % C)

    #-- METATARSAL ------------------------------------------------------------------------------------------
    Cannon = Segment(Hock, Ankle, Side)
    with Kit.On('%sHock' % Name):
        C = '%sCannon' % Name
        for Lane, Tag in ((0.215, 'Outer'), (-0.215, 'Inner')):
            Drum(Kit, '%s.Cheek%s' % (C, Tag), Olive, Cannon.At(0.0, 0.0, Lane), Lateral, 0.190, 0.060, Segments=32)
            Plate(Kit, '%s.Fork%s' % (C, Tag), Structure, Cannon.At(0.245, 0.0, 0.79 * Lane), Cannon.Along, Out,
                  0.17, 0.22, 0.090, 0.025)
        Drum(Kit, '%s.PinCap' % C, Alloy, Cannon.At(0.0, 0.0, 0.255), Lateral, 0.090, 0.022, Segments=24)
        Drum(Kit, '%s.HockPin' % C, Alloy, Hock, Lateral, HockPin, 0.480, Segments=24)
        Casting(Kit, '%s.Casting' % C, Structure, Cannon.At(0.17), Cannon.At(Cannon.Span - 0.10),
                (0.260, 0.260), (0.220, 0.220), 0.025, Hint=Lateral)
        Drum(Kit, '%s.AnkleKnuckle' % C, Structure, Ankle, Lateral, 0.110, 0.300, AnklePin + PinPlay, Segments=28)
        Plate(Kit, '%s.Guard' % C, Olive, Cannon.At(0.25, 0.150, 0.0), Cannon.Along, Cannon.Front, 0.30, 0.27,
              0.036, 0.030)
        Plate(Kit, '%s.GuardHazard' % C, Hazard, Cannon.At(0.14, 0.170, 0.0), Cannon.Along, Cannon.Front,
              0.050, 0.25, 0.008, 0.0)
        Plate(Kit, '%s.SidePanel' % C, Olive, Cannon.At(0.29, 0.0, 0.140), Cannon.Along, Out, 0.24, 0.24,
              0.020, 0.02)
        BoltRow(Kit, '%s.SideBolts' % C, Cannon.At(0.20, 0.090, 0.152), Cannon.Along, Out, 3, 0.08, Head=0.010)
        Kit.Weld('%s.*' % C)

    #-- TRACKED FOOT ----------------------------------------------------------------------------------------
    with Kit.On('%sAnkle' % Name):
        BuildFoot(Kit, '%sFoot' % Name, Side, Ankle)

    #-- RAMS: hip extensor (pelvis to thigh back), knee (thigh back to shin back), hock (shin to cannon) --
    Rams = [
        Ram('%sHipRam' % Name, 'Bob', '%sHip' % Name,
            (-0.500, Side * (LegLane - 0.110), 2.620), Thigh.At(0.69, -0.225, -0.110), (0.87, 1.18)),
        Ram('%sKneeRam' % Name, '%sHip' % Name, '%sKnee' % Name,
            Thigh.At(0.34, -0.265, 0.112), Shin.At(0.47, -0.235, 0.112), (0.78, 1.04)),
        Ram('%sHockRam' % Name, '%sKnee' % Name, '%sHock' % Name,
            Shin.At(HockRamHead, 0.300, -0.020), Cannon.At(0.36, 0.250, -0.020), (0.745, 1.045)),
    ]
    for Entry in Rams:
        Entry.Declare(Kit, Radius=0.056 if 'Hock' in Entry.Name else 0.064)
    #-- the lugs each ram's eyes sit in, on the limb that carries them -----------------------------------
    with Kit.On('Bob'):
        Lug = Rams[0].BarrelEye
        Plate(Kit, 'Pelvis.%sHipLug.Web' % Name, Structure, (Lug[0] + 0.02, Side * 0.553, Lug[2] + 0.030), Forward,
              Lateral, 0.200, 0.190, 0.114, 0.02)
        Drum(Kit, 'Pelvis.%sHipLug.Pin' % Name, Alloy, (Lug[0], Lug[1] - Side * 0.035, Lug[2]), Lateral, 0.019, 0.110,
             Segments=14)
    #-- clevis lugs carrying every eye that sits on a limb: two cheeks straddling the eye, from the casting
    #   surface out to the pin ------------------------------------------------------------------------------
    Eyes = [('%sHip' % Name, Thigh, 0.69, -0.225, -0.110, 'HipRamFoot', 'Thigh'),
            ('%sHip' % Name, Thigh, 0.34, -0.265, 0.112, 'KneeRamHead', 'Thigh'),
            ('%sKnee' % Name, Shin, 0.47, -0.235, 0.112, 'KneeRamFoot', 'Shin'),
            ('%sKnee' % Name, Shin, HockRamHead, 0.300, -0.020, 'HockRamHead', 'Shin'),
            ('%sHock' % Name, Cannon, 0.36, 0.250, -0.020, 'HockRamFoot', 'Cannon')]
    for Link_, Limb, S, Fore, Lane, Tag, Cast in Eyes:
        with Kit.On(Link_):
            Eye = Limb.At(S, Fore, Lane)
            Root = Limb.At(S, 0.55 * Fore, Lane)
            Reach = Length(Subtract(Eye, Root))
            for Cheek, Offset in (('A', 0.058), ('B', -0.058)):
                Plate(Kit, '%s%s.%sLug.Cheek%s' % (Name, Cast, Tag, Cheek), Structure,
                      Add(Mix(Root, Eye, 0.5), Scale(Limb.Outboard, Offset)), Normalize(Subtract(Eye, Root)),
                      Limb.Outboard, Reach + 0.080, 0.090, 0.022, 0.020)
            Drum(Kit, '%s%s.%sLug.Pin' % (Name, Cast, Tag), Alloy, Eye, Lateral, 0.019, 0.150, Segments=14)
    return Rams


def BuildFoot(Kit, Caption, Side, Ankle):
    """📝 The tracked foot: a short running gear under a split deck, the ankle knuckle seated in the slot
       between the two halves so it can roll without ever touching the belt beneath it."""
    Lane = Side * LegLane
    Centre = Ankle[0] + 0.040
    Fore, Aft = Centre + 0.360, Centre - 0.360
    Belt = TrackBelt(Kit, '%s.Belt' % Caption, Lane, Aft, Fore, TrackHub, TrackRadius, TrackWidth, TrackThick,
                     Pitch=0.065)
    Out = (0.0, Side, 0.0)
    #-- end wheels split round the guide horns, a pair of small road wheels between them ---------------------
    Inner = TrackHub - TrackRadius
    for Station, Tag in ((Fore, 'Fore'), (Aft, 'Aft')):
        for Offset, Half in ((0.109, 'Out'), (-0.109, 'In')):
            Drum(Kit, '%s.Wheel%s%s' % (Caption, Tag, Half), Structure, (Station, Lane + Offset, TrackHub),
                 Lateral, TrackRadius - 0.004, 0.118, Segments=24)
        Drum(Kit, '%s.Axle%s' % (Caption, Tag), Alloy, (Station, Lane, TrackHub), Lateral, 0.036, 0.460,
             Segments=16)
    for Station, Tag in ((Centre - 0.120, 'Aft'), (Centre + 0.120, 'Fore')):
        Height = Inner + 0.058 + 0.004
        for Offset, Half in ((0.109, 'Out'), (-0.109, 'In')):
            Drum(Kit, '%s.Roller%s%s' % (Caption, Tag, Half), Rubber, (Station, Lane + Offset, Height), Lateral,
                 0.058, 0.110, Segments=20)
        for Offset, Half in ((0.140, 'Out'), (-0.140, 'In')):
            Drum(Kit, '%s.RollerStub%s%s' % (Caption, Tag, Half), Alloy, (Station, Lane + Offset, Height), Lateral,
                 0.022, 0.180, Segments=14)
    #-- side frames: yellow, as every foot on a walking machine should be ---------------------------------
    for Offset, Tag in ((0.215, 'Outer'), (-0.215, 'Inner')):
        Plate(Kit, '%s.SidePlate%s' % (Caption, Tag), Hazard, (Centre, Lane + Offset, 0.170), Forward, Lateral, 0.800,
              0.250, 0.026, 0.030)
        Plate(Kit, '%s.SideRib%s' % (Caption, Tag), Deep, (Centre, Lane + Offset + math.copysign(0.0185, Offset), 0.150), Forward,
              Lateral, 0.540, 0.050, 0.014, 0.010)
        for Station, Hub in ((Fore, 'Fore'), (Aft, 'Aft')):
            Drum(Kit, '%s.HubCap%s%s' % (Caption, Tag, Hub), Alloy, (Station, Lane + 1.08 * Offset, TrackHub),
                 Lateral, 0.050, 0.022, Segments=20)
    #-- split deck: the ankle knuckle sits in the slot --------------------------------------------------------
    Slot = 0.155
    Fore_Length = Fore + 0.090 - (Ankle[0] + Slot)
    Aft_Length = (Ankle[0] - Slot) - (Aft - 0.090)
    Plate(Kit, '%s.DeckFore' % Caption, Olive, (Ankle[0] + Slot + 0.5 * Fore_Length, Lane, 0.310), Forward,
          Upward, Fore_Length, 0.470, 0.040, 0.020)
    Plate(Kit, '%s.DeckAft' % Caption, Olive, (Ankle[0] - Slot - 0.5 * Aft_Length, Lane, 0.310), Forward, Upward,
          Aft_Length, 0.470, 0.040, 0.020)
    Plate(Kit, '%s.DeckForeTread' % Caption, Deep, (Ankle[0] + Slot + 0.5 * Fore_Length, Lane, 0.334), Forward,
          Upward, Fore_Length - 0.060, 0.400, 0.008, 0.010)
    for Offset, Tag in ((0.185, 'Outer'), (-0.185, 'Inner')):
        Drum(Kit, '%s.Cheek%s' % (Caption, Tag), Olive, (Ankle[0], Lane + Offset, Ankle[2]), Lateral, 0.150,
             0.050, Segments=28)
        Plate(Kit, '%s.CheekWeb%s' % (Caption, Tag), Olive, (Ankle[0], Lane + Offset, 0.5 * (0.330 + Ankle[2])),
              Forward, Lateral, 0.340, Ankle[2] - 0.330 + 0.020, 0.050, 0.0)
    Drum(Kit, '%s.PinCap' % Caption, Alloy, (Ankle[0], Lane + Side * 0.218, Ankle[2]), Lateral, 0.075, 0.018,
         Segments=24)
    Drum(Kit, '%s.AnklePin' % Caption, Alloy, (Ankle[0], Lane, Ankle[2]), Lateral, AnklePin, 0.400, Segments=20)
    #-- toe bumper with marker lamps, heel spur ----------------------------------------------------------------
    #-- bumpers stand clear of the belt round each end wheel, hung off the deck by a strap --------------------
    Clear = TrackHub + 0.020
    for Station, Sign, Tag in ((Fore, 1.0, 'Toe'), (Aft, -1.0, 'Heel')):
        Plate(Kit, '%s.%s' % (Caption, Tag), Deep, (Station + Sign * (Clear + 0.025), Lane, 0.250), Upward, Forward,
              0.180, 0.470, 0.050, 0.018)
        Plate(Kit, '%s.%sStrap' % (Caption, Tag), Deep, (Station + Sign * 0.5 * (0.060 + Clear + 0.030), Lane, 0.310),
              Forward, Upward, Clear + 0.030 - 0.060, 0.400, 0.040, 0.010)
    Toe = Fore + Clear + 0.050
    Plate(Kit, '%s.ToeHazard' % Caption, Hazard, (Toe + 0.002, Lane, 0.315), Upward, Forward, 0.040, 0.430,
          0.006, 0.0)
    for Offset in (0.160, -0.160):
        Lamp(Kit, '%s.ToeLamp%s' % (Caption, 'A' if Offset > 0 else 'B'), (Toe, Lane + Offset, 0.235),
             Forward, Radius=0.018, Glass=Amber, Depth=0.020)
    BoltRow(Kit, '%s.SideBolts' % Caption, (Aft + 0.090, Lane + Side * 0.229, 0.215), Forward, Out, 5, 0.135,
            Head=0.010)
    Kit.Weld('%s.*' % Caption)
    return Belt


#------------------------------------------------------------------------------------------------------------------------
#                                                          ARMS
#------------------------------------------------------------------------------------------------------------------------

def SphereCup(Kit, Caption, Material, Centre, Axis, Inner, Outer, Spread, Steps=10):
    """A spherical cup round a ball: the shell between `Inner` and `Outer` radius, `Spread` degrees either
       side of `Axis`. Concentric with the ball, it can turn about any axis through the centre and stay at
       the same clearance — which is what a ball joint is."""
    Points = [(Inner * math.sin(math.radians(Spread * S / Steps)), Inner * math.cos(math.radians(Spread * S / Steps)))
              for S in range(Steps + 1)]
    Points += [(Outer * math.sin(math.radians(Spread * S / Steps)), Outer * math.cos(math.radians(Spread * S / Steps)))
               for S in range(Steps, -1, -1)]
    return Kit.Revolve(Caption, Material, FrameAt(Centre, Axis), PolygonLoop(Points), Segments=32)


def ArmRest(Side):
    """📝 Rest elbow and arm-plane normal for one arm, from shoulder, grip and a pole. The right arm hangs
       with its elbow down and out, wide of the hip hub through the waist slew; the left one reaches across with its elbow raised, as the reference
       carries it — which is also what puts its shield up beside the head."""
    Shoulder = (ShoulderPoint[0], Side * ShoulderPoint[1], ShoulderPoint[2])
    Grip = GripLeft if Side > 0 else GripRight
    Pole = (-0.55, 0.30, 1.0) if Side > 0 else (-0.20, -1.00, -0.60)
    Run = Subtract(Grip, Shoulder)
    Span = Length(Run)
    Unit = Normalize(Run)
    Reach = (UpperArmLength ** 2 - ForearmLength ** 2 + Span ** 2) / (2.0 * Span)
    Rise = math.sqrt(max(0.0, UpperArmLength ** 2 - Reach ** 2))
    Bend = Normalize(Subtract(Pole, Scale(Unit, Dot(Pole, Unit))))
    Elbow = Add(Add(Shoulder, Scale(Unit, Reach)), Scale(Bend, Rise))
    Normal = Normalize(Cross(Subtract(Elbow, Shoulder), Subtract(Grip, Elbow)))
    if Dot(Normal, Lateral) * Side < 0.0:
        Normal = Scale(Normal, -1.0)
    return Shoulder, Elbow, Grip, Normal


def BuildFist(Kit, Caption, Grip, Forearm, Normal, Bar=0.045):
    """📝 A closed fist round a cylindrical handle. Four fingers of three overlapping phalanges each bear on
       the bar along their whole width — the inner arc a millimetre and a half off the bar, coaxial with it — so
       the gun is carried by the hand rather than hovering in it, and as the gun elevates and the fist turns
       about the bar nothing ever bites. The thumb closes round the far side of the bar, clear of it."""
    Wrist = Scale(Normalize(Forearm), -1.0)
    Across = Normalize(Normal)
    Plane_X = Normalize(Subtract(Scale(Wrist, -1.0), Scale(Across, Dot(Scale(Wrist, -1.0), Across))))
    Plane_Y = Cross(Across, Plane_X)
    Inner, Outer = Bar + 0.0015, 0.090
    Bands = [(154.0, 64.0), (70.0, -28.0), (-22.0, -154.0)]
    Width, Gap = 0.034, 0.007
    Stack = 4 * Width + 3 * Gap

    def Toward(Angle, Radius):
        return Add(Scale(Plane_X, Radius * math.cos(math.radians(Angle))),
                   Scale(Plane_Y, Radius * math.sin(math.radians(Angle))))

    for Finger in range(4):
        Offset = (Finger - 1.5) * (Width + Gap)
        Origin = Add(Grip, Scale(Across, Offset - 0.5 * Width))
        for Index, (From, To) in enumerate(Bands):
            Steps = 9
            OuterArc = [(Outer * math.cos(math.radians(From + (To - From) * S / Steps)),
                         Outer * math.sin(math.radians(From + (To - From) * S / Steps))) for S in range(Steps + 1)]
            InnerArc = [(Inner * math.cos(math.radians(To + (From - To) * S / Steps)),
                         Inner * math.sin(math.radians(To + (From - To) * S / Steps))) for S in range(Steps + 1)]
            Kit.Profile('%s.Finger%d%d' % (Caption, Finger + 1, Index + 1), Structure if Index else Olive,
                        FrameAt(Origin, Across, Plane_X), PolygonLoop(OuterArc + InnerArc), Width)
    #-- the palm closes the back of the grip; the knuckle guard ties the four fingers across their backs -------
    Palm = Add(Grip, Scale(Wrist, 0.118))
    Plate(Kit, '%s.Palm' % Caption, Structure, Palm, Wrist, Across, 0.120, 0.180, Stack + 0.020, 0.025)
    Guard = Add(Grip, Toward(110.0, Outer + 0.004))
    Plate(Kit, '%s.Knuckles' % Caption, Olive, Guard, Across, Toward(110.0, 1.0), Stack + 0.012, 0.070, 0.016, 0.006)
    Root = Add(Palm, Scale(Across, -0.5 * Stack - 0.010))
    Tip = Add(Add(Grip, Scale(Across, -0.5 * Stack - 0.032)), Toward(-115.0, Bar + 0.040))
    Rod(Kit, '%s.Thumb' % Caption, Structure, Root, Tip, 0.028, Segments=14)
    #-- the wrist ball the whole fist turns on, seated in the forearm's cup (see `BuildArm`) --------------------
    Kit.Revolve('%s.WristBall' % Caption, Alloy, FrameAt(Add(Grip, Scale(Wrist, WristReach)), Wrist),
                DomeProfile(WristBall), Segments=28)


def BuildArm(Kit, Side, Name):
    Shoulder, Elbow, Grip, Normal = ArmRest(Side)
    Out = (0.0, Side, 0.0)
    Kit.Joint('%sRoll' % Name, Shoulder, Forward, 'Lean', 'Revolute', (-90.0, 90.0), 'shoulder roll')
    Kit.Joint('%sShoulder' % Name, Shoulder, Normal, '%sRoll' % Name, 'Revolute', (-160.0, 160.0),
              'shoulder swing, in the arm plane')
    Kit.Joint('%sElbow' % Name, Elbow, Normal, '%sShoulder' % Name, 'Revolute', (-160.0, 160.0), 'elbow')
    #-- the wrist: twist about the forearm, then bend across it. Both axes are square to the handle, so between
    #   them they can lay the fist's bar back along the gun's whatever the shoulder roll has done to it ---------
    Along = Normalize(Subtract(Grip, Elbow))
    Wrist = Subtract(Grip, Scale(Along, WristReach))
    Kit.Joint('%sWristTwist' % Name, Wrist, Along, '%sElbow' % Name, 'Revolute', (-30.0, 30.0), 'wrist twist')
    Kit.Joint('%sWristBend' % Name, Wrist, Normalize(Cross(Along, Normal)), '%sWristTwist' % Name, 'Revolute',
              (-30.0, 30.0), 'wrist bend')

    #-- the ball housing and the pauldron ride the roll link ----------------------------------------------
    with Kit.On('%sRoll' % Name):
        C = '%sPauldron' % Name
        Kit.Revolve('%s.Ball' % C, Structure, FrameAt(Shoulder, Lateral), DomeProfile(0.200), Segments=32)
        #-- the cap stands on a stem off the top of the ball, high enough to clear the raised upper arm ----
        Drum(Kit, '%s.Stem' % C, Structure, Add(Shoulder, (-0.080, Side * 0.050, 0.240)), Upward, 0.075, 0.120,
             Segments=24)
        Plate(Kit, '%s.Cap' % C, Olive, Add(Shoulder, (-0.080, Side * 0.050, 0.300)), Forward, Upward, 0.520,
              0.360, 0.060, 0.050)
        Plate(Kit, '%s.CapUpper' % C, Olive, Add(Shoulder, (-0.100, Side * 0.050, 0.347)), Forward, Upward,
              0.400, 0.280, 0.034, 0.040)
        Plate(Kit, '%s.CapHazard' % C, Hazard, Add(Shoulder, (0.192, Side * 0.050, 0.300)), Upward, Forward,
              0.050, 0.340, 0.024, 0.0)
        Plate(Kit, '%s.Skirt' % C, Deep, Add(Shoulder, (-0.080, Side * 0.215, 0.150)), Forward, Out, 0.500,
              0.300, 0.030, 0.035)
        BoltRow(Kit, '%s.CapBolts' % C, Add(Shoulder, (-0.300, Side * 0.200, 0.330)), Forward, Upward, 5, 0.09,
                Head=0.010)
        Kit.Weld('%s.*' % C)

    #-- UPPER ARM -----------------------------------------------------------------------------------------
    Upper = Segment(Shoulder, Elbow, Side, Normal)
    with Kit.On('%sShoulder' % Name):
        C = '%sUpperArm' % Name
        SphereCup(Kit, '%s.Cup' % C, Structure, Shoulder, Upper.Along, Socket, 0.245, 30.0)
        Drum(Kit, '%s.Collar' % C, Alloy, Upper.At(0.350), Upper.Along, 0.150, 0.050, Segments=28)
        Casting(Kit, '%s.Casting' % C, Structure, Upper.At(0.230), Upper.At(Upper.Span - 0.140),
                (0.230, 0.250), (0.200, 0.210), 0.030, Hint=Upper.Normal)
        Drum(Kit, '%s.ElbowKnuckle' % C, Structure, Elbow, Upper.Normal, 0.140, 0.300, ElbowPin + PinPlay, Segments=28)
        Plate(Kit, '%s.ShellOuter' % C, Olive, Upper.At(0.56, 0.0, 0.140), Upper.Along, Upper.Outboard, 0.56,
              0.30, 0.030, 0.035)
        Plate(Kit, '%s.ShellFront' % C, Olive, Upper.At(0.56, 0.135, 0.0), Upper.Along, Upper.Front, 0.52,
              0.22, 0.030, 0.030)
        Plate(Kit, '%s.ShellHazard' % C, Hazard, Upper.At(0.33, 0.0, 0.158), Upper.Along, Upper.Outboard, 0.045,
              0.28, 0.006, 0.0)
        BoltRow(Kit, '%s.ShellBolts' % C, Upper.At(0.36, 0.110, 0.157), Upper.Along, Upper.Outboard, 4, 0.13,
                Head=0.010)
        Kit.Pipe('%s.Conduit' % C, Hose, [Upper.At(0.24, -0.120, 0.060), Upper.At(0.50, -0.165, 0.060),
                                         Upper.At(0.80, -0.150, 0.060), Upper.At(0.92, -0.110, 0.060)], 0.018)
        Kit.Weld('%s.*' % C)

    #-- FOREARM --------------------------------------------------------------------------------------------
    Fore = Segment(Elbow, Grip, Side, Normal)
    with Kit.On('%sElbow' % Name):
        C = '%sForearm' % Name
        for Lane, Tag in ((0.185, 'Outer'), (-0.185, 'Inner')):
            Drum(Kit, '%s.Cheek%s' % (C, Tag), Olive, Fore.At(0.0, 0.0, Lane), Fore.Normal, 0.180, 0.060, Segments=28)
            #-- forks carry the cheeks out to where the casting can start clear of the folded upper arm ---
            Plate(Kit, '%s.Fork%s' % (C, Tag), Structure, Fore.At(0.200, 0.0, 1.03 * Lane), Fore.Along, Fore.Normal,
                  0.300, 0.220, 0.050, 0.025)
        Drum(Kit, '%s.PinCap' % C, Alloy, Fore.At(0.0, 0.0, 0.223), Fore.Normal, 0.080, 0.020, Segments=24)
        Drum(Kit, '%s.ElbowPin' % C, Alloy, Elbow, Fore.Normal, ElbowPin, 0.440, Segments=20)
        Casting(Kit, '%s.Casting' % C, Structure, Fore.At(0.300), Fore.At(Fore.Span - WristReach - 0.085),
                (0.330, 0.300), (0.240, 0.220), 0.040, Hint=Fore.Normal)
        Plate(Kit, '%s.Armour' % C, Olive, Fore.At(0.53, 0.060, 0.0), Fore.Along, Fore.Front, 0.44, 0.36,
              0.250, 0.050)
        Plate(Kit, '%s.ArmourTop' % C, Olive, Fore.At(0.53, 0.195, 0.0), Fore.Along, Fore.Front, 0.40, 0.30,
              0.020, 0.030)
        Plate(Kit, '%s.ArmourHazard' % C, Hazard, Fore.At(0.66, 0.207, 0.0), Fore.Along, Fore.Front, 0.040,
              0.30, 0.006, 0.0)
        Plate(Kit, '%s.ArmourSide' % C, Deep, Fore.At(0.53, 0.060, 0.184), Fore.Along, Fore.Outboard, 0.40,
              0.20, 0.012, 0.020)
        BoltRow(Kit, '%s.ArmourBolts' % C, Fore.At(0.36, 0.060, 0.190), Fore.Along, Fore.Outboard, 4, 0.11,
                Head=0.010)
        Lamp(Kit, '%s.StatusLamp' % C, Fore.At(0.38, 0.205, 0.090), Fore.Front, Radius=0.016, Depth=0.012)
        SphereCup(Kit, '%s.WristCup' % C, Alloy, Wrist, Scale(Fore.Along, -1.0), WristBall + PinPlay, 0.100, 50.0)
        Kit.Weld('%s.*' % C)
    with Kit.On('%sWristBend' % Name):
        BuildFist(Kit, '%sFist' % Name, Grip, Fore.Along, Normal)
        Kit.Weld('%sFist.*' % Name)
    return Shoulder, Elbow, Grip, Normal


#------------------------------------------------------------------------------------------------------------------------
#                                                          SHIELDS
#------------------------------------------------------------------------------------------------------------------------

def BuildShield(Kit, Caption, Hinge, Right, Up, Out, Width, Height, Below, Lead=1.0):
    """One armour shield on a trunnion. `Right`/`Up`/`Out` are the reader's axes on the face (right-handed,
       Out toward the reader). The trunnion runs along Out into a hub on the back of the leaf's inner edge, so
       the leaf turns in its own plane: it lifts and lowers clear of the arm it hangs from, whatever the arm
       is doing. The plate runs `Width` along `Right` (or against it, `Lead`), `Below` of its height under
       the trunnion."""
    Thick = 0.060
    Centre = Add(Add(Hinge, Scale(Right, Lead * (0.5 * Width + 0.080))), Scale(Up, 0.5 * Height - Below))
    Centre = Add(Centre, Scale(Out, 0.020))
    Face = Add(Centre, Scale(Out, 0.5 * Thick))
    Plate(Kit, '%s.Core' % Caption, Deep, Centre, Right, Out, Width, Height, Thick, 0.030)
    #-- three raised panels; the 14 mm gaps between them are the panel lines --------------------------------
    Panels = [('Upper', 0.36, 0.82), ('Middle', 0.40, 0.43), ('Lower', 0.20, 0.12)]
    for Tag, Share, Station in Panels:
        PanelCentre = Add(Face, Scale(Up, (Station - 0.5) * Height))
        Plate(Kit, '%s.Panel%s' % (Caption, Tag), Olive, Add(PanelCentre, Scale(Out, 0.009)), Right, Out,
              Width - 0.080, Share * Height - 0.014, 0.018, 0.012)
    #-- hazard yellow along the top edge and down the free edge ----------------------------------------------
    Plate(Kit, '%s.TopHazard' % Caption, Hazard, Add(Add(Face, Scale(Up, 0.5 * Height - 0.030)), Scale(Out, 0.010)),
          Right, Out, Width - 0.010, 0.060, 0.020, 0.008)
    Plate(Kit, '%s.EdgeHazard' % Caption, Hazard,
          Add(Add(Add(Face, Scale(Right, 0.5 * Width - 0.022)), Scale(Up, 0.18 * Height)), Scale(Out, 0.010)),
          Up, Out, 0.42 * Height, 0.044, 0.020, 0.008)
    for Index in range(3):
        Plate(Kit, '%s.Tick%d' % (Caption, Index + 1), Hazard,
              Add(Add(Add(Face, Scale(Right, -0.5 * Width + 0.120 + 0.050 * Index)), Scale(Up, 0.40 * Height)),
                  Scale(Out, 0.021)), Up, Out, 0.090, 0.022, 0.004, 0.0)
    #-- hull number and chevron -----------------------------------------------------------------------------
    Size = min(0.30 * Width, 0.22 * Height)
    NumberOrigin = Add(Add(Add(Face, Scale(Right, -0.66 * Size)), Scale(Up, (0.43 - 0.5) * Height - 0.5 * Size)),
                       Scale(Out, 0.018))
    StencilEightyTwo(Kit, '%s.Number' % Caption, NumberOrigin, Right, Out, Size)
    ChevronSize = 0.40 * Size
    StencilChevron(Kit, '%s.Chevron' % Caption,
                   Add(Add(Add(Face, Scale(Right, -0.5 * ChevronSize)), Scale(Up, (0.12 - 0.5) * Height - 0.5 * ChevronSize)),
                       Scale(Out, 0.018)), Right, Out, ChevronSize)
    #-- rim bolts and lifting eyes --------------------------------------------------------------------------
    for Tag, Station in (('Top', 0.5 * Height - 0.080), ('Bottom', -0.5 * Height + 0.040)):
        Start = Add(Add(Add(Face, Scale(Right, -0.5 * Width + 0.070)), Scale(Up, Station)), Scale(Out, 0.018))
        BoltRow(Kit, '%s.Bolts%s' % (Caption, Tag), Start, Right, Out, max(2, int((Width - 0.14) / 0.10) + 1),
                (Width - 0.14) / max(1, int((Width - 0.14) / 0.10)), Head=0.011)
    for Index, Station in enumerate((-0.30, 0.30)):
        Plate(Kit, '%s.LiftEye%d' % (Caption, Index + 1), Structure,
              Add(Add(Centre, Scale(Right, Station * Width)), Scale(Up, 0.5 * Height + 0.025)), Right, Out, 0.080,
              0.050, 0.030, 0.012)
    Lamp(Kit, '%s.Marker' % Caption, Add(Add(Add(Face, Scale(Right, 0.5 * Width - 0.070)),
                                             Scale(Up, 0.5 * Height - 0.110)), Scale(Out, 0.018)), Out,
         Radius=0.016, Glass=Amber, Depth=0.016)
    #-- back: two stiffeners and the hinge knuckles ----------------------------------------------------------
    Back = Add(Centre, Scale(Out, -0.5 * Thick))
    for Index, Station in enumerate((-0.22, 0.22)):
        Plate(Kit, '%s.Stiffener%d' % (Caption, Index + 1), Structure,
              Add(Add(Back, Scale(Right, Station * Width)), Scale(Out, -0.030)), Up, Out, Height - 0.12, 0.070,
              0.060, 0.010)
    #-- the hub the trunnion turns in, on the back of the leaf at its inner edge -----------------------------
    Drum(Kit, '%s.Hub' % Caption, Structure, Add(Hinge, Scale(Out, -0.035)), Out, 0.115, 0.060,
         ShieldTrunnion + PinPlay, Segments=32)
    Drum(Kit, '%s.HubRing' % Caption, Alloy, Add(Hinge, Scale(Out, -0.070)), Out, 0.100, 0.012,
         ShieldTrunnion + 0.012, Segments=32)
    Kit.Weld('%s.*' % Caption)


def ShieldAxes(Side, Tilt):
    """Reader axes for a shield that faces outboard, `Tilt` of the way forward. At rest the leaf stands
       plumb — its height runs straight up, whatever angle the upper arm it hangs from takes — so the hull
       number reads level from the side, the way a crew stencils it."""
    Out = Normalize((Tilt, Side * math.sqrt(1.0 - Tilt * Tilt), 0.0))
    Up = Upward
    Right = Normalize(Cross(Up, Out))
    return Right, Up, Out


#------------------------------------------------------------------------------------------------------------------------
#                                                          CANNON
#------------------------------------------------------------------------------------------------------------------------

def BuildCannon(Kit, NormalLeft, NormalRight):
    """📝 The MK 107 150 mm cannon: receiver, cradle and recoil buffers on the aim link; the barrel on its
       own prismatic recoil link that slides back through the cradle; a belt of rounds looping from the
       ammunition box below the receiver up into the feed tray."""
    Axis = (BoreLane, BoreHeight)
    Kit.Joint('Aim', AimPivot, SideView, 'Lean', 'Revolute', (-20.0, 25.0), 'cannon elevation')
    Kit.Joint('Recoil', (2.400, BoreLane, BoreHeight), Forward, 'Aim', 'Prismatic', (-0.600, 0.020),
              'barrel recoil through the cradle')

    with Kit.On('Aim'):
        C = 'Receiver'
        #-- the body is a box round a square channel the barrel slides back through ---------------------
        Channel = 0.123
        for Tag, Rise in (('Upper', 1.0), ('Lower', -1.0)):
            Plate(Kit, '%s.Body%s' % (C, Tag), Deep, (1.460, BoreLane, BoreHeight + Rise * 0.5 * (0.230 + Channel)),
                  Forward, Upward, 1.580, 0.400, 0.230 - Channel, 0.020)
        for Tag, Face in (('Right', -1.0), ('Left', 1.0)):
            Plate(Kit, '%s.Wall%s' % (C, Tag), Deep, (1.460, BoreLane + Face * 0.5 * (0.200 + Channel), BoreHeight),
                  Forward, (0.0, Face, 0.0), 1.580, 2.0 * Channel + 0.010, 0.200 - Channel, 0.0)
        Plate(Kit, '%s.TopCover' % C, Olive, (1.110, BoreLane, BoreHeight + 0.245), Forward, Upward, 0.760, 0.360,
              0.030, 0.030)
        Plate(Kit, '%s.TopCoverFore' % C, Olive, (1.830, BoreLane, BoreHeight + 0.245), Forward, Upward, 0.640,
              0.360, 0.030, 0.030)
        Plate(Kit, '%s.TopHazard' % C, Hazard, (1.515, BoreLane, BoreHeight + 0.262), Forward, Upward, 0.060, 0.340,
              0.006, 0.0)
        for Tag, Lane, Face in (('Right', BoreLane - 0.205, -1.0), ('Left', BoreLane + 0.205, 1.0)):
            Plate(Kit, '%s.Side%s' % (C, Tag), Olive, (1.250, Lane, BoreHeight + 0.040), Forward, (0.0, Face, 0.0),
                  1.200, 0.300, 0.020, 0.030)
            BoltRow(Kit, '%s.Bolts%s' % (C, Tag), (0.720, Lane + Face * 0.011, BoreHeight + 0.165), Forward,
                    (0.0, Face, 0.0), 10, 0.118, Head=0.010)
            BoltRow(Kit, '%s.BoltsLow%s' % (C, Tag), (0.720, Lane + Face * 0.011, BoreHeight - 0.085), Forward,
                    (0.0, Face, 0.0), 10, 0.118, Head=0.010)
        #-- ejection port on the right, dark recess and its sliding cover -----------------------------------
        Plate(Kit, '%s.EjectPort' % C, Structure, (1.620, BoreLane - 0.212, BoreHeight + 0.050), Forward, Lateral,
              0.380, 0.150, 0.012, 0.010)
        Plate(Kit, '%s.EjectRail' % C, Alloy, (1.620, BoreLane - 0.218, BoreHeight + 0.140), Forward, Lateral,
              0.440, 0.022, 0.012, 0.0)
        #-- breech end and buttplate, far enough forward that the tail clears the pelvis at full slew ------
        Plate(Kit, '%s.Breech' % C, Structure, (0.640, BoreLane, BoreHeight), Upward, Forward, 0.420, 0.360, 0.080,
              0.040)
        Drum(Kit, '%s.BreechRing' % C, Alloy, (0.595, BoreLane, BoreHeight), Forward, 0.120, 0.020, Segments=28)
        BoltCircle(Kit, '%s.BreechBolts' % C, (0.600, BoreLane, BoreHeight), (-1.0, 0.0, 0.0), 0.150, 8,
                   Head=0.011)
        #-- optic on the top cover: armoured box, green glass ------------------------------------------------
        Plate(Kit, '%s.SightBase' % C, Structure, (1.180, BoreLane - 0.050, BoreHeight + 0.285), Forward, Upward,
              0.300, 0.140, 0.050, 0.010)
        Plate(Kit, '%s.Sight' % C, Olive, (1.200, BoreLane - 0.050, BoreHeight + 0.370), Forward, Upward, 0.360,
              0.150, 0.130, 0.030)
        Lamp(Kit, '%s.SightGlass' % C, (1.382, BoreLane - 0.050, BoreHeight + 0.375), Forward, Radius=0.040,
             Depth=0.030)
        Lamp(Kit, '%s.RoundCounter' % C, (0.760, BoreLane + 0.215, BoreHeight + 0.100), Lateral, Radius=0.022,
             Depth=0.016)
        #-- cradle and recoil buffers ----------------------------------------------------------------------
        Rod(Kit, '%s.Cradle' % C, Olive, (2.240, BoreLane, BoreHeight), (3.100, BoreLane, BoreHeight), 0.175,
            Bore=0.129, Segments=36)
        Rod(Kit, '%s.CradleCollar' % C, Structure, (3.060, BoreLane, BoreHeight), (3.120, BoreLane, BoreHeight),
            0.190, Bore=0.129, Segments=36)
        Rod(Kit, '%s.CradleHazard' % C, Hazard, (2.700, BoreLane, BoreHeight), (2.760, BoreLane, BoreHeight),
            0.178, Bore=0.150, Segments=36)
        for Tag, Rise in (('Upper', 0.230), ('Lower', -0.230)):
            Rod(Kit, '%s.Buffer%s' % (C, Tag), GunSteel, (2.000, BoreLane, BoreHeight + Rise),
                (3.000, BoreLane, BoreHeight + Rise), 0.050, Bore=0.032, Segments=20)
            Plate(Kit, '%s.BufferWeb%s' % (C, Tag), Structure, (2.500, BoreLane, BoreHeight + math.copysign(0.180, Rise)),
                  Forward, Lateral, 0.700, 0.032, 0.050, 0.0)
        #-- right forward handle: a bar along the right arm's plane normal, on a bracket off the cradle --
        Out = Scale(NormalRight, -1.0) if NormalRight[1] > 0.0 else NormalRight
        BarStart = Add(GripRight, Scale(Out, -0.270))
        Rod(Kit, 'HandleRight.Bar', Alloy, BarStart, Add(GripRight, Scale(Out, 0.160)), 0.045, Segments=20)
        Drum(Kit, 'HandleRight.EndCap', Structure, Add(GripRight, Scale(Out, 0.170)), Out, 0.062, 0.022)
        Plate(Kit, 'HandleRight.Bracket', Structure, Mix(BarStart, (GripRight[0], BoreLane - 0.150, BoreHeight), 0.5),
              Forward, Upward, 0.140, abs(BarStart[1] - (BoreLane - 0.150)) + 0.060, 0.100, 0.012)
        #-- left handle: a crossbar strut out of the receiver's left side to a short bar for the fist ----
        OutLeft = NormalLeft if NormalLeft[1] > 0.0 else Scale(NormalLeft, -1.0)
        Inboard = Add(GripLeft, Scale(OutLeft, -0.170))
        Rod(Kit, 'HandleLeft.Bar', Alloy, Inboard, Add(GripLeft, Scale(OutLeft, 0.160)), 0.045, Segments=20)
        Drum(Kit, 'HandleLeft.EndCap', Structure, Add(GripLeft, Scale(OutLeft, 0.170)), OutLeft, 0.062, 0.022)
        Rod(Kit, 'HandleLeft.Strut', Olive, (Inboard[0], BoreLane + 0.200, Inboard[2]), Inboard, 0.052,
            Segments=20)
        Drum(Kit, 'HandleLeft.Root', Structure, (Inboard[0], BoreLane + 0.210, Inboard[2]), Lateral, 0.080, 0.030)
        #-- carry handle over the receiver, as the reference's grey handle bar ------------------------------
        for Station in (0.800, 1.900):
            Rod(Kit, 'CarryHandle.Post%d' % int(Station * 10), Structure, (Station, BoreLane, BoreHeight + 0.260),
                (Station, BoreLane, BoreHeight + 0.480), 0.030, Segments=14)
        Rod(Kit, 'CarryHandle.Rail', Alloy, (0.780, BoreLane, BoreHeight + 0.480), (1.920, BoreLane, BoreHeight + 0.480),
            0.034, Segments=16)
        #-- feed tray on the left and the ammunition box under the receiver ------------------------------
        Plate(Kit, 'Feed.Tray', Olive, (1.200, BoreLane + 0.300, BoreHeight - 0.060), Forward, Lateral, 0.300,
              0.300, 0.200, 0.020)
        Plate(Kit, 'Feed.Cover', Hazard, (1.200, BoreLane + 0.300, BoreHeight + 0.099), Forward, Upward, 0.300,
              0.200, 0.022, 0.010)
        Drum(Kit, 'Feed.Sprocket', Alloy, (1.200, BoreLane + 0.402, BoreHeight - 0.060), Lateral, 0.075, 0.018)
        Plate(Kit, 'Ammo.Box', Olive, (1.850, BoreLane + 0.250, 2.600), Forward, Upward, 0.700, 0.720, 0.300, 0.030)
        Plate(Kit, 'Ammo.Lid', Deep, (1.850, BoreLane + 0.250, 2.758), Forward, Upward, 0.640, 0.660, 0.016, 0.020)
        Plate(Kit, 'Ammo.Hazard', Hazard, (2.203, BoreLane + 0.250, 2.600), Upward, Forward, 0.060, 0.700, 0.006,
              0.0)
        Plate(Kit, 'Ammo.Hanger', Structure, (1.850, BoreLane, 2.775), Forward, Upward, 0.200, 0.160, 0.040, 0.0)
        BoltRow(Kit, 'Ammo.Bolts', (1.560, BoreLane + 0.250 + 0.361, 2.660), Forward, Lateral, 6, 0.116, Head=0.010)
        BuildBelt(Kit)
        Kit.Weld('Receiver.*', 'Handle*', 'CarryHandle.*', 'Feed.*', 'Ammo.*', 'Belt.*')

    with Kit.On('Recoil'):
        C = 'Barrel'
        Root = FrameAt((1.400, BoreLane, BoreHeight), Forward, Upward)
        Bore = 0.075
        Profile = [(Bore, 0.000), (0.122, 0.000), (0.122, 1.700), (0.128, 1.720), (0.128, 1.820), (0.118, 1.840),
                   (0.112, 2.700), (0.136, 2.760), (0.138, 3.300), (0.106, 3.360), (0.098, 4.560), (0.104, 4.580),
                   (0.104, 4.600), (Bore + 0.014, 4.600), (Bore + 0.014, 5.050), (Bore, 5.050)]
        Kit.Revolve('%s.Tube' % C, GunSteel, Root, PolygonLoop(Profile), Segments=40)
        #-- muzzle brake: three baffles joined top and bottom, open at the sides ------------------------------
        for Index, (Start, Stop) in enumerate(((4.600, 4.720), (4.790, 4.890), (4.950, 5.050))):
            Rod(Kit, '%s.Baffle%d' % (C, Index + 1), GunSteel, (1.400 + Start, BoreLane, BoreHeight),
                (1.400 + Stop, BoreLane, BoreHeight), 0.150, Bore=Bore + 0.014, Segments=32)
        for Rise in (0.125, -0.125):
            Plate(Kit, '%s.BrakeStrap%s' % (C, 'Up' if Rise > 0 else 'Down'), GunSteel,
                  (1.400 + 4.825, BoreLane, BoreHeight + Rise), Forward, Upward, 0.450, 0.120, 0.040, 0.0)
        #-- the bands the reference paints near the muzzle, and the thermal sleeve clamps ------------------
        Rod(Kit, '%s.BandYellow' % C, Hazard, (5.900, BoreLane, BoreHeight), (5.980, BoreLane, BoreHeight), 0.106,
            Bore=0.090, Segments=36)
        Rod(Kit, '%s.BandWhite' % C, Stencil, (5.700, BoreLane, BoreHeight), (5.760, BoreLane, BoreHeight), 0.107,
            Bore=0.090, Segments=36)
        for Station, Grip_ in ((3.700, 0.120), (4.250, 0.146), (5.200, 0.110)):
            Rod(Kit, '%s.Clamp%d' % (C, int(Station * 10)), Structure, (Station, BoreLane, BoreHeight),
                (Station + 0.050, BoreLane, BoreHeight), Grip_, Bore=0.090, Segments=32)
        #-- recoil collar and the two rods it drives into the buffers. Each rod starts far enough forward that at
        #   the full 0.6 m of recoil travel it still stops short of the receiver's front face (x 2.25) ----------
        Rod(Kit, '%s.Collar' % C, Structure, (3.600, BoreLane, BoreHeight), (3.680, BoreLane, BoreHeight), 0.140,
            Bore=0.105, Segments=32)
        Plate(Kit, '%s.Yoke' % C, Structure, (3.640, BoreLane, BoreHeight), Upward, Forward, 0.540, 0.090, 0.070,
              0.020)
        for Rise in (0.230, -0.230):
            Rod(Kit, '%s.Rod%s' % (C, 'Up' if Rise > 0 else 'Down'), Chrome, (2.870, BoreLane, BoreHeight + Rise),
                (3.610, BoreLane, BoreHeight + Rise), 0.031, Segments=16)
        Kit.Weld('%s.*' % C)


def BeltPath():
    """Where the belt runs, in the side plane of its lane: out of the feed tray, down in a loop between
       the legs and back up into the ammunition box. Catmull-Rom through hand-placed stations, then
       resampled at exactly one link pitch so the links butt end to end round the whole curve."""
    Stations = [(1.200, 2.880), (1.100, 2.700), (1.020, 2.450), (0.990, 2.150), (1.060, 1.850), (1.230, 1.680),
                (1.460, 1.640), (1.680, 1.800), (1.800, 2.120), (1.790, 2.400), (1.750, 2.450)]
    Dense = []
    Extended = [Stations[0]] + Stations + [Stations[-1]]
    for Index in range(1, len(Extended) - 2):
        P0, P1, P2, P3 = Extended[Index - 1], Extended[Index], Extended[Index + 1], Extended[Index + 2]
        for Step in range(24):
            T = Step / 24.0
            Dense.append(tuple(0.5 * ((2 * P1[A]) + (-P0[A] + P2[A]) * T + (2 * P0[A] - 5 * P1[A] + 4 * P2[A] - P3[A]) * T * T
                                      + (-P0[A] + 3 * P1[A] - 3 * P2[A] + P3[A]) * T * T * T) for A in range(2)))
    Dense.append(Stations[-1])
    return Dense


def BuildBelt(Kit):
    Lane = BoreLane + 0.440
    Pitch = 0.128
    Path = BeltPath()
    Marks, Carried, Previous = [Path[0]], 0.0, Path[0]
    for Point in Path[1:]:
        Carried += math.hypot(Point[0] - Previous[0], Point[1] - Previous[1])
        Previous = Point
        if Carried >= Pitch:
            Marks.append(Point)
            Carried = 0.0
    for Index in range(len(Marks) - 1):
        A, B = Marks[Index], Marks[Index + 1]
        Mid = (0.5 * (A[0] + B[0]), 0.5 * (A[1] + B[1]))
        Tangent = Normalize((B[0] - A[0], 0.0, B[1] - A[1]))
        Centre = (Mid[0], Lane, Mid[1])
        Tag = '%02d' % (Index + 1)
        Case = FrameAt((Mid[0], Lane - 0.200, Mid[1]), Lateral, Tangent)
        Kit.Revolve('Belt.Case%s' % Tag, Brass, Case, PolygonLoop([
            (0.0, 0.0), (0.064, 0.0), (0.064, 0.012), (0.056, 0.016), (0.056, 0.250), (0.050, 0.290),
            (0.0, 0.290)]), Segments=20)
        Kit.Revolve('Belt.Round%s' % Tag, Deep, FrameAt((Mid[0], Lane + 0.090, Mid[1]), Lateral, Tangent),
                    PolygonLoop([(0.0, 0.0), (0.050, 0.0), (0.050, 0.050), (0.040, 0.105), (0.018, 0.140),
                                 (0.0, 0.146)]), Segments=20)
        Drum(Kit, 'Belt.Band%s' % Tag, Hazard, (Mid[0], Lane + 0.115, Mid[1]), Lateral, 0.054, 0.022, Segments=20)
        for Strap, Offset in (('A', -0.150), ('B', 0.020)):
            Plate(Kit, 'Belt.Link%s%s' % (Tag, Strap), Structure, (Mid[0], Lane + Offset, Mid[1]), Tangent, Lateral,
                  Pitch + 0.010, 0.135, 0.040, 0.030)


#------------------------------------------------------------------------------------------------------------------------
#                                                     BODY: PELVIS, TORSO, HEAD
#------------------------------------------------------------------------------------------------------------------------

def BuildPelvis(Kit):
    with Kit.On('Bob'):
        C = 'Pelvis'
        Centre = (HipStation, 0.0, HipHeight)
        Plate(Kit, '%s.Core' % C, Structure, Centre, Forward, Upward, 0.900, 1.000, 0.540, 0.080)
        Plate(Kit, '%s.FrontArmour' % C, Olive, (0.372, 0.0, 2.960), Upward, Forward, 0.440, 0.820, 0.050, 0.040)
        Plate(Kit, '%s.FrontUpper' % C, Olive, (0.388, 0.0, 3.100), Upward, Forward, 0.150, 0.700, 0.020, 0.020)
        Plate(Kit, '%s.FrontHazard' % C, Hazard, (0.399, 0.0, 2.860), Upward, Forward, 0.040, 0.780, 0.006, 0.0)
        BoltRow(Kit, '%s.FrontBolts' % C, (0.398, -0.340, 3.030), Lateral, Forward, 7, 0.113, Head=0.010)
        Plate(Kit, '%s.RearArmour' % C, Olive, (-0.572, 0.0, 2.950), Upward, (-1.0, 0.0, 0.0), 0.460, 0.860, 0.045,
              0.040)
        Plate(Kit, '%s.Belly' % C, Deep, (HipStation, 0.0, 2.672), Forward, (0.0, 0.0, -1.0), 0.800, 0.880, 0.030,
              0.040)
        for Side, Tag in ((1.0, 'Left'), (-1.0, 'Right')):
            Drum(Kit, '%s.HipDrive%s' % (C, Tag), Structure, (HipStation, Side * 0.570, HipHeight), Lateral, 0.255,
                 0.150, HipShaft + PinPlay, Segments=36)
            Drum(Kit, '%s.HipRing%s' % (C, Tag), Alloy, (HipStation, Side * 0.642, HipHeight), Lateral, 0.230,
                 0.012, 0.190, Segments=36)
            Plate(Kit, '%s.Cowl%s' % (C, Tag), Olive, (HipStation - 0.050, Side * 0.575, HipHeight + 0.290), Forward,
                  Upward, 0.560, 0.200, 0.040, 0.030)
        #-- waist bearing: the slewing ring the whole upper body turns on ------------------------------------
        Drum(Kit, '%s.SlewRing' % C, Alloy, (WaistPivot[0], 0.0, 3.235), Upward, 0.400, 0.030, Segments=48)
        BoltCircle(Kit, '%s.SlewBolts' % C, (WaistPivot[0], 0.0, 3.250), Upward, 0.372, 16, Head=0.010,
                   Proud=0.006)
        #-- power pack behind the hips: battery cells and coolant tank ------------------------------------
        Plate(Kit, '%s.Battery' % C, Deep, (-0.700, 0.0, 2.950), Forward, Upward, 0.220, 0.640, 0.380, 0.030)
        Linear = Plate(Kit, '%s.BatteryFin' % C, Structure, (-0.815, -0.280, 2.950), Lateral, (-1.0, 0.0, 0.0),
                       0.030, 0.320, 0.020, 0.0)
        Kit.Linear(Linear, 8, Lateral, 0.080)
        Kit.Pipe('%s.CoolantLeft' % C, Hose, [(-0.620, 0.300, 3.140), (-0.560, 0.420, 3.180), (-0.300, 0.500, 3.160)],
                 0.024)
        Kit.Pipe('%s.CoolantRight' % C, Hose, [(-0.620, -0.300, 3.140), (-0.560, -0.420, 3.180),
                                              (-0.300, -0.500, 3.160)], 0.024)
        Kit.Weld('%s.*' % C)


def BuildTorso(Kit):
    Kit.Joint('Waist', WaistPivot, Upward, 'Bob', 'Revolute', (-60.0, 60.0), 'waist slew')
    Kit.Joint('Lean', LeanPivot, SideView, 'Waist', 'Revolute', (-25.0, 25.0), 'torso pitch')
    with Kit.On('Waist'):
        Drum(Kit, 'Turntable.Ring', Structure, (WaistPivot[0], 0.0, 3.2755), Upward, 0.200, 0.050, Segments=48)
        Kit.Weld('Turntable.*')
    with Kit.On('Lean'):
        C = 'Chest'
        #-- the lean drum: the chest rocks on it, rolling in place on the turntable ring below -------------
        Drum(Kit, '%s.LeanDrum' % C, Alloy, LeanPivot, Lateral, LeanPivot[2] - 3.3005, 0.600, Segments=24)
        Root = FrameAt((0.020, 0.0, 3.320), Upward, Forward)
        Kit.Loft('%s.Core' % C, Deep, Root, [
            (RoundedRectangle(0.860, 0.900, 0.080), 0.000), (RoundedRectangle(1.060, 1.100, 0.100), 0.300),
            (RoundedRectangle(1.000, 1.060, 0.100), 0.620), (RoundedRectangle(0.780, 0.880, 0.100), 0.800)])
        #-- front: an upper glacis and a lower plate, layered, with the hazard band across the top ---------
        Plate(Kit, '%s.Glacis' % C, Olive, (0.555, 0.0, 3.860), Lateral, Normalize((0.88, 0.0, 0.47)),
              0.840, 0.400, 0.050, 0.040)
        Plate(Kit, '%s.GlacisInset' % C, Olive, (0.580, 0.0, 3.850), Normalize((0.0, 1.0, 0.0)),
              Normalize((0.88, 0.0, 0.47)), 0.560, 0.260, 0.022, 0.020)
        Plate(Kit, '%s.GlacisHazard' % C, Hazard, (0.505, 0.0, 4.010), Lateral, Normalize((0.88, 0.0, 0.47)),
              0.800, 0.050, 0.058, 0.0)
        LowerFace = Normalize((0.96, 0.0, -0.28))
        LowerUp = (0.28, 0.0, 0.96)
        LowerCentre = (0.540, 0.0, 3.520)
        Plate(Kit, '%s.Lower' % C, Olive, LowerCentre, Lateral, LowerFace, 0.860, 0.300, 0.050, 0.040)
        for Index in range(5):
            Plate(Kit, '%s.Vent%d' % (C, Index + 1), Structure,
                  Add(Add(LowerCentre, Scale(LowerFace, 0.029)), Scale(LowerUp, -0.090 + 0.034 * Index)), Lateral,
                  LowerFace, 0.520, 0.016, 0.012, 0.0)
        GlacisFace = Normalize((0.88, 0.0, 0.47))
        GlacisUp = (-0.47, 0.0, 0.88)
        BoltRow(Kit, '%s.GlacisBolts' % C, Add(Add((0.555, -0.360, 3.860), Scale(GlacisFace, 0.025)),
                                              Scale(GlacisUp, -0.160)), Lateral, GlacisFace, 7, 0.12, Head=0.011)
        #-- flanks with the unit marking strip -------------------------------------------------------------
        for Side, Tag in ((1.0, 'Left'), (-1.0, 'Right')):
            Plate(Kit, '%s.Flank%s' % (C, Tag), Olive, (0.020, Side * 0.560, 3.700), Forward, (0.0, Side, 0.0), 0.820,
                  0.420, 0.040, 0.040)
            Plate(Kit, '%s.FlankStripe%s' % (C, Tag), Hazard, (0.300, Side * 0.582, 3.700), Upward, (0.0, Side, 0.0),
                  0.380, 0.050, 0.006, 0.0)
            for Mark in range(4):
                Plate(Kit, '%s.FlankTick%s%d' % (C, Tag, Mark + 1), Stencil,
                      (-0.180 + 0.045 * Mark, Side * 0.582, 3.580), Upward, (0.0, Side, 0.0), 0.090, 0.020, 0.006,
                      0.0)
            #-- shoulder sockets -------------------------------------------------------------------------
            Drum(Kit, '%s.Socket%s' % (C, Tag), Structure, (ShoulderPoint[0], Side * 0.580, ShoulderPoint[2]),
                 Lateral, 0.240, 0.080, Segments=36)
            Drum(Kit, '%s.SocketRing%s' % (C, Tag), Alloy, (ShoulderPoint[0], Side * 0.546, ShoulderPoint[2]),
                 Lateral, 0.252, 0.012, 0.226, Segments=36)
            SphereCup(Kit, '%s.Cup%s' % (C, Tag), Structure, (ShoulderPoint[0], Side * ShoulderPoint[1], ShoulderPoint[2]),
                      (0.0, -Side, 0.0), Socket, 0.262, 30.0)
        #-- top deck: hatch, louvres and grab rails ------------------------------------------------------
        Plate(Kit, '%s.Deck' % C, Olive, (-0.110, 0.0, 4.128), Forward, Upward, 0.500, 0.700, 0.020, 0.040)
        for Index in range(6):
            Plate(Kit, '%s.Louvre%d' % (C, Index + 1), Structure, (-0.300 + 0.060 * Index, 0.0, 4.145), Lateral,
                  Upward, 0.520, 0.024, 0.014, 0.0)
        for Side in (1.0, -1.0):
            Kit.Pipe('%s.GrabRail%s' % (C, 'Left' if Side > 0 else 'Right'), Alloy, [
                (-0.300, Side * 0.400, 4.118), (-0.280, Side * 0.400, 4.200), (0.100, Side * 0.400, 4.200),
                (0.120, Side * 0.400, 4.118)], 0.016)
        #-- engine pack on the back: radiator fins, fans, exhaust stacks --------------------------------
        Plate(Kit, 'Engine.Housing', Olive, (-0.700, 0.0, 3.720), Forward, Upward, 0.460, 0.880, 0.660, 0.050)
        Plate(Kit, 'Engine.Hazard', Hazard, (-0.700, 0.0, 4.058), Forward, Upward, 0.440, 0.860, 0.012, 0.010)
        Fin = Plate(Kit, 'Engine.Fin', Structure, (-0.940, -0.360, 3.700), Lateral, (-1.0, 0.0, 0.0), 0.020, 0.520,
                    0.030, 0.0)
        Kit.Linear(Fin, 13, Lateral, 0.060)
        for Side in (1.0, -1.0):
            Tag = 'Left' if Side > 0 else 'Right'
            Spot = (-0.700, Side * 0.230, 4.064)
            Drum(Kit, 'Engine.FanShroud%s' % Tag, Structure, Add(Spot, (0.0, 0.0, 0.020)), Upward, 0.165, 0.040,
                 0.140, Segments=36)
            Blade = Plate(Kit, 'Engine.FanBlade%s' % Tag, Alloy, Add(Spot, (0.075, 0.0, 0.020)), Forward, Upward,
                          0.135, 0.030, 0.006, 0.0)
            Kit.Radial(Blade, 9, Add(Spot, (0.0, 0.0, 0.020)), Upward)
            Drum(Kit, 'Engine.FanHub%s' % Tag, Alloy, Add(Spot, (0.0, 0.0, 0.020)), Upward, 0.040, 0.040)
            Stack = (-0.880, Side * 0.470, 3.700)
            Rod(Kit, 'Engine.Stack%s' % Tag, Exhaust, Stack, Add(Stack, (0.0, 0.0, 0.620)), 0.060, Bore=0.045)
            Rod(Kit, 'Engine.Shield%s' % Tag, Olive, Add(Stack, (0.0, 0.0, 0.200)), Add(Stack, (0.0, 0.0, 0.520)),
                0.078, Bore=0.066)
            Plate(Kit, 'Engine.StackClamp%s' % Tag, Structure, Add(Stack, (0.0, -Side * 0.05, 0.150)), Forward,
                  Upward, 0.080, 0.150, 0.040, 0.0)
        Rod(Kit, 'Engine.AntennaMast', Structure, (-0.820, -0.300, 4.050), (-0.820, -0.300, 4.200), 0.022)
        Rod(Kit, 'Engine.AntennaWhip', Structure, (-0.820, -0.300, 4.200), (-0.820, -0.300, 5.150), 0.007,
            Segments=8)
        Kit.Weld('Chest.*', 'Engine.*')


def BuildHead(Kit):
    Kit.Joint('Neck', NeckPivot, Upward, 'Lean', 'Revolute', (-80.0, 80.0), 'head yaw')
    Kit.Joint('Nod', NodPivot, SideView, 'Neck', 'Revolute', (-30.0, 30.0), 'head pitch')
    with Kit.On('Neck'):
        #-- the collar turns on the chest roof and carries the nod bearing the head's pin runs in ----------
        Drum(Kit, 'Neck.Collar', Alloy, (NeckPivot[0], 0.0, 4.1315), Upward, 0.150, 0.020, Segments=32)
        Drum(Kit, 'Neck.Bearing', Structure, NodPivot, Lateral, 0.040, 0.180, 0.019, Segments=24)
        Kit.Weld('Neck.*')
    with Kit.On('Nod'):
        C = 'Head'
        Plate(Kit, '%s.Shell' % C, Olive, (0.400, 0.0, 4.340), Forward, Upward, 0.460, 0.400, 0.280, 0.040)
        Drum(Kit, '%s.NodPin' % C, Alloy, NodPivot, Lateral, 0.018, 0.270, Segments=20)
        for Side in (1.0, -1.0):
            Plate(Kit, '%s.NodCheek%s' % (C, 'Left' if Side > 0 else 'Right'), Structure,
                  (NodPivot[0], Side * 0.118, 4.195), Upward, Lateral, 0.090, 0.100, 0.030, 0.010)
        Plate(Kit, '%s.Crown' % C, Hazard, (0.390, 0.0, 4.492), Forward, Upward, 0.420, 0.360, 0.028, 0.030)
        Plate(Kit, '%s.Visor' % C, Deep, (0.637, 0.0, 4.330), Lateral, Forward, 0.360, 0.240, 0.020, 0.030)
        Lamp(Kit, '%s.EyeUpper' % C, (0.650, -0.080, 4.380), Forward, Radius=0.044, Depth=0.040)
        Lamp(Kit, '%s.EyeLower' % C, (0.650, -0.080, 4.270), Forward, Radius=0.034, Depth=0.040)
        Lamp(Kit, '%s.EyeRange' % C, (0.650, 0.090, 4.380), Forward, Radius=0.020, Depth=0.030)
        Plate(Kit, '%s.Chin' % C, Structure, (0.560, 0.0, 4.205), Forward, Upward, 0.200, 0.300, 0.030, 0.012)
        for Side in (1.0, -1.0):
            Tag = 'Left' if Side > 0 else 'Right'
            Plate(Kit, '%s.Ear%s' % (C, Tag), Structure, (0.360, Side * 0.225, 4.330), Forward, (0.0, Side, 0.0),
                  0.240, 0.180, 0.050, 0.020)
            Slat = Plate(Kit, '%s.EarSlat%s' % (C, Tag), Alloy, (0.360, Side * 0.252, 4.270), Forward,
                         (0.0, Side, 0.0), 0.200, 0.012, 0.006, 0.0)
            Kit.Linear(Slat, 5, Upward, 0.030)
        Rod(Kit, '%s.AntennaBase' % C, Structure, (0.250, -0.130, 4.500), (0.250, -0.130, 4.560), 0.020)
        Rod(Kit, '%s.Antenna' % C, Structure, (0.250, -0.130, 4.560), (0.250, -0.130, 5.300), 0.006, Segments=8)
        Kit.Revolve('%s.AntennaTip' % C, Structure, FrameAt((0.250, -0.130, 5.300), Upward), DomeProfile(0.012),
                    Segments=12)
        BoltRow(Kit, '%s.Bolts' % C, (0.250, 0.201, 4.420), Forward, Lateral, 4, 0.08, Head=0.008, Proud=0.006)
        Kit.Weld('%s.*' % C)


#------------------------------------------------------------------------------------------------------------------------
#                                                        THE WHOLE MACHINE
#------------------------------------------------------------------------------------------------------------------------

class Frozen:
    """A clip stand-in that holds one pose: the Pose evaluator asks it for a value per link."""

    def __init__(self, Values):
        self.Values = Values

    def Value(self, Name, Time):
        return self.Values.get(Name, 0.0)


def SolveLinear(Matrix, Vector):
    """Gaussian elimination with partial pivoting, for the small square systems the arm solver builds."""
    Size = len(Vector)
    Rows = [list(Matrix[Row]) + [Vector[Row]] for Row in range(Size)]
    for Column in range(Size):
        Pivot = max(range(Column, Size), key=lambda Row: abs(Rows[Row][Column]))
        if abs(Rows[Pivot][Column]) < 1.0e-14:
            return [0.0] * Size
        Rows[Column], Rows[Pivot] = Rows[Pivot], Rows[Column]
        for Row in range(Column + 1, Size):
            Factor = Rows[Row][Column] / Rows[Column][Column]
            for Term in range(Column, Size + 1):
                Rows[Row][Term] -= Factor * Rows[Column][Term]
    Result = [0.0] * Size
    for Row in range(Size - 1, -1, -1):
        Result[Row] = (Rows[Row][Size] - sum(Rows[Row][Term] * Result[Term] for Term in range(Row + 1, Size))) \
            / Rows[Row][Row]
    return Result


ArmJoints = ('%sRoll', '%sShoulder', '%sElbow', '%sWristTwist', '%sWristBend')
BarWeight = 0.300                   # metres per radian of bar skew, so a degree weighs about five millimetres


def RigTurn(Transform, Direction):
    """A direction carried by a transform: its rotation only."""
    Rows = Transform[0]
    return tuple(sum(Rows[Row][Term] * Direction[Term] for Term in range(3)) for Row in range(3))


class TitanRig:
    """Turns a handful of high-level controls per frame — body height, foot paths, slew, aim, recoil,
       shields — into every joint value of the machine, by the three solvers described at the top."""

    def __init__(self, Kit, Rams):
        self.Kit = Kit
        self.Rams = Rams
        self.Guess = {'Left': (0.0,) * len(ArmJoints), 'Right': (0.0,) * len(ArmJoints)}
        self.Grips = {'Left': GripLeft, 'Right': GripRight}
        self.Bars = {'Left': ArmRest(1.0)[3], 'Right': ArmRest(-1.0)[3]}
        self.Reach = {'Left': 0.0, 'Right': 0.0}
        self.Worst = 0.0
        self.Stretch = [9.0, 0.0]

    def ArmChain(self, Lean, Name, Values):
        Transform = Lean
        for Joint, Value in zip(ArmJoints, Values):
            Transform = RigMultiply(Transform, self.Kit.LinkOf(Joint % Name).Local(Value))
        return Transform

    def SolveArm(self, World, Name):
        """Roll, shoulder and elbow put the fist on its grip; the two wrist joints lay its bar along the
           handle's. Six residuals (the bar term has rank two) in five unknowns, solved together."""
        Gun = World['Aim']
        Target = RigApply(Gun, self.Grips[Name])
        Bar = Normalize(RigTurn(Gun, self.Bars[Name]))
        Lean = World['Lean']
        Count = len(ArmJoints)

        def Residual(Q):
            Chain = self.ArmChain(Lean, Name, Q)
            Miss = Subtract(RigApply(Chain, self.Grips[Name]), Target)
            Skew = Scale(Cross(RigTurn(Chain, self.Bars[Name]), Bar), BarWeight)
            return list(Miss) + list(Skew), Length(Miss)

        Q = list(self.Guess[Name])
        for _Round in range(120):
            Error, Miss = Residual(Q)
            Size = math.sqrt(sum(Term * Term for Term in Error))
            if Size < 1.0e-7:
                break
            Columns = []
            for Index in range(Count):
                Nudged = list(Q)
                Nudged[Index] += 0.01
                Columns.append([(Moved - Here) * 100.0 for Moved, Here in zip(Residual(Nudged)[0], Error)])
            #-- damped least squares: (JᵀJ + λ²I) Δ = −Jᵀe, roll damped hardest so the arm plane only turns as
            #   much as the target needs. λ² fades with the error (joints are in degrees, so JᵀJ is only ~3e-4
            #   and a fixed λ² that size stalls the last centimetre); close in it is plain Gauss-Newton.
            Damping = 0.0004 * min(1.0, Size / 0.020)
            Normal = [[sum(A * B for A, B in zip(Columns[Row], Columns[Column]))
                       + (Damping * (4.0 if Row == 0 else 1.0) if Row == Column else 0.0)
                       for Column in range(Count)] for Row in range(Count)]
            Right = [-sum(A * B for A, B in zip(Columns[Row], Error)) for Row in range(Count)]
            Step = SolveLinear(Normal, Right)
            Q = [Q[Index] + max(-20.0, min(20.0, Step[Index])) for Index in range(Count)]
        Error, Miss = Residual(Q)
        self.Worst = max(self.Worst, Miss)
        self.Skew = max(getattr(self, 'Skew', 0.0), Length(Error[3:]) / BarWeight)
        self.Guess[Name] = tuple(Q)
        return {Joint % Name: Value for Joint, Value in zip(ArmJoints, Q)}

    def Pose(self, Controls):
        """`Controls`: Bob, Waist, Lean, Neck, Nod, Aim, Recoil, LeftShield, RightShield, and per foot a
           (Reach, Lift, Pitch) under 'LeftFoot' / 'RightFoot'."""
        Values = {Name: Controls.get(Name, 0.0) for Name in ('Bob', 'Waist', 'Lean', 'Neck', 'Nod', 'Aim', 'Recoil',
                                                              'LeftShield', 'RightShield')}
        for Name, Side in (('Left', 1.0), ('Right', -1.0)):
            Reach, Lift, Pitch = Controls.get('%sFoot' % Name, (0.0, 0.0, 0.0))
            for Joint, Value in SolveLeg(Side, Values['Bob'], Reach, Lift, Pitch).items():
                Values['%s%s' % (Name, Joint)] = Value
        World = self.Kit.Pose(Frozen(Values))
        for Name in ('Left', 'Right'):
            Values.update(self.SolveArm(World, Name))
        World = self.Kit.Pose(Frozen(Values))
        for Entry in self.Rams:
            Values.update(Entry.Aim(World, self.Kit.Links))
            Ratio = Entry.Extension(World)
            self.Stretch = [min(self.Stretch[0], Ratio), max(self.Stretch[1], Ratio)]
        return Values


def Smooth(Edge0, Edge1, Value):
    T = max(0.0, min(1.0, (Value - Edge0) / (Edge1 - Edge0)))
    return T * T * (3.0 - 2.0 * T)


def Pulse(Time, Start, Rise, Hold, Fall):
    """0 → 1 → 0 envelope: eases up over `Rise`, holds, eases down over `Fall`."""
    return Smooth(Start, Start + Rise, Time) * (1.0 - Smooth(Start + Rise + Hold, Start + Rise + Hold + Fall, Time))


def Kick(Time, Start, Attack, Decay):
    """A recoil impulse: a near-instant hit, then a long settle."""
    if Time < Start:
        return 0.0
    if Time < Start + Attack:
        return (Time - Start) / Attack
    return math.exp(-(Time - Start - Attack) / Decay) * (1.0 - Smooth(Start + Attack + 5.0 * Decay,
                                                                        Start + Attack + 6.0 * Decay, Time))


def FootPath(Phase):
    """📝 One foot over one cycle: planted and sliding back under the body at ground speed, then a swing
       that lifts, tips the toe up, and sets it down flat exactly where the next stance starts."""
    Phase %= 1.0
    if Phase < StanceShare:
        return (0.5 * Stride - Stride * Phase / StanceShare, 0.0, 0.0)
    Swing = (Phase - StanceShare) / (1.0 - StanceShare)
    Glide = Swing * Swing * (3.0 - 2.0 * Swing)
    Lift = StepLift * math.sin(math.pi * Swing) ** 1.2
    return (-0.5 * Stride + Stride * Glide, Lift, 9.0 * math.sin(math.pi * Swing) * (1.0 - Swing) * 1.6)


def Bake(Kit, Rig, Motion, Controller):
    Count = int(round(Motion.Duration * SampleRate))
    Tracks = {}
    for Step in range(Count + 1):
        Time = Motion.Duration * Step / Count
        for Name, Value in Rig.Pose(Controller(Time)).items():
            Tracks.setdefault(Name, []).append((Time, round(Value, 4)))
    for Name, Keys in Tracks.items():
        if max(abs(Value) for _Time, Value in Keys) < 1.0e-4:
            continue
        Motion.Track(Name, Keys)


def BuildTitanWalker():
    Kit = Part(
        'TitanWalker',
        'HASF-HF-TITAN Assault Walker',
        'Heavy armoured assault frame · MK 107 · 150 mm "Titan series" drone unit S127238IOOA1 · two '
        'reverse-jointed legs on tracked feet, belt-fed 150 mm cannon held two-handed, twin hinged "82" '
        'shields · every leg, arm and ram solved, not posed',
        'A 5.3 m bipedal assault walker in olive field grey with hazard yellow edges, standing on two '
        'digitigrade legs with small tracked feet, a long 150 mm cannon in both fists, a belt of brass '
        'rounds looping beneath it, and two large hinged armour shields stencilled "82".')

    Kit.Parameter('Walk.Stride', Stride, 0.6, 1.4, 'metres a planted foot travels per step')
    Kit.Parameter('Cannon.Recoil', RecoilTravel, 0.2, 0.6, 'barrel travel through the cradle on firing')

    Kit.Joint('Bob', (HipStation, 0.0, HipHeight), Upward, None, 'Prismatic', (-0.400, 0.200),
              'body height over the feet')
    BuildPelvis(Kit)
    Rams = []
    for Side, Name in ((1.0, 'Left'), (-1.0, 'Right')):
        Rams.extend(BuildLeg(Kit, Side, Name))
    BuildTorso(Kit)
    BuildHead(Kit)
    Arms = {}
    for Side, Name in ((1.0, 'Left'), (-1.0, 'Right')):
        Arms[Name] = BuildArm(Kit, Side, Name)
    BuildCannon(Kit, Arms['Left'][3], Arms['Right'][3])

    #-- shields: the right one hangs off the right upper arm beside the leg, the left one stands up off the
    #   raised left upper arm beside the head. Each rides a trunnion standing out of the middle of the upper
    #   arm, far enough out (measured against every solid of the arm and forearm) that the leaf can turn
    #   fifty degrees either way in its own plane without touching the limb behind it. ----------------------
    for Name, Side, Width, Height, Below, Tilt, Standoff in (('Right', -1.0, 0.980, 1.700, 1.050, 0.10, 0.565),
                                                              ('Left', 1.0, 0.900, 1.500, 0.520, 0.20, 0.350)):
        Shoulder, Elbow, _Grip, Normal = Arms[Name]
        Right, Up, Out = ShieldAxes(Side, Tilt)
        Middle = Mix(Shoulder, Elbow, 0.50)
        Hinge = Add(Middle, Scale(Out, Standoff))
        Kit.Joint('%sShield' % Name, Hinge, Out, '%sShoulder' % Name, 'Revolute', (-70.0, 70.0),
                  'shield trunnion off the upper arm; the leaf turns in its own plane')
        with Kit.On('%sShield' % Name):
            BuildShield(Kit, '%sShield' % Name, Hinge, Right, Up, Out, Width, Height, Below,
                        Lead=1.0 if Side < 0 else -1.0)
        #-- the trunnion and its root boss are cast into the upper arm; the leaf it carries is not ---------
        with Kit.On('%sShoulder' % Name):
            C = '%sUpperArm' % Name
            Rod(Kit, '%s.ShieldTrunnion' % C, Alloy, Add(Middle, Scale(Out, 0.060)), Add(Hinge, Scale(Out, -0.012)),
                ShieldTrunnion, Segments=24)
            Rod(Kit, '%s.ShieldBoss' % C, Structure, Add(Middle, Scale(Out, 0.080)), Add(Middle, Scale(Out, 0.200)),
                0.085, Segments=28)

    #-- CLIPS ------------------------------------------------------------------------------------------------
    Rig = TitanRig(Kit, Rams)
    Stand = {'LeftFoot': (0.0, 0.0, 0.0), 'RightFoot': (0.0, 0.0, 0.0)}

    def Idle(Time):
        Breath = math.sin(2.0 * math.pi * Time / 4.0)
        return dict(Stand, Bob=-0.030 - 0.012 * Breath, Lean=1.0 + 0.6 * Breath,
                    Waist=5.0 * math.sin(2.0 * math.pi * Time / 8.0),
                    Neck=26.0 * math.sin(2.0 * math.pi * Time / 8.0 + 0.9),
                    Nod=-4.0 + 3.0 * math.sin(2.0 * math.pi * Time / 4.0 + 1.0),
                    Aim=1.5 * math.sin(2.0 * math.pi * Time / 8.0 + 0.4) - 0.8 * Breath,
                    LeftShield=2.0 * Breath, RightShield=-2.0 * Breath)

    def Walk(Time):
        Phase = Time / WalkPeriod
        Left, Right = FootPath(Phase), FootPath(Phase + 0.5)
        Dip = math.cos(4.0 * math.pi * (Phase - 0.05))
        Swing = math.sin(2.0 * math.pi * Phase)
        return {'LeftFoot': Left, 'RightFoot': Right, 'Bob': -0.075 - 0.030 * Dip, 'Lean': -4.0 + 1.2 * Dip,
                'Waist': 3.5 * Swing, 'Neck': -3.5 * Swing, 'Nod': -2.0 - 1.2 * Dip, 'Aim': -1.0 * Dip - 1.5,
                'LeftShield': 3.0 * Swing, 'RightShield': 3.0 * Swing}

    def Traverse(Time):
        Sweep = math.sin(2.0 * math.pi * Time / 8.0)
        Rise = math.sin(4.0 * math.pi * Time / 8.0)
        return dict(Stand, Bob=-0.060, Lean=-2.0, Waist=16.0 * Sweep, Neck=8.0 * math.sin(2.0 * math.pi * Time / 8.0 + 0.5),
                    Nod=-3.0 + 3.0 * Rise, Aim=2.0 + 6.0 * Rise)

    def Fire(Time):
        Hit = Kick(Time, 0.40, 0.035, 0.22)
        Settle = Kick(Time, 0.40, 0.080, 0.45)
        Brace = Pulse(Time, 0.0, 0.35, 1.1, 0.8)
        return dict(Stand, Bob=-0.040 - 0.090 * Brace - 0.050 * Settle, Lean=-3.0 * Brace + 4.5 * Settle,
                    Recoil=-RecoilTravel * Hit, Aim=1.0 * Brace + 4.0 * Settle, Nod=-3.0 + 3.0 * Settle,
                    Neck=0.0, Waist=0.0, LeftShield=-6.0 * Brace, RightShield=8.0 * Brace)

    def Shields(Time):
        Open = Pulse(Time, 0.3, 1.1, 1.6, 1.2)
        return dict(Stand, Bob=-0.040 - 0.050 * Open, Lean=-2.0 * Open, Nod=-5.0 * Open,
                    LeftShield=-38.0 * Open, RightShield=40.0 * Open, Aim=-2.0 * Open)

    def Assault(Time):
        Ready = Pulse(Time, 0.2, 1.2, 9.0, 1.4)
        Track = Pulse(Time, 1.4, 1.2, 6.6, 1.2)
        Volley = Kick(Time, 4.00, 0.035, 0.22) + Kick(Time, 6.60, 0.035, 0.22)
        Settle = Kick(Time, 4.00, 0.080, 0.45) + Kick(Time, 6.60, 0.080, 0.45)
        Guard = Pulse(Time, 0.6, 1.0, 9.0, 1.4)
        return dict(Stand, Bob=-0.040 - 0.110 * Ready - 0.050 * Settle, Lean=-4.0 * Ready + 4.5 * Settle,
                    Waist=-14.0 * Track, Neck=-6.0 * Track + 4.0 * math.sin(2.0 * math.pi * Time / 2.4) * (1.0 - Track),
                    Nod=-3.0 * Ready + 3.0 * Settle, Aim=3.0 * Track + 4.0 * Settle,
                    Recoil=-RecoilTravel * Volley, LeftShield=-30.0 * Guard, RightShield=34.0 * Guard)

    for Title, Duration, Loop, Note, Controller in (
            ('Idle', 8.0, True, 'standing watch: breathing, slow slew, head scanning', Idle),
            ('Walk', WalkPeriod, True, 'heavy walk in place; travel the ground at %.3f m/s to match the planted '
                                       'feet' % GroundSpeed, Walk),
            ('Traverse', 8.0, True, 'slew and elevate the cannon across a firing arc', Traverse),
            ('Fire', 3.0, False, 'brace, one round, barrel recoil through the cradle, settle', Fire),
            ('Shields', 5.0, True, 'lift both shields on their trunnions, hold, lower', Shields),
            ('Assault', 12.0, True, 'brace, shields up, track the target, two rounds, recover', Assault)):
        Rig.Guess = {'Left': (0.0,) * len(ArmJoints), 'Right': (0.0,) * len(ArmJoints)}
        Bake(Kit, Rig, Kit.Motion(Title, Duration, Loop, Note, Interpolation='Linear'), Controller)

    Kit.RigReport = {'ArmError': Rig.Worst, 'BarSkew': math.degrees(getattr(Rig, 'Skew', 0.0)), 'RamStretch': tuple(Rig.Stretch), 'GroundSpeed': GroundSpeed}
    #-- 📝 What a real-time player needs beyond the clips: the constraints to keep solving live (so blended
    #   clips still close both fists on the gun and keep every rod in its barrel), and the moments that
    #   carry effects — muzzle blast, a spent case out of the ejection port, a track setting down.
    Kit.DemoRig = {
        'GroundSpeed': GroundSpeed,
        'WalkClip': 'Walk',
        'Arms': [{'Chain': [Joint % Name for Joint in ArmJoints], 'Grip': list(Kit_Grip),
                  'Bar': list(ArmRest(Side)[3]), 'Gun': 'Aim'}
                 for Name, Side, Kit_Grip in (('Left', 1.0, GripLeft), ('Right', -1.0, GripRight))],
        'Rams': [{'Barrel': '%sBarrel' % Entry.Name, 'Rod': '%sRod' % Entry.Name,
                  'BarrelParent': Entry.BarrelParent, 'RodParent': Entry.RodParent,
                  'BarrelEye': list(Entry.BarrelEye), 'RodEye': list(Entry.RodEye), 'Axis': list(Entry.Axis)}
                 for Entry in Rams],
        'Muzzle': {'Link': 'Recoil', 'Point': [MuzzleStation, BoreLane, BoreHeight], 'Axis': list(Forward)},
        'Eject': {'Link': 'Aim', 'Point': [1.620, BoreLane - 0.230, BoreHeight + 0.050], 'Axis': [0.2, -1.0, 0.5]},
        'Shots': {'Fire': [0.40], 'Assault': [4.00, 6.60]},
        'Footfalls': {'Walk': [{'Link': 'LeftAnkle', 'Time': 0.0}, {'Link': 'RightAnkle', 'Time': 0.5 * WalkPeriod}]},
        'Feet': {'Left': 'LeftAnkle', 'Right': 'RightAnkle'},
    }
    Kit.Note('The legs are a pantograph: the metatarsal stays parallel to the thigh, so the solver is two '
             'bones and the knee always folds forward. Planted feet slide back under the body at %.3f m/s '
             'during the Walk clip; move the ground at that speed and nothing skates.' % GroundSpeed)
    Kit.Note('Both fists close on cylindrical handles whose axes are the arm-plane normals. Roll, shoulder and '
             'elbow put each fist on its grip and a two-axis wrist keeps its bar on the handle; all five are '
             'solved against the gun every frame.')
    Kit.Note('Every ram is two links aimed at each other; the rod slides in its barrel as the joint works.')
    return Kit
