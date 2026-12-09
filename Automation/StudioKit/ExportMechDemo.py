#==========================================================================================================================================
#                                                         EXPORTMECHDEMO.PY
#==========================================================================================================================================
# 🧩 Write the rig sidecar the WebGL demo in levels/titan/ plays: links, every baked clip, and the live constraints
#    (fists on the gun, rams aimed at each other) plus effect cues — all converted to the GLB's Y-up axes.
#
#    python3 Automation/StudioKit/BuildStudioKit.py --only TitanWalker      # .solidarc + .glb + manifest
#    python3 Automation/StudioKit/ExportMechDemo.py                        # levels/titan/TitanWalker.rig.json

import json
import sys
from pathlib import Path

ToolRoot = Path(__file__).resolve().parent
RepositoryRoot = ToolRoot.parents[1]
sys.path.insert(0, str(ToolRoot))

from Parts.TitanWalker import BuildTitanWalker                                               # noqa: E402


def YUp(Point):
    return [round(Point[0], 6), round(Point[2], 6), round(-Point[1], 6)]


def Main():
    Kit = BuildTitanWalker()
    Rig = Kit.DemoRig
    Links = [{'Name': Entry.Name, 'Parent': Entry.Parent, 'Kind': Entry.Kind, 'Origin': YUp(Entry.Origin),
              'Axis': YUp(Entry.Axis), 'Limits': list(Entry.Limits)} for Entry in Kit.Links]
    Clips = []
    for Motion in Kit.Clips:
        #-- keys are authored at irregular times with smoothstep easing; resample on a uniform grid through the
        #   kit's own Value() so the player only lerps (30 Hz keeps the 2.4 s walk's contact poses sharp)
        Rate = 30
        Count = int(round(Motion.Duration * Rate))
        Clips.append({'Name': Motion.Name, 'Duration': Motion.Duration, 'Loop': Motion.Loop, 'Note': Motion.Note,
                      'Rate': Rate,
                      'Tracks': {Name: [round(Motion.Value(Name, min(Index / Rate, Motion.Duration - 1e-9) if Motion.Loop and Index == Count else Index / Rate), 4)
                                        for Index in range(Count + 1)] for Name in Motion.Tracks}})
    Sidecar = {
        'Name': Kit.Name, 'Title': Kit.Title, 'Description': Kit.Description,
        'Model': '../../Content/Geometry/StudioKit/%s.glb' % Kit.Name,
        'Document': 'Content/SolidArc/StudioKit/%s.solidarc' % Kit.Name,
        'Bodies': len(Kit.Solids), 'GroundSpeed': Rig['GroundSpeed'], 'WalkClip': Rig['WalkClip'],
        'Links': Links, 'Clips': Clips,
        'Arms': [{'Chain': Arm['Chain'], 'Grip': YUp(Arm['Grip']), 'Bar': YUp(Arm['Bar']), 'Gun': Arm['Gun']}
                 for Arm in Rig['Arms']],
        'Rams': [{'Barrel': Ram['Barrel'], 'Rod': Ram['Rod'], 'BarrelParent': Ram['BarrelParent'],
                  'RodParent': Ram['RodParent'], 'BarrelEye': YUp(Ram['BarrelEye']), 'RodEye': YUp(Ram['RodEye']),
                  'Axis': YUp(Ram['Axis'])} for Ram in Rig['Rams']],
        'Muzzle': {'Link': Rig['Muzzle']['Link'], 'Point': YUp(Rig['Muzzle']['Point']), 'Axis': YUp(Rig['Muzzle']['Axis'])},
        'Eject': {'Link': Rig['Eject']['Link'], 'Point': YUp(Rig['Eject']['Point']), 'Axis': YUp(Rig['Eject']['Axis'])},
        'Shots': Rig['Shots'], 'Footfalls': Rig['Footfalls'], 'Feet': Rig['Feet'],
        'Report': Kit.RigReport,
    }
    Target = RepositoryRoot / 'levels' / 'titan' / ('%s.rig.json' % Kit.Name)
    Target.parent.mkdir(parents=True, exist_ok=True)
    Target.write_text(json.dumps(Sidecar, separators=(',', ':')), encoding='utf-8')
    print('Rig sidecar → %s (%.0f KB, %d links, %d clips)' % (Target.relative_to(RepositoryRoot),
                                                             Target.stat().st_size / 1024.0, len(Links), len(Clips)))


if __name__ == '__main__':
    Main()
