/*============================================================================================================================================
                                                     PRODUCTIONEQUIPMENTVIEW.JS
============================================================================================================================================*/
// Browser display of triangles exported from SolidArc documents; dimensions and editable source remain in the CAD files.

import * as THREE from '../ParticleEditor/Vendor/three.esm.min.js';
import { ProductionEquipmentData } from './ProductionEquipmentData.js';

const Finishes = {
    GunmetalAnodized: { color: '#292f32', metalness: 0.72, roughness: 0.42 },
    CncAluminium:     { color: '#9da6a9', metalness: 0.85, roughness: 0.29 },
    ClassAChrome:     { color: '#c5ced0', metalness: 0.94, roughness: 0.18 },
    CarbonFibre:      { color: '#171c20', metalness: 0.35, roughness: 0.46 },
    VulcanRubber:     { color: '#181b1d', metalness: 0.02, roughness: 0.82 },
    SatinPlastic:     { color: '#25292d', metalness: 0.05, roughness: 0.57 },
    TurnedBrass:      { color: '#a58a55', metalness: 0.78, roughness: 0.34 },
    Ceramic:          { color: '#e7e5d9', metalness: 0.0, roughness: 0.72 },
    SteelBlue:        { color: '#233b4a', metalness: 0.42, roughness: 0.18 },
    CarFlakeBlue:     { color: '#294a5a', metalness: 0.15, roughness: 0.23 },
    CarFlakeRuby:     { color: '#a91818', metalness: 0.12, roughness: 0.27 }
};

function ConstructEquipmentTemplates()
{
    const Templates = new Map();
    const Materials = new Map();
    for (const [Name, Parts] of Object.entries(ProductionEquipmentData))
    {
        const Template = new THREE.Group();
        Template.name = Name;
        Template.rotation.x = -Math.PI / 2; // CAD Z-up / -Y-forward -> Three.js Y-up / +Z-forward.
        for (const Part of Parts)
        {
            let Material = Materials.get(Part.material);
            if (!Material)
            {
                Material = new THREE.MeshStandardMaterial({ ...(Finishes[Part.material] || Finishes.GunmetalAnodized), side: THREE.DoubleSide });
                Materials.set(Part.material, Material);
            }
            const Buffer = new THREE.InterleavedBuffer(new Float32Array(Part.vertices), 6);
            const Geometry = new THREE.BufferGeometry();
            Geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(Buffer, 3, 0));
            Geometry.setAttribute('normal', new THREE.InterleavedBufferAttribute(Buffer, 3, 3));
            Geometry.computeBoundingSphere();
            const Mesh = new THREE.Mesh(Geometry, Material);
            Mesh.name = Part.name;
            Mesh.castShadow = true;
            Mesh.receiveShadow = true;
            Template.add(Mesh);
        }
        // The stored runtime tessellation omits long portions of some thin cylindrical
        // faces. Use explicit preview-only cylinders at the source sketch datums until
        // the SolidArc tessellator is repaired; the editable CAD is unchanged.
        const TubeMaterial = new THREE.MeshStandardMaterial(Finishes.GunmetalAnodized);
        const AddTube = (Start, End, Radius) =>
        {
            const A = new THREE.Vector3(...Start), B = new THREE.Vector3(...End);
            const Direction = B.clone().sub(A);
            const Mesh = new THREE.Mesh(new THREE.CylinderGeometry(Radius, Radius, Direction.length(), 16), TubeMaterial);
            Mesh.name = 'Preview-only cylindrical support';
            Mesh.position.copy(A).add(B).multiplyScalar(0.5);
            Mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), Direction.normalize());
            Mesh.castShadow = Mesh.receiveShadow = true;
            Template.add(Mesh);
        };
        if (Name === 'FluidHeadTripod')
        {
            Template.children.filter(Part => Part.name.startsWith('CarbonTwinLeg')).forEach(Part => { Part.visible = false; });
            for (let Index = 0; Index < 3; ++Index)
            {
                const Angle = Math.PI / 2 + Index * Math.PI * 2 / 3;
                const Radial = [Math.cos(Angle), Math.sin(Angle)];
                const Tangent = [-Radial[1], Radial[0]];
                const Point = (Length, Offset = 0) => [Radial[0] * (0.082 + 0.3907311284892737 * Length) + Tangent[0] * Offset,
                    Radial[1] * (0.082 + 0.3907311284892737 * Length) + Tangent[1] * Offset, 1.218 - 0.9205048534524404 * Length];
                for (const Offset of [-0.021, 0.021]) AddTube(Point(0, Offset), Point(0.68, Offset), 0.0095);
                AddTube(Point(0.68), Point(1.355), 0.011);
            }
        }
        if (Name === 'LightTripodStand')
        {
            Template.children.filter(Part => /^(TelescopicColumn|LegTube|LegBrace)/.test(Part.name)).forEach(Part => { Part.visible = false; });
            for (const [Bottom, Top, Radius] of [[0.10, 0.91, 0.0175], [0.91, 1.37, 0.015], [1.37, 1.83, 0.0125], [1.83, 2.18, 0.010], [2.18, 2.22, 0.008]])
                AddTube([0, 0, Bottom], [0, 0, Top], Radius);
            for (let Index = 0; Index < 3; ++Index)
            {
                const Angle = Math.PI / 2 + Index * Math.PI * 2 / 3;
                const X = Math.cos(Angle), Y = Math.sin(Angle);
                AddTube([X * 0.035, Y * 0.035, 0.38], [X * 0.515, Y * 0.515, 0.025], 0.011);
                AddTube([X * 0.025, Y * 0.025, 0.20], [X * 0.299, Y * 0.299, 0.18475], 0.006);
            }
        }
        Templates.set(Name, Template);
    }
    return Templates;
}

export function ConstructProductionEquipment(Scene)
{
    const Templates = ConstructEquipmentTemplates();
    const Root = new THREE.Group();
    Root.name = 'SolidArc production equipment';
    Root.userData.EquipmentToken = 'CAD-01';
    Root.position.set(6, 0.065, 42);
    Scene.add(Root);
    const Add = (Name, Position, Rotation = 0) =>
    {
        const Holder = new THREE.Group();
        Holder.name = Name;
        Holder.position.set(...Position);
        Holder.rotation.y = Rotation;
        Holder.add(Templates.get(Name).clone());
        Root.add(Holder);
        return Holder;
    };

    // Real CAD parts are separate objects, positioned by their documented mating datums.
    Add('FluidHeadTripod', [-4.1, 0, 0]);
    Add('CinemaCamera', [-4.1, 1.38, 0]);
    Add('FluidHeadTripod', [-1.8, 0, 0]);
    Add('BroadcastCamera', [-1.8, 1.38, 0]);
    const Lamps = [];
    for (const [X, Modifier] of [[1.0, 'RectangularSoftbox'], [3.2, 'CircularSoftbox']])
    {
        Add('LightTripodStand', [X, 0, 0]);
        Add('LedSpotHead', [X, 2.18, 0]);
        Add(Modifier, [X, 2.50, 0.154]);
        const Light = new THREE.SpotLight('#fff1d9', 55, 14, Math.PI / 4, 0.65, 2);
        Light.position.set(X, 2.50, 0.5);
        Light.target.position.set(X, 0.7, 7);
        Root.add(Light, Light.target);
        Lamps.push(Light);
    }
    Add('WheeledLightStand', [5.4, 0, 0]);
    Add('BarnDoorFresnel', [5.4, 1.86, 0]);
    const FresnelLight = new THREE.SpotLight('#ffe2b5', 65, 16, Math.PI / 7, 0.4, 2);
    FresnelLight.position.set(5.4, 2.20, 0.17);
    FresnelLight.target.position.set(5.4, 0.7, 8);
    Root.add(FresnelLight, FresnelLight.target);
    Lamps.push(FresnelLight);

    return {
        Token: 'CAD-01', Title: 'Studio equipment', Category: 'SOLIDARC CAD / PRODUCTION HALL',
        Description: 'A camera crew kit from SolidArc camera, tripod, stand, spotlight and softbox documents. Thin support tubes use browser-only proxies. Edit the source CAD in FrontierSketcher.',
        Specs: [['DOCUMENTS', '9', 'CAD'], ['CAMERAS', '2', 'types'], ['MODIFIERS', '3', 'types'], ['LIGHTS', '3', 'fixtures']],
        Root, Lamps, Enabled: true, Operation: 'cadstudio', Anchor: new THREE.Vector3(6, 2.2, 42),
        Focus: { Eye: [12, 3.8, 51], Target: [6.4, 1.6, 42.2] },
        FocusOptions: [
            { Title: 'Cinema camera', Eye: [2.7, 2.25, 44.3], Target: [1.9, 1.6, 42] },
            { Title: 'Broadcast camera', Eye: [5.0, 2.25, 44.3], Target: [4.2, 1.6, 42] },
            { Title: 'Rectangular softbox', Eye: [7.8, 2.9, 44.7], Target: [7.0, 2.1, 42] },
            { Title: 'Circular softbox', Eye: [10.0, 2.9, 44.7], Target: [9.2, 2.1, 42] },
            { Title: 'Fresnel spotlight', Eye: [12.2, 2.8, 44.7], Target: [11.4, 2.0, 42] }
        ]
    };
}
