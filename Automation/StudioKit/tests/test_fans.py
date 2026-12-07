"""Test fan parts as separate geometry, including the swept rotor, without welding away faults."""
import math
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from Parts.SetFans import SetFanBuilders
from InspectKit import SolidProbe, PosedRecord, BoxesOverlap, Crossing


class FanTests(unittest.TestCase):
    def test_constant_speed_and_loop_continuity(self):
        for build in SetFanBuilders:
            kit=build(); clip=kit.Clips[0]
            self.assertEqual(clip.Record()['Interpolation'],'Linear')
            self.assertEqual(kit.LinkOf('Rotor').Axis,(0.0,1.0,0.0))
            for start in (0,.107,.499,.901,1.477,1.995):
                elapsed=.01
                delta=(clip.Value('Rotor',start+elapsed)-clip.Value('Rotor',start)) % 360
                self.assertAlmostEqual(delta,1080*elapsed,places=6,msg=(kit.Name,start))
            for blade in (s for s in kit.Solids if s.Caption.startswith('Rotor.Blade')):
                self.assertTrue(blade.MatchVertices,blade.Caption)
                self.assertEqual(len(blade.Sections),12)
                self.assertTrue(all(len(loop)==10 for loop,_ in blade.Sections))
                # The root fits the flat facet of the 40-sided hub, rather than
                # being buried in it or merely touching it at an arbitrary corner.
                hub=.24 * next(s for s in kit.Solids if s.Caption=='Case.Shell').Radius
                self.assertAlmostEqual(blade.Sections[0][1],hub*math.cos(math.pi/40))

    def test_mounts_have_continuous_feet_and_fixings(self):
        floor=SetFanBuilders[1](); large=SetFanBuilders[2]()
        records={s.Caption:s for s in floor.Solids}
        for sx in (-1,1):
            for sy in (-1,1):
                tag='Leg%d%d'%(sx,sy)
                saddle=SolidProbe(records[tag+'.Saddle'],0)
                tube=SolidProbe(records[tag+'.Tube'],1)
                boot=SolidProbe(records[tag+'.Boot'],2)
                self.assertAlmostEqual(saddle.Low[2],tube.High[2])
                self.assertAlmostEqual(tube.Low[2],boot.High[2])
                self.assertAlmostEqual(boot.Low[2],0)
                self.assertIn(tag+'.Bolt%d0'%sy,records)
                self.assertIn(tag+'.Bolt%d1'%sy,records)
        records={s.Caption:s for s in large.Solids}
        for sx in (-1,1):
            plate=SolidProbe(records['Stand.FootPlate%d'%sx],0)
            arm=SolidProbe(records['Stand.Arm%d'%sx],1)
            saddle=SolidProbe(records['Stand.Mount%d.Saddle'%sx],2)
            self.assertAlmostEqual(plate.High[2],arm.Low[2])
            self.assertAlmostEqual(arm.High[2],saddle.Low[2])
            self.assertEqual(len([n for n in records if n.startswith('Stand.FootBolt%d'%sx)]),4)
            self.assertEqual(len([n for n in records if n.startswith('Stand.Mount%d.Bolt'%sx)]),4)

    def test_discrete_parts_do_not_intersect(self):
        for build in SetFanBuilders:
            kit=build()
            # A broad weld declaration must not be allowed to hide clashing individual bodies.
            self.assertFalse(kit.WeldGroups,kit.Name)
            probes=[SolidProbe(record,index) for index,record in enumerate(kit.Solids)]
            for i,a in enumerate(probes):
                for b in probes[i+1:]:
                    if BoxesOverlap(a,b):
                        inside_a,inside_b=Crossing(a,b)
                        self.assertFalse(inside_a>=2 and inside_b>=2,
                                         (kit.Name,a.Caption,b.Caption,inside_a,inside_b))

    def test_rotor_stays_clear_through_revolution(self):
        for build in SetFanBuilders:
            kit=build(); clip=kit.Clips[0]
            static=[SolidProbe(s,i) for i,s in enumerate(kit.Solids) if s.Link is None]
            moving=[s for s in kit.Solids if s.Link=='Rotor']
            self.assertTrue(moving,kit.Name)
            self.assertTrue(any(s.Caption.startswith('Rotor.Blade') for s in moving))
            self.assertFalse(any(s.Caption.startswith(('FrontGuard','RearGuard','Motor.Case')) for s in moving))
            for t in [0,.125,.25,.375,.625,.875,1.125,1.375,1.625,1.875]:
                transform=kit.Pose(clip,t)['Rotor']
                for i,record in enumerate(moving):
                    a=SolidProbe(PosedRecord(record,transform),i)
                    for b in static:
                        if BoxesOverlap(a,b):
                            first,second=Crossing(a,b)
                            self.assertFalse(first>=2 and second>=2,
                                             (kit.Name,t,a.Caption,b.Caption,first,second))
            # Axial and radial envelopes are invariant during rotation: these bound the space between
            # the front and rear grille planes, the duct bore, and the fixed motor/struts.
            case=next(p for p in static if p.Caption=='Case.Shell')
            motor=next(p for p in static if p.Caption=='Motor.Case')
            centre=kit.LinkOf('Rotor').Origin[2]
            blades=[SolidProbe(s,i) for i,s in enumerate(moving) if s.Caption.startswith('Rotor.Blade')]
            radius=max(math.hypot(x,z-centre) for blade in blades for x,y,z in blade.Positions)
            duct=next(s for s in kit.Solids if s.Caption=='Case.Shell')
            self.assertLess(radius,duct.Inner-.003,kit.Name)
            for blade in blades:
                self.assertGreater(blade.Low[1],case.Low[1]+.02,kit.Name)
                self.assertLess(blade.High[1],case.High[1]-.02,kit.Name)
                self.assertLess(blade.High[1],motor.Low[1]-.02,kit.Name)
            shaft=next(s for s in kit.Solids if s.Caption=='Rotor.Shaft')
            motor_solid=next(s for s in kit.Solids if s.Caption=='Motor.Case')
            self.assertGreater(motor_solid.Inner,shaft.Radius,kit.Name)
            for tag in ('FrontGuard.Spoke','RearGuard.Spoke'):
                pattern=next(s for s in kit.Solids if s.Caption==tag)
                self.assertGreaterEqual(pattern.Count,48)


if __name__=='__main__':
    unittest.main()
