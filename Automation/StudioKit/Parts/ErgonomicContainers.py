"""Three original ergonomic modular container concepts. These are not certified freight containers."""
from Assembly import Part, RoundedRectangle
from Geometry import FloorFrame, FrameAt
from Parts.Common import Beam, Outline
from Parts.ContainerEngineering import CornerCasting

L,W,H=6.058,2.438,2.896
FRONT=-W/2


def Core(kit, colour):
    for z in (.059,H-.059):
        for x in (-L/2+.089,L/2-.089):
            for y in (-W/2+.081,W/2-.081):
                CornerCasting(kit,'Frame.Corner%d' % len(kit.Solids),'WeatheredSteel',(x,y,z))
    kit.Block('Frame.Floor','CameraShell',FloorFrame((0,0,.045)),L-.16,W-.16,.135,Round=.008)
    kit.Block('Frame.Deck','Plywood',FloorFrame((0,0,.17)),L-.19,W-.19,.028,Round=.004)
    kit.Block('Frame.Roof',colour,FloorFrame((0,0,H-.10)),L-.13,W-.13,.084,Round=.010)
    kit.Block('Frame.Back',colour,FloorFrame((0,W/2-.065,.18)),L-.18,.06,H-.28,Round=.006)
    for sign in (-1,1):
        kit.Block('Frame.End%d' % sign,colour,FloorFrame((sign*(L/2-.075),0,.18)),.06,W-.16,H-.28,Round=.008)
        for sy in (-1,1):
            kit.Block('Frame.Post%d%d' % (sign,sy),'CameraShell',
                      FloorFrame((sign*(L/2-.11),sy*(W/2-.055),.10)),.10,.10,H-.20,Round=.010)
    for sy in (-1,1):
        kit.Block('Frame.Rail%d' % sy,'CameraShell',FloorFrame((0,sy*(W/2-.052),H-.13)),L-.20,.09,.08,Round=.008)
    kit.Weld('Frame.*','Facade.*','Ramp.*','Awning.*','Counter.*')


def Panel(kit,name,x,width,z,height,colour):
    kit.Block('Facade.'+name,colour,FloorFrame((x,FRONT+.04,z)),width,.08,height,Round=.004)


def OpeningFrame(kit,name,x,width,z,height):
    plane=FrameAt((x,FRONT+.045,z+height/2),(0,-1,0),(1,0,0))
    kit.Profile(name,'CameraShell',plane,RoundedRectangle(width,height,.012),.08,
                Inner=RoundedRectangle(width-.08,height-.08,.006),ArcSegments=4)


def Glazing(kit,name,x,width,z,height):
    OpeningFrame(kit,name+'.Frame',x,width,z,height)
    kit.Block(name+'.Glass','ContainerGlazing',FloorFrame((x,FRONT-.020,z+.0405)),width-.081,.008,height-.081,Round=.004)
    kit.Block(name+'.Mullion','CameraShell',FloorFrame((x,FRONT-.027,z+.042)),.024,.013,height-.084,Round=.002)
    kit.Weld(name+'.Frame', name+'.Glass', name+'.Mullion')


def Door(kit,x,colour):
    OpeningFrame(kit,'Door.Frame',x,1.00,.18,2.16)
    kit.Block('Door.Leaf',colour,FloorFrame((x,FRONT-.020,.221)),.919,.014,2.078,Round=.008)
    kit.Block('Door.Handle','SatinAluminium',FloorFrame((x+.30,FRONT-.033,1.04)),.16,.025,.025,Round=.009)
    kit.Cylinder('Door.Lock','SatinAluminium',FrameAt((x+.28,FRONT-.027,.99),(0,-1,0)),.015,.012,Segments=16)
    kit.Weld('Door.Frame','Door.Leaf')


def Ramp(kit,x):
    # 1:12.8 slope from the 180 mm deck, 1.1 m clear width; conceptual, not an accessibility certification.
    plane=FrameAt((x-.55,FRONT+.01,0),(1,0,0),(0,1,0))
    kit.Profile('Ramp.Slope','GalvanisedSteel',plane,Outline([(0,0),(-2.32,0),(0,.18)]),1.10)
    for side in (-1,1):
        Beam(kit,'Ramp.Edge%d' % side,'CameraShell',(x+side*.53,FRONT-2.30,.015),
             (0,.997,.077),2.30,.025,.025,Round=.003)


def BuildStudioOfficeContainer():
    kit=Part('StudioOfficeContainer','Minimal Daylight Studio Office Module',
             'Modular office · broad glazed window · recessed entry · low-slope access ramp · canopy',
             'Original container-based site office concept with daylight and a low-slope approach; not ISO certified.')
    Core(kit,'ContainerIvory')
    Panel(kit,'Bottom',-.75,3.95,.18,.70,'ContainerIvory')
    Panel(kit,'Top',-.75,3.95,2.31,.47,'ContainerIvory')
    Panel(kit,'Left',-2.72,.35,.88,1.43,'ContainerIvory')
    Panel(kit,'Mid',1.15,.28,.18,2.60,'ContainerIvory')
    Panel(kit,'Right',2.64,.64,.18,2.60,'ContainerIvory')
    Glazing(kit,'OfficeWindow',-.90,3.15,.88,1.43)
    Door(kit,1.80,'ContainerIvory')
    Ramp(kit,1.80)
    kit.Block('Awning.Canopy','CameraShell',FloorFrame((0,FRONT-.25,2.42)),5.2,.60,.06,Round=.012)
    for x in (-2.1,1.05):
        Beam(kit,'Awning.Bracket%s' % x,'CameraShell',(x,FRONT+.01,2.20),(0,-.78,.63),.45,.035,.035,Round=.004)
    kit.Note('A conceptual site office, not a shipping-certified container; ramp dimensions are illustrative.')
    return kit


def BuildWorkshopContainer():
    kit=Part('WorkshopServiceContainer','Minimal Set Workshop Container',
             'Flush wide service bay · task lighting · reachable controls · low-slope loading ramp',
             'Compact modular set workshop with a wide access bay and side entry. Conceptual and not ISO certified.')
    Core(kit,'ContainerSlate')
    Panel(kit,'Left',-2.78,.24,.18,2.60,'ContainerSlate')
    Panel(kit,'Top',-.82,3.85,2.38,.40,'ContainerSlate')
    Panel(kit,'Mid',1.15,.28,.18,2.60,'ContainerSlate')
    Panel(kit,'Right',2.64,.64,.18,2.60,'ContainerSlate')
    OpeningFrame(kit,'Workshop.DoorFrame',-.82,3.60,.18,2.20)
    kit.Block('Workshop.BayDoor','PowderCoatGrey',FloorFrame((-.82,FRONT-.020,.221)),3.519,.012,2.118,Round=.008)
    for i in range(8):
        kit.Block('Workshop.DoorSeam%d' % i,'CameraShell',FloorFrame((-.82,FRONT-.027,.40+i*.23)),3.40,.006,.008,Round=.002)
    kit.Weld('Workshop.DoorFrame','Workshop.BayDoor','Workshop.DoorSeam*')
    Door(kit,1.80,'ContainerSlate')
    Ramp(kit,1.80)
    kit.Block('Workshop.Lamp','OpalDiffuser',FloorFrame((-.82,FRONT-.016,2.48)),3.25,.03,.04,Round=.008)
    kit.Block('Workshop.Controls','CameraShell',FloorFrame((1.14,FRONT-.019,1.03)),.14,.035,.22,Round=.008)
    kit.Cylinder('Workshop.ControlButton','SignalRed',FrameAt((1.14,FRONT-.0365,1.14),(0,-1,0)),.023,.010,Segments=20)
    kit.Note('Conceptual workshop facade. Loading bay is shown closed; the side entry and ramp are modeled as static scene geometry.')
    return kit


def BuildMarketKioskContainer():
    kit=Part('MarketKioskContainer','Minimal Service Kiosk Container',
             'Open service hatch · shaded counter · accessible side entry · warm timber accents',
             'Original container-based service kiosk with open window, counter and shaded working area.')
    Core(kit,'ContainerIvory')
    Panel(kit,'Bottom',-.90,3.70,.18,.80,'ContainerIvory')
    Panel(kit,'Top',-.90,3.70,2.20,.58,'ContainerIvory')
    Panel(kit,'Left',-2.72,.35,.98,1.22,'ContainerIvory')
    Panel(kit,'Mid',1.10,.40,.18,2.60,'ContainerIvory')
    Panel(kit,'Right',2.64,.64,.18,2.60,'ContainerIvory')
    # A real opening: a serving counter and shelf are visible through the missing wall section.
    kit.Block('Counter.Worktop','WalnutTimber',FloorFrame((-.90,FRONT-.12,.94)),3.64,.65,.055,Round=.012)
    kit.Block('Counter.InnerShelf','WalnutTimber',FloorFrame((-.90,W/2-.245,1.50)),3.2,.30,.045,Round=.008)
    for xx in (-2.2, .4):
        kit.Block('Counter.Support%s' % xx, 'WalnutTimber', FloorFrame((xx,W/2-.135,1.37)), .08,.08,.13, Round=.004)
    Door(kit,1.80,'ContainerIvory')
    Ramp(kit,1.80)
    kit.Block('Awning.OpenHatch','ContainerSlate',FloorFrame((-.90,FRONT-.45,2.26)),3.75,1.0,.055,Round=.012)
    for x in (-2.48,.68):
        Beam(kit,'Awning.Stay%s' % x,'SatinAluminium',(x,FRONT+.02,2.05),(0,-.82,.57),.55,.018,.018,Round=.003)
    kit.Note('Service hatch is shown open in its rest pose. Conceptual site module, not a certified cargo container.')
    return kit


ErgonomicContainerBuilders=(BuildStudioOfficeContainer,BuildWorkshopContainer,BuildMarketKioskContainer)
