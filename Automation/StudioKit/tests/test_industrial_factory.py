"""Regression checks for the factory stairs' actual rail junctions and unobstructed landings."""
import math
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from Parts.IndustrialFactory import (IndustrialFactoryBuilders, BuildMezzanineIndustrialStair,
    BuildSwitchbackIndustrialStair, BuildIndustrialPipeCrossover, BuildIndustrialFactoryBay)
from InspectKit import InspectPart, NearContact
from BuildStudioKit import KitCatalogue


class IndustrialFactoryTests(unittest.TestCase):
    def test_catalogue(self):
        self.assertEqual({b().Name for b in IndustrialFactoryBuilders},
                         {b().Name for d,b in KitCatalogue if d == 'Industrial'})

    def test_rail_posts_reach_structure_and_rails(self):
        cases = ((BuildMezzanineIndustrialStair, ('Flight',)),
                 (BuildSwitchbackIndustrialStair, ('Lower','Upper')),
                 (BuildIndustrialPipeCrossover, ('LeftFlight','RightFlight')),
                 (BuildIndustrialFactoryBay, ('BayFlight',)))
        for build, flights in cases:
            kit=build()
            records={s.Caption:s for s in kit.Solids}
            probes={p.Caption:p for p in InspectPart(kit)['Probes']}
            all_posts=[]
            for name,record in records.items():
                if '.Post' in name and ('.Rail' in name or '.Guard' in name):
                    x,y,z=record.Frame.Origin
                    h=record.Height
                    for ox,oy,lo,hi,other in all_posts:
                        if math.hypot(ox-x,oy-y)<.002 and min(hi,z+h)-max(lo,z)>.02:
                            self.fail('%s: duplicate overlapping posts %s and %s' % (kit.Name,name,other))
                    all_posts.append((x,y,z,z+h,name))
            for tag in flights:
                for side in (-1,1):
                    line=records['%s.Rail%d.Handrail'%(tag,side)].Points
                    mid=records['%s.Rail%d.Midrail'%(tag,side)].Points
                    for j in range(4):
                        name='%s.Rail%d.Post%d'%(tag,side,j)
                        p=records[name]
                        x,y,z=p.Frame.Origin
                        def rail_at_x(points):
                            for a,b in zip(points,points[1:]):
                                if min(a[0],b[0])-1e-8 <= x <= max(a[0],b[0])+1e-8 and abs(a[0]-b[0])>1e-8:
                                    return a[2]+(b[2]-a[2])*(x-a[0])/(b[0]-a[0])
                            self.fail('missing rail span '+name)
                        self.assertAlmostEqual(z+p.Height,rail_at_x(line),delta=.001,msg=name)
                        self.assertLess(z,rail_at_x(mid),name)
                        self.assertGreater(z+p.Height,rail_at_x(mid),name)
                        support=('%s.Stringer%d'%(tag,side))
                        if j < 3:
                            self.assertTrue(NearContact(probes[name],probes[support],.020),name)
                        else:
                            # The head post lands on the landing rim, not in space or below a stringer.
                            self.assertTrue(any('RimX' in key and NearContact(probes[name],v,.020)
                                                for key,v in probes.items()),name)
                    self.assertAlmostEqual(line[-1][2], mid[-1][2]+.53, places=6)
            # On the upper switchback flight both rails start at the turn landing's guard heights.
            if kit.Name == 'SwitchbackIndustrialStair':
                for side in (-1,1):
                    self.assertAlmostEqual(records['Upper.Rail%d.Handrail'%side].Points[0][2],1.48+1.06)
                    self.assertAlmostEqual(records['Upper.Rail%d.Midrail'%side].Points[0][2],1.48+.53)

    def test_open_landing_entrances(self):
        for build, mouths in ((BuildMezzanineIndustrialStair,[('Landing',2.43)]),
                              (BuildSwitchbackIndustrialStair,[('TurnLanding',1.82),('TopLanding',0)]),
                              (BuildIndustrialPipeCrossover,[('Bridge',-.59),('Bridge',.59)])):
            kit=build()
            for prefix,x in mouths:
                for s in kit.Solids:
                    if s.Caption.startswith(prefix+'.Guard') and s.Caption.endswith(('.Top','.Mid')):
                        a,b=s.Points
                        # No guard runs across the landing edge through either flight mouth.
                        self.assertFalse(abs(a[0]-x)<.001 and abs(b[0]-x)<.001,
                                         (kit.Name,prefix,s.Caption))

    def test_individual_stair_and_pipe_structure(self):
        for build in (BuildMezzanineIndustrialStair,BuildSwitchbackIndustrialStair,*IndustrialFactoryBuilders[3:5]):
            kit=build(); result=InspectPart(kit)
            self.assertEqual(len(result['Islands']),1,kit.Name)
            for key in ('Floating','Buried','Interpenetrating','Grazing'):
                self.assertEqual(result[key],[],(kit.Name,key))

    def test_compound_models_have_only_expected_separate_assemblies(self):
        for build, islands in ((BuildIndustrialPipeCrossover,2),(BuildIndustrialFactoryBay,3)):
            kit=build(); result=InspectPart(kit)
            self.assertEqual(len(result['Islands']),islands,kit.Name)
            for key in ('Floating','Buried','Interpenetrating','Grazing'):
                self.assertEqual(result[key],[],(kit.Name,key))


if __name__ == '__main__':
    unittest.main()
