import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const Root = path.resolve('../..');
const Manifest = JSON.parse(fs.readFileSync(path.join(Root, 'Content/Geometry/StudioKit/StudioKitManifest.json')));
const Loader = new GLTFLoader();
let Faults = 0;

//------------------------------------------------------------------------------------------------------------------------
// 📝 The clip replay the viewer does, run here against the published GLB. The build swept every clip to
//    work out the extent and the floor clearance it advertises; if the browser turns the same nodes by the
//    same keyframes it has to land inside that envelope. This is the one check that ties the three
//    representations — document, manifest and mesh — to the same motion.

function TrackValue(Keys, Time, Interpolation) {
  if (!Keys || !Keys.length) return 0;
  if (Time <= Keys[0][0]) return Keys[0][1];
  for (let I = 1; I < Keys.length; I++) {
    if (Time <= Keys[I][0]) {
      const [Was, From] = Keys[I - 1];
      const [Now, To] = Keys[I];
      const Span = Now - Was;
      if (Span <= 0) return To;
      const Fraction = (Time - Was) / Span;
      const Smooth = Interpolation === 'Linear' ? Fraction : Fraction * Fraction * (3 - 2 * Fraction);
      return From + (To - From) * Smooth;
    }
  }
  return Keys[Keys.length - 1][1];
}

function CollectLinks(Root) {
  const Found = new Map();
  Root.traverse((Node) => {
    const Tag = Node.userData && Node.userData.Link;
    if (!Tag) return;
    const Axis = Node.userData.Axis || [0, 1, 0];
    // Remember the rest translation on the node itself: a part that is put away mid-clip and brought back
    // would otherwise have its posed position read as the pose it rests in, and slide further every visit.
    Node.userData.Rest = Node.userData.Rest || Node.position.toArray();
    Found.set(Tag, {
      Node,
      Rest: new THREE.Vector3().fromArray(Node.userData.Rest),
      Axis: new THREE.Vector3(Axis[0], Axis[1], Axis[2]).normalize(),
      Kind: Node.userData.Kind || 'Revolute',
    });
  });
  return Found;
}

function ApplyPose(Links, Clip, Time) {
  for (const [Name, Link] of Links) {
    const Value = Clip ? TrackValue(Clip.Tracks[Name], Time, (Clip.TrackInterpolations || {})[Name] || Clip.Interpolation) : 0;
    if (Link.Kind === 'Prismatic') {
      Link.Node.position.copy(Link.Rest).addScaledVector(Link.Axis, Value);
      Link.Node.quaternion.identity();
    } else {
      Link.Node.position.copy(Link.Rest);
      Link.Node.quaternion.setFromAxisAngle(Link.Axis, (Value * Math.PI) / 180);
    }
  }
}

function CheckClips(Entry, Root, Report) {
  const Links = CollectLinks(Root);
  if (!Links.size) return;
  const Near = Entry.Minimum;
  const Far = Entry.Maximum;
  for (const Clip of Entry.Clips || []) {
    const Samples = ['ShipToShoreContainerCrane', 'RailYardContainerGantry', 'RubberTyredContainerGantry',
                     'MobileHarbourContainerCrane', 'RailPortalHarbourCrane'].includes(Entry.Name) ? 48 : 5;
    for (let Step = 0; Step < Samples; Step++) {
      const Time = (Clip.Duration * Step) / Samples;
      ApplyPose(Links, Clip, Time);
      Root.updateMatrixWorld(true);
      const Box = new THREE.Box3().setFromObject(Root, true);     // precise: per-vertex, not AABB corners
      // GLB is Y-up: x -> x, y -> z(up), z -> -y.
      const Low = [Box.min.x, -Box.max.z, Box.min.y];
      const High = [Box.max.x, -Box.min.z, Box.max.y];
      const Where = Clip.Name + '@' + Time.toFixed(1) + 's';
      for (let A = 0; A < 3; A++) {
        if (Low[A] < Near[A] - 0.0015 || High[A] > Far[A] + 0.0015) {
          Report.push(Where + ' leaves the swept extent on axis ' + A + ' by ' +
                      (Math.max(Near[A] - Low[A], High[A] - Far[A]) * 1000).toFixed(2) + ' mm');
        }
      }
      if (Low[2] < (Entry.Hover || 0) - 0.0015) Report.push(Where + ' drives through the floor');
    }
  }
  ApplyPose(Links, null, 0);
  Root.updateMatrixWorld(true);
}

console.log('%s %s %s %s %s %s', 'PART'.padEnd(20), 'MESHES'.padStart(7), 'MATS'.padStart(5),
            'TRIS'.padStart(8), 'SIZE (mm, Y-up)'.padStart(22), 'VERDICT');
console.log('-'.repeat(86));

// Containers, fans and port cranes publish standard glTF animation as well as the viewer rig.
function CheckBakedMotion(Entry, Gltf, Report) {
  const Fans = ['PedestalSetFan', 'FloorTurboFan', 'LargeDrumSetFan'];
  const PortCranes = ['ShipToShoreContainerCrane', 'RailYardContainerGantry', 'RubberTyredContainerGantry',
                      'MobileHarbourContainerCrane', 'RailPortalHarbourCrane'];
  const ClipName = Entry.Department === 'Cargo' ? 'Door cycle' : Fans.includes(Entry.Name) ? 'Fan running' :
                   PortCranes.includes(Entry.Name) ? Entry.Clips[0].Name : null;
  if (!ClipName) return;
  const Clip = Gltf.animations.find((Item) => Item.name === ClipName);
  const Schedule = (Entry.Clips || []).find((Item) => Item.Name === ClipName);
  if (!Clip || !Schedule) { Report.push('missing baked ' + ClipName); return; }
  const Links = CollectLinks(Gltf.scene);
  ApplyPose(Links, null, 0);
  const Mixer = new THREE.AnimationMixer(Gltf.scene);
  Mixer.clipAction(Clip).play();
  for (const Time of (ClipName === 'Door cycle' ? [2.5, 5.5, 8.5, 11.5] : ClipName === 'Fan running' ? [.013, .113, .341, .509, .707, 1.051, 3.127, 6.341, 9.407, 11.987] : [1.21, 3.37, 6.43, 8.91, 11.72, 14.13])) {
    Mixer.setTime(Time);
    for (const [Name, Keys] of Object.entries(Schedule.Tracks)) {
      const Link = Links.get(Name);
      if (!Link) { Report.push('animation missing node ' + Name); continue; }
      const Value = TrackValue(Keys, Time, (Schedule.TrackInterpolations || {})[Name] || Schedule.Interpolation);
      if (Link.Kind === 'Prismatic') {
        const Expect = Link.Rest.clone().addScaledVector(Link.Axis, Value);
        if (Expect.distanceTo(Link.Node.position) > .003) Report.push('baked ' + Name + ' differs from manifest at ' + Time + 's');
      } else {
        const Expect = new THREE.Quaternion().setFromAxisAngle(Link.Axis, Value*Math.PI/180);
        if (1 - Math.abs(Expect.dot(Link.Node.quaternion)) > 1e-5) Report.push('baked ' + Name + ' differs from manifest at ' + Time + 's');
      }
    }
  }
  if (ClipName === 'Fan running') {
    if (((Schedule.TrackInterpolations || {}).Rotor || Schedule.Interpolation) !== 'Linear') Report.push('fan speed is not linear');
    const Rotor = Links.get('Rotor');
    if (Rotor) {
      for (const Start of [.107, .499, 1.337, 11.995]) {
        Mixer.setTime(Start);
        const Before = Rotor.Node.quaternion.clone();
        Mixer.setTime(Start + .01);
        const Travel = 2 * Math.acos(Math.min(1, Math.abs(Before.dot(Rotor.Node.quaternion))));
        if (Math.abs(Travel - 10.8 * Math.PI / 180) > .001) {
          Report.push('baked fan speed discontinuity at ' + Start + 's');
        }
      }
    }
  }
  Mixer.stopAllAction();
  ApplyPose(Links, null, 0);
}

for (const Entry of Manifest.Parts) {
  const Bytes = fs.readFileSync(path.join(Root, Entry.Mesh));
  const Buffer_ = Bytes.buffer.slice(Bytes.byteOffset, Bytes.byteOffset + Bytes.byteLength);
  const Local = [];
  await new Promise((Resolve) => {
    Loader.parse(Buffer_, '', (Gltf) => {
      let Meshes = 0, Triangles = 0;
      const Materials = new Set();
      const Joints = new Set();
      Gltf.scene.traverse((Node) => {
        if (Node.userData && Node.userData.Link) Joints.add(Node.userData.Link);
        if (!Node.isMesh) return;
        Meshes += 1;
        const Index = Node.geometry.getIndex();
        const Position = Node.geometry.getAttribute('position');
        const Normal = Node.geometry.getAttribute('normal');
        if (!Index) Local.push('no index buffer');
        if (!Normal) Local.push('no normals');
        if (Index && Position) {
          Triangles += Index.count / 3;
          let Worst = 0;
          for (let I = 0; I < Index.count; I++) Worst = Math.max(Worst, Index.getX(I));
          if (Worst >= Position.count) Local.push('index ' + Worst + ' >= ' + Position.count);
        }
        Materials.add(Node.material.name || '(unnamed)');
        if (Number.isNaN(Node.material.roughness)) Local.push('NaN roughness');
      });
      const Box = new THREE.Box3().setFromObject(Gltf.scene);
      const Size = Box.getSize(new THREE.Vector3());
      // GLB is Y-up: x -> x, y -> z(up), z -> -y.  The GLB holds the REST pose, so that is what it is
      // measured against: Extent is the envelope the clips sweep, which is a bigger box on purpose.
      const Want = Entry.Rest || Entry.Extent;
      const Got = [Size.x * 1000, Size.z * 1000, Size.y * 1000];
      for (let A = 0; A < 3; A++) {
        if (Math.abs(Got[A] - Want[A]) > 1.5) Local.push('axis ' + A + ' is ' + Got[A].toFixed(1) + ' not ' + Want[A]);
      }
      for (let A = 0; A < 3; A++) {
        if ((Entry.Extent[A] || 0) + 1.5 < Want[A]) Local.push('rest axis ' + A + ' escapes the swept extent');
      }
      // A rigged part carries one node per link, and the viewer finds the links by those names alone.
      for (const Link of Entry.Links || []) {
        if (!Joints.has(Link.Name)) Local.push('no node for link ' + Link.Name);
      }
      if ((Entry.Links || []).length && Joints.size !== Entry.Links.length) {
        Local.push('has ' + Joints.size + ' link nodes, manifest declares ' + Entry.Links.length);
      }
      CheckClips(Entry, Gltf.scene, Local);
      CheckBakedMotion(Entry, Gltf, Local);
      if (Math.round(Triangles) !== Entry.Triangles) Local.push('tris ' + Triangles + ' vs ' + Entry.Triangles);
      const Hover = Entry.Hover || 0;
      if (Math.abs(Box.min.y - Hover) > 1e-3) {
        Local.push('sits ' + ((Box.min.y - Hover) * 1000).toFixed(1) + ' mm off its declared plane (y=' +
                   Hover.toFixed(3) + ')');
      }
      console.log('%s %s %s %s %s %s', Entry.Name.padEnd(20), String(Meshes).padStart(7),
                  String(Materials.size).padStart(5), Triangles.toLocaleString().padStart(8),
                  Got.map((V) => Math.round(V)).join(' x ').padStart(22),
                  Local.length ? 'FAULT: ' + Local.join('; ') : 'ok');
      Faults += Local.length;
      Resolve();
    }, (Error_) => { console.log(Entry.Name, 'PARSE FAILED', Error_); Faults += 1; Resolve(); });
  });
}
console.log('-'.repeat(86));
console.log(Faults ? Faults + ' fault(s)'
    : 'All ' + Manifest.Parts.length + ' GLBs parse cleanly through the same loader the page uses.');

if (Faults) process.exitCode = 1;
