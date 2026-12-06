"""Check the actual rigged display pixels, not just the schedule metadata."""
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from Parts.TrafficSignals import TrafficSignalBuilders, PHASES, DIGITS
from Parts.SetFans import SetFanBuilders
from BuildStudioKit import KitCatalogue

class SetPropTests(unittest.TestCase):
    def test_signal_cycle(self):
        for build in TrafficSignalBuilders:
            kit = build()
            clip = kit.Clips[0]
            for second, (state, count) in enumerate(PHASES):
                time = second + .5
                def shown(link):
                    solid = next(s for s in kit.Solids if s.Link == link)
                    return solid.Frame.Origin[1] + clip.Value(link, time) < -.075
                for tag, expected in [('Red','STOP'), ('Green','GO'), ('Amber','WAIT')]:
                    self.assertEqual(shown('Lamp'+tag), state == expected, (kit.Name, second, tag))
                for word in ['STOP','GO','WAIT']:
                    self.assertEqual(shown('Text'+word), state == word, (kit.Name, second, word))
                for segment in 'abcdefg':
                    self.assertEqual(shown('Digit'+segment), segment in DIGITS[str(count)],
                                     (kit.Name, second, segment))
            self.assertEqual(clip.Value('LampRed', 0), clip.Value('LampRed', 12))
    def test_fans_and_removed_catalogue(self):
        self.assertEqual(len(SetFanBuilders), 3)
        self.assertFalse(any(dept == 'Airlocks' for dept, _ in KitCatalogue))
        for build in SetFanBuilders:
            kit = build()
            self.assertEqual(kit.Clips[0].Value('Rotor', .5), 90)
            self.assertEqual(kit.Clips[0].Value('Rotor', 1.5), 270)
            self.assertFalse(kit.CheckRig())

if __name__ == '__main__':
    unittest.main()
