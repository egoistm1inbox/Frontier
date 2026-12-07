"""Regression coverage for the replacement cargo catalogue and conceptual site modules."""
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from BuildStudioKit import KitCatalogue
from InspectKit import InspectPart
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


if __name__ == '__main__':
    unittest.main()
