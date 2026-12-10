//==========================================================================================================================================
//                                                            VIEWER.JS
//==========================================================================================================================================
// 🧩 Browser preview for the studio kit. Reads StudioKitManifest.json, loads the generated .glb meshes and shows
//    them on a turntable with the same facts the build driver prints — bounds, triangle counts, live sliders.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const ContentRoot = '../../Content/';
const ManifestPath = ContentRoot + 'Geometry/StudioKit/StudioKitManifest.json';

const Element = (Id) => document.getElementById(Id);
const Status = Element('Status');

//------------------------------------------------------------------------------------------------------------------------
//                                                        RENDERER SETUP
//------------------------------------------------------------------------------------------------------------------------

const Host = Element('Canvas');

let Renderer;
try {
  Renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
} catch (Failure) {
  Status.textContent = 'This browser could not start WebGL, so the 3D view is unavailable. '
    + 'The rendered PNGs under Content/Geometry/StudioKit/Previews/ show the same models.';
  throw Failure;
}
Renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio || 1, 1), 2));
Renderer.shadowMap.enabled = true;
Renderer.shadowMap.type = THREE.PCFSoftShadowMap;
Renderer.toneMapping = THREE.ACESFilmicToneMapping;
Renderer.toneMappingExposure = 1.05;
Host.appendChild(Renderer.domElement);

const Scene = new THREE.Scene();
Scene.background = new THREE.Color(0x12151b);

const Camera = new THREE.PerspectiveCamera(32, 1, 0.01, 500);
const Controls = new OrbitControls(Camera, Renderer.domElement);
Controls.enableDamping = true;
Controls.dampingFactor = 0.07;
Controls.maxPolarAngle = Math.PI * 0.497;
Controls.minDistance = 0.08;
Controls.maxDistance = 60;

const Environment = new THREE.PMREMGenerator(Renderer);
Scene.environment = Environment.fromScene(new RoomEnvironment(), 0.04).texture;

//-- Lights ----------------------------------------------------------------------------------------------------------------

const KeyLight = new THREE.DirectionalLight(0xfff3e2, 2.3);
KeyLight.position.set(-2.6, 4.2, 3.0);
KeyLight.castShadow = true;
KeyLight.shadow.mapSize.set(2048, 2048);
KeyLight.shadow.bias = -0.0006;
KeyLight.shadow.normalBias = 0.012;
Scene.add(KeyLight, KeyLight.target);

const FillLight = new THREE.DirectionalLight(0xcfe0ff, 0.65);
FillLight.position.set(3.4, 1.6, -2.2);
Scene.add(FillLight);

const RimLight = new THREE.DirectionalLight(0xffffff, 0.9);
RimLight.position.set(1.2, 2.4, -4.0);
Scene.add(RimLight);

Scene.add(new THREE.HemisphereLight(0x9fb4d8, 0x15171c, 0.55));

//-- Ground and grid -------------------------------------------------------------------------------------------------------

const Ground = new THREE.Mesh(
  new THREE.PlaneGeometry(120, 120),
  new THREE.ShadowMaterial({ opacity: 0.42 }));
Ground.rotation.x = -Math.PI / 2;
Ground.receiveShadow = true;
Scene.add(Ground);

const Grid = new THREE.GridHelper(40, 40, 0x3a4152, 0x23262e);
Grid.material.transparent = true;
Grid.material.opacity = 0.55;
Scene.add(Grid);

//-- A pendant is screwed to a ceiling this scene does not contain, so draw the plane it hangs from. Without
//   it a hoisted fitting reads as a part that has come loose rather than one you are standing underneath.
const Soffit = new THREE.GridHelper(40, 40, 0x4a5168, 0x2a2e38);
Soffit.material.transparent = true;
Soffit.material.opacity = 0.42;
Soffit.visible = false;
Scene.add(Soffit);

//------------------------------------------------------------------------------------------------------------------------
//                                                        VIEWER STATE
//------------------------------------------------------------------------------------------------------------------------

const Loader = new GLTFLoader();
const Pivot = new THREE.Group();
Scene.add(Pivot);

const State = {
  Manifest: null,
  Current: null,
  Spin: false,
  Wireframe: false,
  Radius: 1,
  Centre: new THREE.Vector3(),
  Orientation: 'Three',
  Cache: new Map(),
  Links: new Map(),            // link name -> { Node, Rest, Axis, Kind } for the part on the pivot
  Clip: null,                  // the clip being played, or null for the rest pose
  Time: 0,
  Playing: false,
  AimOverride: null,           // manual fan yaw/pitch, null follows the animation
};

const WireMaterial = new THREE.MeshBasicMaterial({ color: 0x8fb4e8, wireframe: true, transparent: true, opacity: 0.3 });

function ClearPivot() {
  while (Pivot.children.length) {
    const Child = Pivot.children.pop();
    Child.traverse((Node) => {
      if (Node.isMesh && Node.userData.Disposable) {
        Node.geometry.dispose();
      }
    });
  }
}

function PrepareModel(Root) {
  Root.traverse((Node) => {
    if (!Node.isMesh) return;
    Node.castShadow = true;
    Node.receiveShadow = true;
    const Finishes = Array.isArray(Node.material) ? Node.material : [Node.material];
    for (const Finish of Finishes) {
      if (!Finish) continue;
      Finish.envMapIntensity = 1.15;
      if (Finish.transparent) Finish.depthWrite = false;
    }
  });
  return Root;
}

function AddWireOverlay(Root) {
  const Overlays = [];
  Root.traverse((Node) => {
    if (!Node.isMesh) return;
    const Overlay = new THREE.Mesh(Node.geometry, WireMaterial);
    Overlay.name = '__Wire';
    Overlay.visible = State.Wireframe;
    Overlays.push([Node, Overlay]);
  });
  for (const [Node, Overlay] of Overlays) Node.add(Overlay);
}

//------------------------------------------------------------------------------------------------------------------------
//                                                        PLAYING A CLIP
//------------------------------------------------------------------------------------------------------------------------
// 📝 The GLB carries one node per declared link, each tagged in `extras` with the joint it is: name, kind,
//    axis (already rotated into the Y-up frame the file is written in) and travel limits. Names would not
//    survive — three.js strips ':' and '.' out of every node name it reads — so the tag is the contract.
//
//    Replaying a clip is then exactly what the Python rig does: walk the keyframes, interpolate, and turn
//    or slide each node about its OWN origin. No skinning, no baked animation channels, no second copy of
//    the geometry; the file the viewer animates is byte for byte the file the build published.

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

function ApplyPose(Clip, Time) {
  for (const [Name, Link] of State.Links) {
    let Value = Clip ? TrackValue(Clip.Tracks[Name], Time, (Clip.TrackInterpolations || {})[Name] || Clip.Interpolation) : 0;
    if (State.AimOverride && Object.hasOwn(State.AimOverride, Name)) Value = State.AimOverride[Name];
    if (Link.Kind === 'Prismatic') {
      Link.Node.position.copy(Link.Rest).addScaledVector(Link.Axis, Value);
      Link.Node.quaternion.identity();
    } else {
      Link.Node.position.copy(Link.Rest);
      Link.Node.quaternion.setFromAxisAngle(Link.Axis, (Value * Math.PI) / 180);
    }
  }
}

function DrawMotion(Entry) {
  const Panel = Element('Motion');
  const Clips = (Entry && Entry.Clips) || [];
  Panel.classList.toggle('Hidden', !Clips.length);
  State.AimOverride = null;
  Element('FanAim').replaceChildren();
  if (!Clips.length) return;
  const Row = Element('MotionClips');
  Row.innerHTML = '';
  const Rest = document.createElement('button');
  Rest.textContent = 'Rest';
  Rest.addEventListener('click', () => PlayClip(null));
  Row.appendChild(Rest);
  for (const Clip of Clips) {
    const Button = document.createElement('button');
    Button.dataset.clip = Clip.Name;
    Button.textContent = Clip.Name + ' · ' + Clip.Duration.toFixed(0) + 's';
    Button.addEventListener('click', () => PlayClip(Clip));
    Row.appendChild(Button);
  }
  const Clock = document.createElement('span');
  Clock.className = 'Clock';
  Clock.id = 'MotionClock';
  Row.appendChild(Clock);
  if (['PedestalSetFan', 'FloorTurboFan', 'LargeDrumSetFan'].includes(Entry.Name)) DrawFanAim(Entry);
  // Signals, container doors and fans demonstrate their motion without an extra click.
  PlayClip(Clips.find((Clip) => ['Signal cycle', 'Door cycle', 'Fan running'].includes(Clip.Name)) || null);
}

function DrawFanAim(Entry) {
  const Container = Element('FanAim');
  for (const Name of ['Yaw', 'Pitch']) {
    const Joint = (Entry.Links || []).find((Item) => Item.Name === Name);
    if (!Joint) continue;
    const Label = document.createElement('label');
    const Title = document.createElement('span');
    Title.textContent = Name;
    const Slider = document.createElement('input');
    Slider.type = 'range';
    Slider.min = Joint.Limits[0];
    Slider.max = Joint.Limits[1];
    Slider.step = '1';
    Slider.value = '0';
    Slider.dataset.aim = Name;
    Slider.setAttribute('aria-label', Name + ' angle');
    const Value = document.createElement('output');
    Value.dataset.aimValue = Name;
    Value.textContent = '0°';
    Slider.addEventListener('input', () => {
      if (!State.AimOverride) {
        State.AimOverride = {};
        for (const Axis of ['Yaw', 'Pitch']) {
          State.AimOverride[Axis] = State.Clip ? TrackValue(State.Clip.Tracks[Axis], State.Time,
              (State.Clip.TrackInterpolations || {})[Axis] || State.Clip.Interpolation) : 0;
        }
      }
      State.AimOverride[Name] = Number(Slider.value);
      ApplyPose(State.Clip, State.Time);
      DrawMotionClock();
    });
    Label.append(Title, Slider, Value);
    Container.appendChild(Label);
  }
  const Auto = document.createElement('button');
  Auto.textContent = 'Auto aim';
  Auto.title = 'Return pitch and yaw to the animation';
  Auto.addEventListener('click', () => {
    State.AimOverride = null;
    ApplyPose(State.Clip, State.Time);
    DrawMotionClock();
  });
  Container.appendChild(Auto);
}

function PlayClip(Clip) {
  State.AimOverride = null;
  State.Clip = Clip;
  State.Time = 0;
  State.Playing = Boolean(Clip);
  for (const Button of document.querySelectorAll('#MotionClips button')) {
    Button.classList.toggle('Active', Button.dataset.clip === (Clip ? Clip.Name : undefined));
  }
  Element('MotionNote').textContent = Clip ? Clip.Note
    : (State.Links.size + ' declared joints — the pose the document and the previews hold.');
  ApplyPose(Clip, 0);
  DrawMotionClock();
}

function DrawMotionClock() {
  const Clip = State.Clip;
  const Fraction = Clip ? State.Time / Clip.Duration : 0;
  Element('MotionFill').style.width = (Fraction * 100).toFixed(1) + '%';
  const Clock = Element('MotionClock');
  if (Clock) Clock.textContent = Clip ? State.Time.toFixed(1) + ' / ' + Clip.Duration.toFixed(1) + ' s' : '';
  for (const Input of Element('FanAim').querySelectorAll('input[data-aim]')) {
    const Name = Input.dataset.aim;
    const Angle = State.AimOverride ? State.AimOverride[Name] : Clip
      ? TrackValue(Clip.Tracks[Name], State.Time, (Clip.TrackInterpolations || {})[Name] || Clip.Interpolation) : 0;
    Input.value = Angle;
    Element('FanAim').querySelector('[data-aim-value="' + Name + '"]').textContent = Math.round(Angle) + '°';
  }
}

Element('MotionBar').addEventListener('pointerdown', (Event_) => {
  if (!State.Clip) return;
  const Box = Event_.currentTarget.getBoundingClientRect();
  const Fraction = Math.max(0, Math.min(1, (Event_.clientX - Box.left) / Box.width));
  State.Time = Fraction * State.Clip.Duration;
  State.Playing = false;
  ApplyPose(State.Clip, State.Time);
  DrawMotionClock();
});

function MeasureAndPlace(Root, Hover) {
  const Lift = Hover || 0;
  const Box = new THREE.Box3().setFromObject(Root);
  const Size = Box.getSize(new THREE.Vector3());
  const Centre = Box.getCenter(new THREE.Vector3());
  Root.position.y -= Box.min.y - Lift;                                   // onto the plane the part declares
  State.Radius = Math.max(Size.length() * 0.5, 0.05);
  State.Centre.set(0, Centre.y - Box.min.y + Lift, 0);
  Ground.position.y = 0;
  Soffit.visible = Lift > 0.01;
  Soffit.position.y = Lift + Size.y;
  Soffit.scale.setScalar(Math.max(0.25, Math.min(4, Math.max(Size.x, Size.z) / 2)));
  const Reach = Math.max(Size.x, Size.z) * 1.8 + 2;
  KeyLight.shadow.camera.left = -Reach;
  KeyLight.shadow.camera.right = Reach;
  KeyLight.shadow.camera.top = Reach + Lift;
  KeyLight.shadow.camera.bottom = -Reach - Lift;
  KeyLight.shadow.camera.far = Reach * 6 + Lift * 4;
  KeyLight.position.set(-Size.x - 1.6, Lift + Size.y * 1.9 + 2.2, Size.z + 2.4);
  KeyLight.target.position.copy(State.Centre);
  KeyLight.target.updateMatrixWorld();
  KeyLight.shadow.camera.updateProjectionMatrix();
  return Size;
}

const Orientations = {
  Three: [1.0, 0.56, 1.25],
  Front: [0.0, 0.17, 1.75],
  Side: [1.75, 0.17, 0.0],
  Top: [0.001, 2.1, 0.001],
};

function FrameModel(Immediate = true) {
  Resize();
  const Axis = Orientations[State.Orientation];
  const Direction = new THREE.Vector3(Axis[0], Axis[1], Axis[2]).normalize();
  const HalfVert = (Camera.fov * Math.PI) / 360;
  const HalfHoriz = Math.atan(Math.tan(HalfVert) * Math.max(Camera.aspect || 1, 0.001));
  const Fit = State.Radius / Math.sin(Math.min(HalfVert, HalfHoriz));
  Camera.position.copy(State.Centre).addScaledVector(Direction, Fit * 1.15);
  Camera.near = Math.max(State.Radius / 1000, 0.001);
  Camera.far = Math.max(Fit * 40, 200);
  Camera.updateProjectionMatrix();
  Controls.minDistance = Math.max(State.Radius * 0.15, 0.03);
  Controls.maxDistance = Math.max(Fit * 8, 60);
  Controls.target.copy(State.Centre);
  Controls.update();
  if (Immediate) Controls.saveState();
}

//------------------------------------------------------------------------------------------------------------------------
//                                                        LOADING A PART
//------------------------------------------------------------------------------------------------------------------------

function ShowStatus(Text) {
  Status.textContent = Text;
  Status.classList.remove('Hidden');
}

function HideStatus() {
  Status.classList.add('Hidden');
}

async function LoadPart(Entry) {
  State.Current = Entry;
  ShowStatus('Loading ' + Entry.Title + ' …');
  for (const Button of document.querySelectorAll('#PartList button')) {
    Button.classList.toggle('Active', Button.dataset.name === Entry.Name);
  }
  DrawReadout(Entry);

  let Model = State.Cache.get(Entry.Name);
  if (!Model) {
    const Gltf = await Loader.loadAsync('../../' + Entry.Mesh);
    Model = PrepareModel(Gltf.scene);
    AddWireOverlay(Model);
    State.Cache.set(Entry.Name, Model);
  }
  if (State.Current !== Entry) return;                                                       // a newer click won

  ClearPivot();
  Model.position.set(0, 0, 0);
  Pivot.add(Model);
  Pivot.rotation.y = 0;
  State.Links = CollectLinks(Model);
  DrawMotion(Entry);
  const Size = MeasureAndPlace(Model, Entry.Hover);
  FrameModel();
  UpdateWireframe();
  UpdateScaleBar();
  Grid.scale.setScalar(Math.max(0.25, Math.min(4, Math.max(Size.x, Size.z) / 2)));
  HideStatus();
}

//------------------------------------------------------------------------------------------------------------------------
//                                                        THE WHOLE KIT
//------------------------------------------------------------------------------------------------------------------------

async function LoadEverything() {
  State.Current = { Name: '__All', Title: 'Full kit' };
  for (const Button of document.querySelectorAll('#PartList button')) {
    Button.classList.toggle('Active', Button.dataset.name === '__All');
  }
  const Parts = State.Manifest.Parts;
  ShowStatus('Loading all ' + Parts.length + ' parts …');

  const Loaded = [];
  for (const Entry of Parts) {
    let Model = State.Cache.get(Entry.Name);
    if (!Model) {
      const Gltf = await Loader.loadAsync('../../' + Entry.Mesh);
      Model = PrepareModel(Gltf.scene);
      AddWireOverlay(Model);
      State.Cache.set(Entry.Name, Model);
    }
    Loaded.push([Entry, Model.clone(true)]);
    ShowStatus('Loading all ' + Parts.length + ' parts … ' + Loaded.length + '/' + Parts.length);
  }

  ClearPivot();
  State.Links = new Map();
  DrawMotion(null);
  //-- Lay the kit out in rows, sorted tallest first so the back row reads behind the front ---------------------------
  const Sorted = Loaded.slice().sort(
    (A, B) => (B[0].Extent[2] + (B[0].Hover || 0) * 1000) - (A[0].Extent[2] + (A[0].Hover || 0) * 1000));
  const Columns = 5;
  const Spacing = 1.55;
  let Index = 0;
  let TotalTriangles = 0;
  for (const [Entry, Model] of Sorted) {
    const Row = Math.floor(Index / Columns);
    const Column = Index % Columns;
    const Box = new THREE.Box3().setFromObject(Model);
    Model.position.set((Column - (Columns - 1) / 2) * Spacing, -Box.min.y + (Entry.Hover || 0),
                       (Row - 1) * Spacing * 1.45);
    Pivot.add(Model);
    TotalTriangles += Entry.Triangles;
    Index += 1;
  }

  const Box = new THREE.Box3().setFromObject(Pivot);
  const Size = Box.getSize(new THREE.Vector3());
  const Centre = Box.getCenter(new THREE.Vector3());
  State.Radius = Math.max(Size.length() * 0.5, 0.5);
  State.Centre.set(Centre.x, Centre.y, Centre.z);
  KeyLight.shadow.camera.left = -Size.x;
  KeyLight.shadow.camera.right = Size.x;
  KeyLight.shadow.camera.top = Size.z + Size.y;
  KeyLight.shadow.camera.bottom = -(Size.z + Size.y);
  KeyLight.shadow.camera.far = Size.length() * 6;
  KeyLight.position.set(-Size.x * 0.6, Size.y * 2.4 + 3, Size.z * 0.9 + 4);
  KeyLight.target.position.copy(State.Centre);
  KeyLight.target.updateMatrixWorld();
  KeyLight.shadow.camera.updateProjectionMatrix();
  Grid.scale.setScalar(1);
  Soffit.visible = false;
  Pivot.rotation.y = 0;
  FrameModel();
  UpdateWireframe();
  UpdateScaleBar();

  Element('PartTitle').textContent = 'Full kit — ' + Parts.length + ' parts';
  Element('PartDescription').textContent =
    'Everything laid out on a 1.55 m grid, sorted tallest first. Click a part on the left to inspect it alone.';
  Element('PartFacts').innerHTML =
    Fact('Parts', String(Parts.length)) +
    Fact('Bodies', String(Parts.reduce((Sum, Item) => Sum + Item.Bodies, 0))) +
    Fact('Triangles', TotalTriangles.toLocaleString()) +
    Fact('Footprint', Size.x.toFixed(2) + ' × ' + Size.z.toFixed(2) + ' m') +
    Fact('Tallest', Math.max(...Parts.map((Item) => Item.Extent[2] / 1000)).toFixed(3) + ' m');
  Element('PartParameters').innerHTML = '';
  Element('PartNotes').textContent = '';
  Element('PartDownloads').innerHTML =
    '<a href="' + ContentRoot + 'Geometry/StudioKit/Previews/StudioKitContactSheet.png" target="_blank">Contact sheet</a>';
  HideStatus();
}

//------------------------------------------------------------------------------------------------------------------------
//                                                          READOUT
//------------------------------------------------------------------------------------------------------------------------

function Fact(Key, Value) {
  return '<dt>' + Key + '</dt><dd>' + Value + '</dd>';
}

function DrawReadout(Entry) {
  Element('PartTitle').textContent = Entry.Title;
  Element('PartDescription').textContent = Entry.Description;

  Element('PartFacts').innerHTML =
    Fact((Entry.Links || []).length ? 'Swept size' : 'Size',
         Entry.Extent.map((Value) => Math.round(Value)).join(' × ') + ' mm') +
    (Entry.Hover > 0.01 ? Fact('Hangs at', Entry.Hover.toFixed(2) + ' m clear of the floor') : '') +
    Fact('Bodies', Entry.Bodies + ' · ' + Entry.Steps + ' steps') +
    Fact('Modifiers', String(Entry.Modifiers)) +
    Fact('Triangles', Entry.Triangles.toLocaleString()) +
    Fact('Vertices', Entry.Vertices.toLocaleString()) +
    ((Entry.Links || []).length
      ? Fact('Rig', Entry.Links.length + ' joints · ' + (Entry.Clips || []).length + ' clips') +
        Fact('Rest size', (Entry.Rest || Entry.Extent).map((Value) => Math.round(Value)).join(' × ') + ' mm')
      : '');

  Element('PartParameters').innerHTML = Entry.Parameters.map((Slider) => {
    const Span = Slider.High - Slider.Low || 1;
    const Fraction = ((Slider.Value - Slider.Low) / Span) * 100;
    const Hint = (Slider.Name + ' ' + Slider.Description).toLowerCase();
    let Reading;
    if (/(degree|\bdeg\b|angle|tilt|pitch|yaw|eyebrow)/.test(Hint)) {
      Reading = Number(Slider.Value.toFixed(1)) + '°';
    } else if (/(\bcount\b|\btiers\b|\bbows\b)/.test(Hint)) {
      Reading = String(Math.round(Slider.Value));
    } else {
      Reading = Slider.Value >= 1 ? Slider.Value.toFixed(3) + ' m'
                                  : Math.round(Slider.Value * 1000) + ' mm';
    }
    return '<div class="Slider">' +
             '<div class="Row"><span class="Key">' + Slider.Name + '</span>' +
             '<span class="Value">' + Reading + '</span></div>' +
             '<div class="Track"><span class="Knob" style="left:' + Fraction.toFixed(1) + '%"></span></div>' +
             '<div class="Caption">' + Slider.Description + '</div>' +
           '</div>';
  }).join('');

  Element('PartNotes').textContent = (Entry.Notes || []).join(' ');
  Element('PartDownloads').innerHTML =
    '<a href="../../' + Entry.Document + '" download>.solidarc</a>' +
    '<a href="../../' + Entry.Mesh + '" download>.glb</a>' +
    '<a href="../../' + Entry.Wavefront + '" download>.obj</a>';
}

//------------------------------------------------------------------------------------------------------------------------
//                                                          CONTROLS
//------------------------------------------------------------------------------------------------------------------------

function UpdateWireframe() {
  Pivot.traverse((Node) => {
    if (Node.name === '__Wire') Node.visible = State.Wireframe;
  });
}

function UpdateScaleBar() {
  const Distance = Camera.position.distanceTo(Controls.target);
  const Height = 2 * Math.tan((Camera.fov * Math.PI) / 360) * Distance;
  const PixelsPerMetre = Renderer.domElement.clientHeight / Height;
  const Choices = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10];
  let Chosen = Choices[0];
  for (const Candidate of Choices) {
    if (Candidate * PixelsPerMetre <= 110) Chosen = Candidate;
  }
  Element('ScaleBar').style.width = Math.max(14, Chosen * PixelsPerMetre).toFixed(0) + 'px';
  Element('ScaleLabel').textContent = Chosen < 1 ? (Chosen * 1000) + ' mm' : Chosen + ' m';
}

for (const Button of document.querySelectorAll('#Toolbar button')) {
  Button.addEventListener('click', () => {
    const Action = Button.dataset.action;
    const View = Button.dataset.view;
    if (View) {
      State.Orientation = View;
      for (const Other of document.querySelectorAll('#Toolbar button[data-view]')) {
        Other.classList.toggle('Active', Other === Button);
      }
      Pivot.rotation.y = 0;
      FrameModel();
      return;
    }
    if (Action === 'Reset') { Pivot.rotation.y = 0; FrameModel(); return; }
    if (Action === 'Spin') { State.Spin = !State.Spin; Button.classList.toggle('Active', State.Spin); return; }
    if (Action === 'Wireframe') {
      State.Wireframe = !State.Wireframe;
      Button.classList.toggle('Active', State.Wireframe);
      UpdateWireframe();
      return;
    }
    if (Action === 'Grid') { Grid.visible = !Grid.visible; Button.classList.toggle('Active', Grid.visible); return; }
    if (Action === 'Shadows') {
      Renderer.shadowMap.enabled = !Renderer.shadowMap.enabled;
      Ground.visible = Renderer.shadowMap.enabled;
      Button.classList.toggle('Active', Renderer.shadowMap.enabled);
      Scene.traverse((Node) => { if (Node.isMesh) Node.material.needsUpdate = true; });
    }
  });
}

window.addEventListener('keydown', (Event_) => {
  if (!State.Manifest) return;
  const Parts = State.Manifest.Parts;
  const Slot = Parts.findIndex((Entry) => Entry.Name === (State.Current && State.Current.Name));
  if (Event_.key === 'ArrowDown' || Event_.key === 'ArrowRight') {
    LoadPart(Parts[(Slot + 1 + Parts.length) % Parts.length]);
  } else if (Event_.key === 'ArrowUp' || Event_.key === 'ArrowLeft') {
    LoadPart(Parts[(Slot - 1 + Parts.length) % Parts.length]);
  } else if (Event_.key === 'w') {
    document.querySelector('#Toolbar button[data-action="Wireframe"]').click();
  } else if (Event_.key === 'p') {
    if (State.Clip) { State.Playing = !State.Playing; } else {
      const First = document.querySelector('#MotionClips button[data-clip]');
      if (First) First.click();
    }
  } else if (Event_.key === ' ') {
    Event_.preventDefault();
    document.querySelector('#Toolbar button[data-action="Spin"]').click();
  }
});

//------------------------------------------------------------------------------------------------------------------------
//                                                          MAIN LOOP
//------------------------------------------------------------------------------------------------------------------------

function Resize() {
  const Box = Host.getBoundingClientRect();
  const Width = Math.round(Box.width) || Host.clientWidth;
  const Height = Math.round(Box.height) || Host.clientHeight;
  if (!Width || !Height) return;
  const PixelRatio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
  if (Renderer.getPixelRatio() !== PixelRatio) {
    Renderer.setPixelRatio(PixelRatio);
  }
  Renderer.setSize(Width, Height, true);
  Camera.aspect = Width / Height;
  Camera.updateProjectionMatrix();
  UpdateScaleBar();
}

window.addEventListener('resize', Resize);
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(Resize).observe(Host);
}

let Last = performance.now();
function Tick(Now) {
  requestAnimationFrame(Tick);
  const Delta = Math.min((Now - Last) / 1000, 0.1);
  Last = Now;
  if (State.Spin) Pivot.rotation.y += Delta * 0.42;
  if (State.Playing && State.Clip) {
    State.Time += Delta;
    if (State.Time >= State.Clip.Duration) {
      State.Time = State.Clip.Loop ? State.Time % State.Clip.Duration : State.Clip.Duration;
      if (!State.Clip.Loop) State.Playing = false;
    }
    ApplyPose(State.Clip, State.Time);
    DrawMotionClock();
  }
  Controls.update();
  Renderer.render(Scene, Camera);
}

//------------------------------------------------------------------------------------------------------------------------
//                                                           BOOT
//------------------------------------------------------------------------------------------------------------------------

async function Boot() {
  Resize();
  requestAnimationFrame(Tick);
  try {
    const Response = await fetch(ManifestPath);
    if (!Response.ok) throw new Error('manifest ' + Response.status);
    State.Manifest = await Response.json();
  } catch (Failure) {
    ShowStatus('Could not read the manifest — run BuildStudioKit.py first. (' + Failure.message + ')');
    return;
  }

  const Tally = State.Manifest.Parts.length;
  const Subtitle = Element('PartTally');
  if (Subtitle) Subtitle.textContent = Tally + ' parts';

  const List = Element('PartList');
  const All = document.createElement('button');
  All.dataset.name = '__All';
  All.innerHTML = '<span class="Name">Full kit</span>'
                + '<span class="Meta">all ' + Tally + ' parts together</span>';
  All.addEventListener('click', () => LoadEverything());
  List.appendChild(All);

  let Department = '';
  for (const Entry of State.Manifest.Parts) {
    if (Entry.Department !== Department) {
      Department = Entry.Department;
      const Heading = document.createElement('div');
      Heading.className = 'Group';
      Heading.textContent = Department;
      List.appendChild(Heading);
    }
    const Button = document.createElement('button');
    Button.className = Entry.Department;
    Button.dataset.name = Entry.Name;
    const Tall = (Entry.Extent[2] / 1000).toFixed(2);
    Button.innerHTML = '<span class="Name">' + Entry.Title + '</span>' +
                       '<span class="Meta">' + Tall + ' m · ' + Entry.Triangles.toLocaleString() + ' tris</span>';
    Button.addEventListener('click', () => LoadPart(Entry));
    List.appendChild(Button);
  }

  Controls.addEventListener('change', UpdateScaleBar);
  await LoadPart(State.Manifest.Parts[0]);
}

Boot();
