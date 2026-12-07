"""Regression coverage for the replacement cargo catalogue and conceptual site modules."""
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from BuildStudioKit import KitCatalogue
from InspectKit import InspectPart, InspectPose, SolidProbe, PointInside
from Parts.ContainerRedesign import (BuildIso20Freight, BuildIso40HighCubeFreight,
                                     BuildIso20Refrigerated, BuildIso10SecureStore)
from Parts.ErgonomicContainers import ErgonomicContainerBuilders


class ContainerTests(unittest.TestCase):
    def test_catalogue_and_realistic_hardware(self):
        builds = (BuildIso20Freight, BuildIso40HighCubeFreight,
                  BuildIso20Refrigerated, BuildIso10SecureStore)
        cargo = [build().Name for dept, build in KitCatalogue if dept == 'Cargo']
        self.assertEqual(set(cargo), {b().Name for b in (*builds, *ErgonomicContainerBuilders)})
        for build in builds:
            kit = build()
            captions = {solid.Caption for solid in kit.Solids}
            for leaf in (1, 2):
                for hinge in range(1, 5):
                    self.assertIn('Leaf%d.Hinge%d' % (leaf, hinge), captions)
                for bar in (1, 2):
                    self.assertIn('Leaf%d.Bar%d' % (leaf, bar), captions)
            self.assertTrue(any(c.startswith('Mark.Brand') for c in captions))
        self.assertEqual(len(ErgonomicContainerBuilders), 3)

    def test_static_assembly_and_access_details(self):
        for build in (BuildIso20Freight, BuildIso40HighCubeFreight, BuildIso20Refrigerated,
                      BuildIso10SecureStore, *ErgonomicContainerBuilders):
            kit = build()
            result = InspectPart(kit)
            self.assertEqual(len(result['Islands']), 1, kit.Name)
            for key in ('Floating', 'Buried', 'Interpenetrating', 'Grazing'):
                self.assertEqual(result[key], [], (kit.Name, key))
            if build in ErgonomicContainerBuilders:
                names = {s.Caption for s in kit.Solids}
                self.assertIn('Ramp.Slope', names)
                self.assertIn('Door.Leaf', names)

    def test_freight_perimeter_rails_and_casting_ports(self):
        models = ((BuildIso20Freight,6.058,2.591,True),
                  (BuildIso40HighCubeFreight,12.192,2.896,False),
                  (BuildIso20Refrigerated,6.058,2.591,True),
                  (BuildIso10SecureStore,2.991,2.591,False))
        for build,length,height,pockets in models:
            kit=build()
            records={s.Caption:s for s in kit.Solids}
            for i in range(1,9):
                for face in ('Top','Bottom','Long-1','Long1','End-1','End1'):
                    self.assertIn('Shell.Casting%d.%s'%(i,face),records)
            probes=[SolidProbe(s,i) for i,s in enumerate(kit.Solids)
                    if s.Caption.startswith(('Shell.RailLow1','Shell.PocketLip','Shell.RailTop1'))]
            for x in (-.40*length,-1.04,.113,1.04,.40*length):
                for z in (.015,height-.020):
                    self.assertTrue(any(PointInside(p,(x,-1.188,z)) for p in probes), (kit.Name,x,z))
            if pockets:
                # The actual fork opening remains a hole above the closed lower lip.
                self.assertFalse(any(PointInside(p,(-1.04,-1.188,.09)) for p in probes),kit.Name)

    def test_site_module_corners_and_perimeter(self):
        for build in ErgonomicContainerBuilders:
            kit=build()
            records={s.Caption:s for s in kit.Solids}
            self.assertEqual(len([n for n in records if n.startswith('Frame.Corner') and n.endswith('.Top')]),8)
            for side in (-1,1):
                low=SolidProbe(records['Frame.LowSide%d'%side],0)
                top=SolidProbe(records['Frame.TopSide%d'%side],1)
                for x in (-2.5,-1.0,.3,1.0,2.5):
                    self.assertTrue(PointInside(low,(x,side*1.185,.05)),(kit.Name,side,x))
                    self.assertTrue(PointInside(top,(x,side*1.185,2.85)),(kit.Name,side,x))

    def test_all_doors_animated_and_components_attached(self):
        for build in (BuildIso20Freight, BuildIso40HighCubeFreight, BuildIso20Refrigerated,
                      BuildIso10SecureStore, *ErgonomicContainerBuilders):
            kit=build()
            self.assertFalse(kit.CheckRig(),kit.Name)
            clip=next(c for c in kit.Clips if c.Name=='Door cycle')
            self.assertTrue(clip.Tracks,kit.Name)
            for name in clip.Tracks:
                self.assertAlmostEqual(clip.Value(name,0),0,msg=(kit.Name,name))
                self.assertNotEqual(clip.Value(name,5.5),0,(kit.Name,name))
                self.assertAlmostEqual(clip.Value(name,12),0,msg=(kit.Name,name))
                self.assertTrue(any(s.Link==name for s in kit.Solids),(kit.Name,name))
            if kit.Name.startswith('Iso'):
                for s in kit.Solids:
                    if s.Caption.startswith('Leaf1.'): self.assertEqual(s.Link,'DoorLeft',s.Caption)
                    if s.Caption.startswith('Leaf2.'): self.assertEqual(s.Link,'DoorRight',s.Caption)
                    if s.Caption.startswith(('Shell.Pin','Shell.Blade','Shell.Keeper')):
                        self.assertIsNone(s.Link,s.Caption)
            else:
                self.assertEqual(next(s for s in kit.Solids if s.Caption=='Door.Leaf').Link,'EntryDoor')
                self.assertIsNone(next(s for s in kit.Solids if s.Caption=='Door.Frame').Link)
            # The open pose remains an assembled mechanism, not just a clear rest pose.
            report=InspectPose(kit,clip,5.5)
            self.assertEqual(len(report['Islands']),1,kit.Name)
            for key in ('Floating','Buried','Interpenetrating','Grazing'):
                self.assertEqual(report[key],[],(kit.Name,key))


if __name__ == '__main__':
    unittest.main()
