/*============================================================================================================================================
                                                            TOOLDECKREPOSITORY.CPP                                                            
============================================================================================================================================*/
// 🧩 Generated from Experimental/ProjectZeroEditor/Prototypes/ToolDeck/{Decks.js,TyrePlugin.js} + native Fracture/Sketcher/ComponentEditor hosts.

#include "Engine/Components/Overlays/ToolDeckRepository.h"

#include "Engine/Components/VectorIcons/VectorIconRepository.h"

#include <algorithm>
#include <array>
#include <cmath>

namespace Frontier
{

namespace
{

enum class LucideShapeKind : uint8_t
{
    Path     = 0u,
    Rect     = 1u,
    Circle   = 2u,
    Line     = 3u,
    Polyline = 4u,
    Polygon  = 5u,
    Ellipse  = 6u,
};

struct LucideShape
{
    LucideShapeKind Kind = LucideShapeKind::Path;
    float           A    = 0.0f;
    float           B    = 0.0f;
    float           C    = 0.0f;
    float           D    = 0.0f;
    float           Rx   = 0.0f;
    float           Ry   = 0.0f;
    const char*     Text = "";
};

struct LucideSymbolEntry
{
    const char*                  Name   = "";
    std::span<const LucideShape> Shapes {};
};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_0_0 = {{
    { "select", "Select", "Click to select", "Q", "MousePointer2", ToolDeckToolMode::Tool, false },
    { "box-select", "Box select", "Drag a box around objects", "", "SquareDashedMousePointer", ToolDeckToolMode::Tool, false },
    { "lasso", "Lasso", "Drag a free loop around objects", "", "Lasso", ToolDeckToolMode::Tool, false },
    { "paint-select", "Paint select", "Brush over objects to add them", "", "Paintbrush", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_0_1 = {{
    { "move", "Move", "Drag the arrows to move", "W", "Move", ToolDeckToolMode::Tool, false },
    { "rotate", "Rotate", "Drag the rings to rotate", "E", "Rotate3d", ToolDeckToolMode::Tool, false },
    { "scale", "Scale", "Drag the handles to scale", "R", "Scale3d", ToolDeckToolMode::Tool, false },
    { "universal", "Universal", "Move, rotate and scale in one gizmo", "T", "Move3d", ToolDeckToolMode::Tool, false },
    { "pivot", "Pivot", "Drag the pivot without moving the selection", "", "Crosshair", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_0_2 = {{
    { "grid-snap", "Grid snap", "Snap to the grid while moving", "", "Magnet", ToolDeckToolMode::Toggle, false },
    { "surface-snap", "Surface snap", "Drop objects onto the surface below", "", "ArrowDownToLine", ToolDeckToolMode::Toggle, false },
    { "align", "Align", "Line the selection up", "", "AlignHorizontalDistributeCenter", ToolDeckToolMode::Command, false },
    { "world-space", "World space", "Gizmo follows world axes instead of local", "", "Globe", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_0_3 = {{
    { "primitive", "Primitive", "Click to place a cube, sphere or cylinder", "", "Box", ToolDeckToolMode::Tool, false },
    { "light", "Light", "Click to place a light", "", "Lightbulb", ToolDeckToolMode::Tool, false },
    { "camera", "Camera", "Place a camera at the current view", "", "Video", ToolDeckToolMode::Tool, false },
    { "spot-light", "Spot light", "Click to place a focused cone spotlight", "", "Zap", ToolDeckToolMode::Tool, false },
    { "volume", "Volume", "Click to place a bounded fog / trigger volume", "", "Container", ToolDeckToolMode::Tool, false },
    { "instance", "Instance", "Place copies that share one source", "", "Copy", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_0_4 = {{
    { "ruler", "Ruler", "Click two points to measure a distance", "", "Ruler", ToolDeckToolMode::Tool, false },
    { "angle", "Angle", "Click three points to measure an angle", "", "TriangleRight", ToolDeckToolMode::Tool, false },
    { "area", "Area", "Click around a region to measure its area", "", "SquareDashed", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_0_5 = {{
    { "duplicate", "Duplicate", "Duplicate the selection", "Ctrl+D", "CopyPlus", ToolDeckToolMode::Command, false },
    { "group", "Group", "Group the selection", "Ctrl+G", "Group", ToolDeckToolMode::Command, false },
    { "isolate", "Isolate", "Show only the selection", "", "Focus", ToolDeckToolMode::Toggle, false },
    { "hide", "Hide", "Hide the selection", "H", "EyeOff", ToolDeckToolMode::Command, false },
    { "delete", "Delete", "Delete the selection", "Del", "Trash2", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_0_6 = {{
    { "focus-selection", "Focus selection", "Fit the view to the selection", "F", "ScanSearch", ToolDeckToolMode::Command, false },
    { "orbit", "Orbit", "Drag to orbit the view", "", "Orbit", ToolDeckToolMode::Tool, false },
    { "pan", "Pan", "Drag to pan the view", "", "Hand", ToolDeckToolMode::Tool, false },
    { "fly", "Fly", "Fly with WASD while holding the right button", "", "Navigation", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckGroupEntry, 7u> kGroups_0 = {{
    { "select", "Select", 1, kTools_0_0 },
    { "transform", "Transform", 1, kTools_0_1 },
    { "snap", "Snap", 2, kTools_0_2 },
    { "create", "Create", 3, kTools_0_3 },
    { "measure", "Measure", 4, kTools_0_4 },
    { "edit", "Edit", 3, kTools_0_5 },
    { "navigate", "Navigate", 5, kTools_0_6 },
}};

constexpr std::array<const char*, 7u> kDebug_0 = {{
    "Lit",
    "Unlit",
    "Wireframe",
    "Normals",
    "Lighting only",
    "Light complexity",
    "Overdraw",
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_1_0 = {{
    { "island", "Island", "Select whole UV islands (4)", "Q", "MousePointer2", ToolDeckToolMode::Tool, false },
    { "face", "Face", "Select faces", "3", "Square", ToolDeckToolMode::Tool, false },
    { "edge", "Edge", "Select edges", "2", "Slash", ToolDeckToolMode::Tool, false },
    { "vertex", "Vertex", "Select vertices", "1", "CircleDot", ToolDeckToolMode::Tool, false },
    { "layer", "Layer", "Select priority layers", "5", "Layers", ToolDeckToolMode::Tool, false },
    { "loop", "Loop", "Click an edge to select its quad loop", "", "IterationCw", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_1_1 = {{
    { "move", "Move", "Move islands", "W", "Move", ToolDeckToolMode::Tool, false },
    { "rotate", "Rotate", "Rotate islands", "E", "RotateCw", ToolDeckToolMode::Tool, false },
    { "scale", "Scale", "Scale islands", "R", "Scale3d", ToolDeckToolMode::Tool, false },
    { "flip", "Flip", "Mirror the selected islands", "", "FlipHorizontal2", ToolDeckToolMode::Command, false },
    { "turn-90", "Turn 90°", "Rotate selected UVs a quarter turn around their pivot", "", "RotateCwSquare", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_1_2 = {{
    { "auto-unwrap", "Auto unwrap", "Cut and unfold by angle", "U", "WandSparkles", ToolDeckToolMode::Command, false },
    { "planar", "Planar", "Project from one direction", "", "RectangleHorizontal", ToolDeckToolMode::Command, false },
    { "box", "Box", "Project from six sides", "", "Box", ToolDeckToolMode::Command, false },
    { "cylinder", "Cylinder", "Wrap around an axis", "", "Cylinder", ToolDeckToolMode::Command, false },
    { "sphere", "Sphere", "Wrap around a centre", "", "Earth", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_1_3 = {{
    { "mark-seam", "Mark seam", "Drag across edges to cut seams", "K", "Scissors", ToolDeckToolMode::Tool, false },
    { "clear-seam", "Clear seam", "Drag across seams to remove & weld them", "", "Eraser", ToolDeckToolMode::Tool, false },
    { "seams-from-islands", "Seams from islands", "Turn island borders into seams", "", "Waypoints", ToolDeckToolMode::Command, false },
    { "weld", "Weld", "Stitch selected seam boundaries together", "V", "Merge", ToolDeckToolMode::Command, false },
    { "split", "Split", "Split islands at the selection", "Y", "Split", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_1_4 = {{
    { "pack", "Pack", "Pack all islands into the square", "Ctrl+P", "LayoutGrid", ToolDeckToolMode::Command, false },
    { "align", "Align", "Line islands up", "", "AlignVerticalJustifyCenter", ToolDeckToolMode::Command, false },
    { "distribute", "Distribute", "Space islands evenly", "", "AlignHorizontalSpaceBetween", ToolDeckToolMode::Command, false },
    { "straighten", "Straighten", "Straighten an edge strip", "", "MoveHorizontal", ToolDeckToolMode::Command, false },
    { "stack-similar", "Stack similar", "Lay identical islands on top of each other", "", "Layers", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_1_5 = {{
    { "texel-density", "Texel density", "Read pixels per metre on hover", "", "Gauge", ToolDeckToolMode::Tool, false },
    { "match-density", "Match density", "Give the selection the same density", "", "Equal", ToolDeckToolMode::Command, false },
    { "checker", "Checker", "Show the checker on the surface", "", "Grid2x2", ToolDeckToolMode::Toggle, false },
    { "stretch", "Stretch", "Tint stretched faces", "", "Activity", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_1_6 = {{
    { "pin", "Pin", "Pin selected UVs so relax keeps them", "P", "Pin", ToolDeckToolMode::Command, false },
    { "unpin", "Unpin", "Release pinned UVs", "Alt+P", "PinOff", ToolDeckToolMode::Command, false },
    { "relax", "Relax", "Even out stretch around the pins", "", "Waves", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckGroupEntry, 7u> kGroups_1 = {{
    { "select", "Select", 1, kTools_1_0 },
    { "transform", "Transform", 1, kTools_1_1 },
    { "unwrap", "Unwrap", 1, kTools_1_2 },
    { "seams", "Seams", 2, kTools_1_3 },
    { "layout", "Layout", 2, kTools_1_4 },
    { "texel", "Texel density", 3, kTools_1_5 },
    { "pin", "Pin & relax", 3, kTools_1_6 },
}};

constexpr std::array<const char*, 6u> kDebug_1 = {{
    "Checker",
    "Islands",
    "Stretch - angle",
    "Stretch - area",
    "Texel density",
    "Overlaps",
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_2_0 = {{
    { "open-tab", "Open tab", "Open the active preset in a new document tab", "T", "SquarePlus", ToolDeckToolMode::Command, false },
    { "next-tab", "Next tab", "Switch to the next open material tab", "Tab", "ArrowRight", ToolDeckToolMode::Command, false },
    { "close-tab", "Close tab", "Close the active material tab", "W", "X", ToolDeckToolMode::Command, false },
    { "reset-preset", "Reset preset", "Reload the active preset from the library", "R", "RefreshCw", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_2_1 = {{
    { "albedo", "Albedo", "Isolate base albedo on the specimen", "", "Droplet", ToolDeckToolMode::Tool, false },
    { "roughness", "Roughness", "Isolate surface roughness", "", "CircleDashed", ToolDeckToolMode::Tool, false },
    { "metallic", "Metallic", "Isolate metalness weight", "", "Gem", ToolDeckToolMode::Tool, false },
    { "normals", "Normals", "Isolate world-space shading normal", "", "Waves", ToolDeckToolMode::Tool, false },
    { "glow", "Glow", "Isolate incandescent / plasma emission", "", "Sun", ToolDeckToolMode::Tool, false },
    { "opacity", "Opacity", "Isolate surface opacity", "", "Blend", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_2_2 = {{
    { "add-procedural", "Procedural layer", "Append a Voronoi procedural field layer", "", "Sparkles", ToolDeckToolMode::Command, false },
    { "add-transition", "Transition layer", "Append a Finish A to B sweep layer", "", "Blend", ToolDeckToolMode::Command, false },
    { "remove-layer", "Remove layer", "Remove the selected layer from the stack", "", "Trash2", ToolDeckToolMode::Command, false },
    { "toggle-visible", "Layer visible", "Toggle visibility of the selected layer", "", "Eye", ToolDeckToolMode::Toggle, false },
    { "toggle-solo", "Solo layer", "Solo the selected layer", "", "Pin", ToolDeckToolMode::Toggle, false },
    { "recompile", "Recompile", "Recompile the dynamic layer stack signature", "", "RefreshCw", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_2_3 = {{
    { "playback", "Playback", "Run or pause the dynamic material clock", "K", "Play", ToolDeckToolMode::Toggle, false },
    { "impact-pulse", "Impact pulse", "Trigger a geodesic impact ripple on the specimen", "J", "Zap", ToolDeckToolMode::Command, false },
    { "step-transition", "Step transition", "Drive external transition sweep +10%", "N", "StepForward", ToolDeckToolMode::Command, false },
    { "reset-clock", "Reset clock", "Rewind playback clock to zero", "", "RotateCcw", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_2_4 = {{
    { "sphere", "Sphere", "Preview on calibrated shaderball pedestal", "", "Circle", ToolDeckToolMode::Tool, false },
    { "cloth", "Cloth", "Preview on draped cloth wave sheet", "", "Waves", ToolDeckToolMode::Tool, false },
    { "cube", "Cube", "Preview on beveled studio box", "", "Box", ToolDeckToolMode::Tool, false },
    { "plane", "Plane", "Preview on flat turntable plane", "", "Square", ToolDeckToolMode::Tool, false },
    { "fit-view", "Fit view", "Reset turntable orbit and distance", "F", "ScanSearch", ToolDeckToolMode::Command, false },
    { "uv-checker", "UV checker", "Overlay procedural UV checker on specimen", "U", "LayoutGrid", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_2_5 = {{
    { "browse", "Browse", "Open the material library browser", "", "Library", ToolDeckToolMode::Command, false },
    { "next-preset", "Next preset", "Load the next preset in the dynamic repository", "I", "Repeat", ToolDeckToolMode::Command, false },
    { "duplicate", "Duplicate", "Duplicate the active recipe into a new tab", "", "Copy", ToolDeckToolMode::Command, false },
    { "save-preset", "Save preset", "Serialize active recipe to .fmaterial", "", "Save", ToolDeckToolMode::Command, false },
    { "load-preset", "Reload saved", "Reload the last saved .fmaterial recipe", "", "Folder", ToolDeckToolMode::Command, false },
    { "bake-channels", "Bake channels", "Bake static OpenPBR channel snapshots", "B", "Flame", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckGroupEntry, 6u> kGroups_2 = {{
    { "assign", "Tabs", 1, kTools_2_0 },
    { "channels", "Channels", 1, kTools_2_1 },
    { "layers", "Layers", 2, kTools_2_2 },
    { "dynamics", "Dynamics", 2, kTools_2_3 },
    { "preview", "Preview", 3, kTools_2_4 },
    { "library", "Library", 4, kTools_2_5 },
}};

constexpr std::array<const char*, 8u> kDebug_2 = {{
    "Final",
    "Albedo",
    "Roughness",
    "Metallic",
    "Normals",
    "Glow",
    "Opacity",
    "UV checker",
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_3_0 = {{
    { "brush", "Brush", "Paint the active channels", "B", "Brush", ToolDeckToolMode::Tool, false },
    { "eraser", "Eraser", "Erase back to the layer below", "E", "Eraser", ToolDeckToolMode::Tool, false },
    { "soften", "Soften", "Soften edges", "S", "Droplet", ToolDeckToolMode::Tool, false },
    { "fill", "Fill", "Fill an island or the whole layer", "F", "PaintBucket", ToolDeckToolMode::Tool, false },
    { "picker", "Picker", "Pick colour and amounts", "I", "Pipette", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_3_1 = {{
    { "smudge", "Smudge", "Push paint along the stroke", "", "Fingerprint", ToolDeckToolMode::Tool, false },
    { "clone", "Clone", "Copy paint from one place to another", "", "Stamp", ToolDeckToolMode::Tool, false },
    { "blur", "Blur", "Blur under the brush", "", "Droplets", ToolDeckToolMode::Tool, false },
    { "sharpen", "Sharpen", "Sharpen under the brush", "", "Diamond", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_3_2 = {{
    { "round", "Round", "Soft round tip", "", "Circle", ToolDeckToolMode::Tool, false },
    { "chisel", "Chisel", "Flat chisel tip", "", "RectangleHorizontal", ToolDeckToolMode::Tool, false },
    { "chalk", "Chalk", "Grainy chalk tip", "", "Brush", ToolDeckToolMode::Tool, false },
    { "splatter", "Splatter", "Splatter tip", "", "SprayCan", ToolDeckToolMode::Tool, false },
    { "sponge", "Sponge", "Sponge tip", "", "Cloud", ToolDeckToolMode::Tool, false },
    { "brush-studio", "Brush studio", "Open Brush Studio presets & dynamics", "", "SlidersHorizontal", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_3_3 = {{
    { "colour", "Colour", "Paint into albedo", "", "Droplet", ToolDeckToolMode::Toggle, true },
    { "roughness", "Roughness", "Paint into roughness", "", "CircleDashed", ToolDeckToolMode::Toggle, true },
    { "metallic", "Metallic", "Paint into metallic", "", "Gem", ToolDeckToolMode::Toggle, true },
    { "height", "Height", "Paint into height", "", "Mountain", ToolDeckToolMode::Toggle, true },
}};

constexpr std::array<ToolDeckToolEntry, 8u> kTools_3_4 = {{
    { "stencil", "Stencil", "Paint through a lattice stencil", "", "Image", ToolDeckToolMode::Tool, false },
    { "decal", "Decal", "Stamp an image onto the surface", "", "Sticker", ToolDeckToolMode::Tool, false },
    { "mirror", "Mirror", "Mirror strokes across U", "", "FlipHorizontal", ToolDeckToolMode::Toggle, false },
    { "line", "Line", "Click two points for a straight stroke", "", "PenLine", ToolDeckToolMode::Tool, false },
    { "gradient", "3D Gradient", "Place 3D gradient points", "D", "Blend", ToolDeckToolMode::Tool, false },
    { "curve", "3D Curve", "Lay strokes along a surface curve", "U", "Spline", ToolDeckToolMode::Tool, false },
    { "text", "Text", "Place text stamps on the surface", "T", "Type", ToolDeckToolMode::Tool, false },
    { "move", "Move", "Drag layer dabs & stamps in UV space", "M", "Move", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 7u> kTools_3_5 = {{
    { "curvature-mask", "Curvature mask", "Attach edge-curvature mask to layer", "", "Activity", ToolDeckToolMode::Command, false },
    { "occlusion-mask", "Occlusion mask", "Attach crevice-occlusion mask to layer", "", "Cloud", ToolDeckToolMode::Command, false },
    { "edge-wear", "Edge wear layer", "Add procedural edge-wear generator layer", "", "Sparkles", ToolDeckToolMode::Command, false },
    { "dirt", "Dirt layer", "Add procedural crevice-dirt generator layer", "", "Droplets", ToolDeckToolMode::Command, false },
    { "top-dust", "Top dust", "Attach upward-face dust mask to layer", "", "Sunrise", ToolDeckToolMode::Command, false },
    { "toggle-mask", "Toggle mask", "Attach or remove mask on selected layer", "", "CircleDashed", ToolDeckToolMode::Command, false },
    { "invert-mask", "Invert mask", "Invert the selected layer mask", "", "RefreshCw", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 9u> kTools_3_6 = {{
    { "new-layer", "New layer", "Add a paint layer", "", "Layers", ToolDeckToolMode::Command, false },
    { "fill-layer", "Fill layer", "Add a fill layer", "", "PaintBucket", ToolDeckToolMode::Command, false },
    { "material-layer", "Material layer", "Add a procedural material layer", "", "Droplet", ToolDeckToolMode::Command, false },
    { "group", "Group", "Add a layer folder", "", "Folder", ToolDeckToolMode::Command, false },
    { "merge-down", "Merge down", "Merge into the layer below", "", "Merge", ToolDeckToolMode::Command, false },
    { "duplicate", "Duplicate", "Duplicate the selected layer", "", "Copy", ToolDeckToolMode::Command, false },
    { "delete", "Delete", "Delete the selected layer", "Del", "Trash2", ToolDeckToolMode::Command, false },
    { "undo", "Undo", "Undo last paint edit", "Ctrl+Z", "RotateCcw", ToolDeckToolMode::Command, false },
    { "redo", "Redo", "Redo last paint edit", "Ctrl+Shift+Z", "RotateCw", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckGroupEntry, 7u> kGroups_3 = {{
    { "paint", "Paint", 1, kTools_3_0 },
    { "retouch", "Retouch", 2, kTools_3_1 },
    { "tip", "Tip", 2, kTools_3_2 },
    { "channels", "Channels", 1, kTools_3_3 },
    { "project", "Projection", 3, kTools_3_4 },
    { "masks", "Smart masks", 3, kTools_3_5 },
    { "layers", "Layers", 4, kTools_3_6 },
}};

constexpr std::array<const char*, 7u> kDebug_3 = {{
    "Final",
    "Albedo",
    "Roughness",
    "Metallic",
    "Height",
    "Mask",
    "Wireframe",
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_4_0 = {{
    { "select", "Select", "Select, move and marquee vector layers", "V", "MousePointer2", ToolDeckToolMode::Tool, false },
    { "pan", "Pan", "Pan the pattern canvas", "H", "Hand", ToolDeckToolMode::Tool, false },
    { "curve", "Curve", "Draw smooth cubic spline contours", "U", "Spline", ToolDeckToolMode::Tool, false },
    { "pen", "Pen", "Author Bezier knots and handles", "P", "PenTool", ToolDeckToolMode::Tool, false },
    { "edit-points", "Edit points", "Edit anchors and handles on the selected path", "A", "PenLine", ToolDeckToolMode::Tool, false },
    { "point-gradient", "Point gradient", "Place and weight numbered point-field pins", "F", "Pipette", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 8u> kTools_4_1 = {{
    { "square", "Rectangle", "Draw a rectangle motif layer", "R", "Square", ToolDeckToolMode::Tool, false },
    { "circle", "Circle", "Draw an ellipse or circle motif layer", "O", "Circle", ToolDeckToolMode::Tool, false },
    { "diamond", "Diamond", "Draw a diamond motif layer", "D", "Diamond", ToolDeckToolMode::Tool, false },
    { "triangle", "Triangle", "Draw a triangle motif layer", "T", "TriangleRight", ToolDeckToolMode::Tool, false },
    { "star", "Star", "Draw a five-point star motif layer", "S", "Sparkles", ToolDeckToolMode::Tool, false },
    { "hexagon", "Hexagon", "Draw a hexagon motif layer", "G", "Hexagon", ToolDeckToolMode::Tool, false },
    { "stripe", "Stripe", "Draw a linear stripe bar motif layer", "L", "RectangleHorizontal", ToolDeckToolMode::Tool, false },
    { "text", "Text block", "Author a typographic vector layer", "X", "Type", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 8u> kTools_4_2 = {{
    { "noise-scale", "Noise scale", "Toggle FBM/Perlin scale and tint modulation on the selected layer", "", "AudioWaveform", ToolDeckToolMode::Toggle, false },
    { "grid-array", "Grid array", "Toggle grid, brick, hex or half-drop array on the selected layer", "", "Grid2x2", ToolDeckToolMode::Toggle, false },
    { "radial-array", "Radial array", "Toggle radial ring repetition on the selected layer", "", "Orbit", ToolDeckToolMode::Toggle, false },
    { "mirror", "Mirror symmetry", "Toggle X/Y/quad mirror symmetry on the selected layer", "", "FlipHorizontal2", ToolDeckToolMode::Toggle, false },
    { "inset-echo", "Inset echo", "Toggle inset echo copies on the selected layer", "", "CircleDot", ToolDeckToolMode::Toggle, false },
    { "scatter", "Scatter", "Toggle position/rotation jitter and dropout on the selected layer", "", "Dices", ToolDeckToolMode::Toggle, false },
    { "domain-warp", "Domain warp", "Toggle wave/swirl/curl/pinch warp on the selected layer", "", "Waves", ToolDeckToolMode::Toggle, false },
    { "bevel-wear", "Bevel wear", "Toggle bevel and edge chip wear relief on the selected layer", "", "Shield", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_4_3 = {{
    { "fill", "Fill enabled", "Toggle interior fill on the selected vector layer", "", "PaintBucket", ToolDeckToolMode::Toggle, false },
    { "mirror-layer", "Flip layer", "Mirror the selected layer geometry across its horizontal centreline", "", "FlipHorizontal", ToolDeckToolMode::Command, false },
    { "swap-colours", "Swap colours", "Swap primary and secondary fill tints on the selected layer", "", "ArrowLeftRight", ToolDeckToolMode::Command, false },
    { "randomise", "Randomise", "Reroll a harmonious fill palette on the selected layer", "", "Dices", ToolDeckToolMode::Command, false },
    { "mask", "Layer mask", "Toggle the procedural mask on the selected layer", "", "SquareDashed", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 10u> kTools_4_4 = {{
    { "add-motif", "Motif layer", "Append a motif layer to the stack", "", "Plus", ToolDeckToolMode::Command, false },
    { "add-type", "Type layer", "Append a typographic layer to the stack", "", "Type", ToolDeckToolMode::Command, false },
    { "add-wash", "Gradient wash", "Append a gradient wash layer to the stack", "", "Droplet", ToolDeckToolMode::Command, false },
    { "add-folder", "Folder", "Append a stack folder", "", "Folder", ToolDeckToolMode::Command, false },
    { "duplicate", "Duplicate", "Duplicate the selected layer", "", "Copy", ToolDeckToolMode::Command, false },
    { "move-up", "Raise layer", "Move the selected layer up in the visual stack", "", "ChevronUp", ToolDeckToolMode::Command, false },
    { "move-down", "Lower layer", "Move the selected layer down in the visual stack", "", "ChevronDown", ToolDeckToolMode::Command, false },
    { "delete", "Delete layer", "Remove the selected layer", "", "Trash2", ToolDeckToolMode::Command, false },
    { "undo", "Undo", "Step back through vector history", "", "RotateCcw", ToolDeckToolMode::Command, false },
    { "redo", "Redo", "Step forward through vector history", "", "RotateCw", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 7u> kTools_4_5 = {{
    { "resolution", "Resolution", "Cycle document resolution 512 / 1024 / 2048 / 4096 px", "", "Scaling", ToolDeckToolMode::Command, false },
    { "tile-preview", "Seamless 2x2", "Preview the seamless 2x2 tiled composite", "", "Grid2x2", ToolDeckToolMode::Toggle, false },
    { "ghost-tiles", "Tile borders", "Show ghost tile borders on the canvas", "", "SquareDashed", ToolDeckToolMode::Toggle, false },
    { "save-vectorspace", "Save .VectorSpace", "Persist the editable vector document", "", "Save", ToolDeckToolMode::Command, false },
    { "export-svg", "Export SVG", "Write the vector document to SVG", "", "FileImage", ToolDeckToolMode::Command, false },
    { "export-png", "Export PNG", "Rasterize the document to an RGBA PNG", "", "Image", ToolDeckToolMode::Command, false },
    { "send-paint", "Use in Paint", "Publish the pattern tile to Texture Paint", "", "Paintbrush", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckGroupEntry, 6u> kGroups_4 = {{
    { "select", "Vector", 1, kTools_4_0 },
    { "shapes", "Motifs", 1, kTools_4_1 },
    { "modifiers", "Modifiers", 2, kTools_4_2 },
    { "colour", "Colour", 2, kTools_4_3 },
    { "layers", "Layers", 3, kTools_4_4 },
    { "output", "Output", 3, kTools_4_5 },
}};

constexpr std::array<const char*, 7u> kDebug_4 = {{
    "Vector / SVG",
    "Seamless 2x2",
    "Stacked PBR tile",
    "Albedo",
    "Roughness",
    "Height",
    "Normal",
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_5_0 = {{
    { "select", "Select", "Select, move and marquee stamp vector layers", "V", "MousePointer2", ToolDeckToolMode::Tool, false },
    { "pan", "Pan", "Pan the stamp canvas", "H", "Hand", ToolDeckToolMode::Tool, false },
    { "curve", "Curve", "Draw smooth cubic stamp contours", "U", "Spline", ToolDeckToolMode::Tool, false },
    { "pen", "Pen", "Author Bezier stamp outlines", "P", "PenTool", ToolDeckToolMode::Tool, false },
    { "edit-points", "Edit points", "Edit anchors and handles on the selected stamp path", "A", "PenLine", ToolDeckToolMode::Tool, false },
    { "point-gradient", "Point gradient", "Place point-field gradient pins on the stamp", "F", "Pipette", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 8u> kTools_5_1 = {{
    { "square", "Rectangle", "Draw a rectangular stamp tip", "R", "Square", ToolDeckToolMode::Tool, false },
    { "circle", "Circle", "Draw a round or elliptical stamp tip", "O", "Circle", ToolDeckToolMode::Tool, false },
    { "diamond", "Diamond", "Draw a diamond stamp tip", "D", "Diamond", ToolDeckToolMode::Tool, false },
    { "triangle", "Triangle", "Draw a triangular stamp tip", "T", "TriangleRight", ToolDeckToolMode::Tool, false },
    { "star", "Star", "Draw a faceted star stamp tip", "S", "Sparkles", ToolDeckToolMode::Tool, false },
    { "hexagon", "Hexagon", "Draw a hexagonal fastener stamp tip", "G", "Hexagon", ToolDeckToolMode::Tool, false },
    { "stripe", "Stripe", "Draw a stencil stripe bar", "L", "RectangleHorizontal", ToolDeckToolMode::Tool, false },
    { "text", "Text block", "Author a typographic stamp", "X", "Type", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_5_2 = {{
    { "printed-dye", "Printed dye", "Matte pigment surface channels", "", "Droplet", ToolDeckToolMode::Command, false },
    { "woven-cotton", "Woven cotton", "Dry woven textile roughness and relief", "", "LayoutGrid", ToolDeckToolMode::Command, false },
    { "cut-pile-wool", "Cut-pile wool", "Soft high-roughness fibrous relief", "", "Waves", ToolDeckToolMode::Command, false },
    { "glazed-ceramic", "Glazed ceramic", "Clearcoat ceramic glaze channels", "", "Disc", ToolDeckToolMode::Command, false },
    { "metal-inlay", "Metal inlay", "Metallic stamped foil channels", "", "Gem", ToolDeckToolMode::Command, false },
    { "embossed-rubber", "Embossed rubber", "Raised matte rubber relief", "", "Layers", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 8u> kTools_5_3 = {{
    { "noise-scale", "Noise scale", "Toggle grain modulation on the stamp layer", "", "AudioWaveform", ToolDeckToolMode::Toggle, false },
    { "grid-array", "Grid array", "Toggle stamp tip array repetition", "", "Grid2x2", ToolDeckToolMode::Toggle, false },
    { "radial-array", "Radial array", "Toggle radial rosette repetition", "", "Orbit", ToolDeckToolMode::Toggle, false },
    { "mirror", "Mirror symmetry", "Toggle symmetric crest mirroring", "", "FlipHorizontal2", ToolDeckToolMode::Toggle, false },
    { "inset-echo", "Inset echo", "Toggle concentric inset outline echoes", "", "CircleDot", ToolDeckToolMode::Toggle, false },
    { "scatter", "Scatter", "Toggle distressed scatter and dropout", "", "Dices", ToolDeckToolMode::Toggle, false },
    { "domain-warp", "Domain warp", "Toggle organic warp distortion", "", "Waves", ToolDeckToolMode::Toggle, false },
    { "bevel-wear", "Bevel wear", "Toggle bevel and edge chip wear", "", "Shield", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 10u> kTools_5_4 = {{
    { "add-motif", "Motif layer", "Append a stamp motif layer", "", "Plus", ToolDeckToolMode::Command, false },
    { "add-type", "Type layer", "Append a typographic stamp layer", "", "Type", ToolDeckToolMode::Command, false },
    { "add-wash", "Gradient wash", "Append a gradient wash layer", "", "Droplet", ToolDeckToolMode::Command, false },
    { "add-folder", "Folder", "Append a stack folder", "", "Folder", ToolDeckToolMode::Command, false },
    { "duplicate", "Duplicate", "Duplicate the selected layer", "", "Copy", ToolDeckToolMode::Command, false },
    { "mask", "Layer mask", "Toggle the procedural mask on the selected layer", "", "SquareDashed", ToolDeckToolMode::Toggle, false },
    { "swap-colours", "Swap colours", "Swap primary and secondary fill tints", "", "ArrowLeftRight", ToolDeckToolMode::Command, false },
    { "delete", "Delete layer", "Remove the selected layer", "", "Trash2", ToolDeckToolMode::Command, false },
    { "undo", "Undo", "Step back through stamp history", "", "RotateCcw", ToolDeckToolMode::Command, false },
    { "redo", "Redo", "Step forward through stamp history", "", "RotateCw", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_5_5 = {{
    { "resolution", "Resolution", "Cycle stamp resolution 512 / 1024 / 2048 / 4096 px", "", "Scaling", ToolDeckToolMode::Command, false },
    { "save-stamp", "Save stamp", "Persist the editable .VectorSpace stamp", "", "Save", ToolDeckToolMode::Command, false },
    { "export-svg", "Export SVG", "Write the stamp outline to SVG", "", "FileImage", ToolDeckToolMode::Command, false },
    { "export-png", "Export PNG", "Rasterize the stamp tip to an RGBA PNG", "", "Image", ToolDeckToolMode::Command, false },
    { "browse", "Browse library", "Open starter stamps and SVG files in Content Browser", "", "Library", ToolDeckToolMode::Command, false },
    { "use-stamp", "Use Stamp", "Publish the stamp tip to Texture Paint", "", "Stamp", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckGroupEntry, 6u> kGroups_5 = {{
    { "select", "Vector", 1, kTools_5_0 },
    { "tip", "Tip shapes", 1, kTools_5_1 },
    { "finish", "Finish", 2, kTools_5_2 },
    { "modifiers", "Modifiers", 2, kTools_5_3 },
    { "layers", "Layers", 3, kTools_5_4 },
    { "library", "Library", 3, kTools_5_5 },
}};

constexpr std::array<const char*, 6u> kDebug_5 = {{
    "Vector / Stamp tip",
    "Albedo",
    "Height relief",
    "Opacity silhouette",
    "Normal",
    "Roughness",
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_6_0 = {{
    { "high-to-low", "High to low", "Re-sync high/low study pair onto GPU", "", "ArrowDownUp", ToolDeckToolMode::Command, false },
    { "cage", "Cage", "Show ray projection cage shell", "", "Boxes", ToolDeckToolMode::Toggle, false },
    { "fit-cage", "Fit cage", "Fit cage offset to study bounds", "", "Scan", ToolDeckToolMode::Command, false },
    { "ray-distance", "Ray distance", "Cycle AO max ray search distance", "", "Ruler", ToolDeckToolMode::Command, false },
    { "high-wire", "High wire", "Overlay high-poly silhouette wireframe", "", "Box", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 9u> kTools_6_1 = {{
    { "occlusion", "Occlusion", "Ambient occlusion", "", "Cloud", ToolDeckToolMode::Toggle, false },
    { "curvature", "Curvature", "Convex and concave edges", "", "Activity", ToolDeckToolMode::Toggle, false },
    { "cavity", "Cavity", "Small crevices", "", "CircleDashed", ToolDeckToolMode::Toggle, false },
    { "convexity", "Convexity", "Raised areas", "", "Circle", ToolDeckToolMode::Toggle, false },
    { "edge-wear", "Edge wear", "Worn edges", "", "Sparkles", ToolDeckToolMode::Toggle, false },
    { "dirt", "Dirt", "Dirt in low areas", "", "Droplets", ToolDeckToolMode::Toggle, false },
    { "dust", "Dust", "Dust on upward faces", "", "Cloud", ToolDeckToolMode::Toggle, false },
    { "thickness", "Thickness", "Wall thickness", "", "Layers", ToolDeckToolMode::Toggle, false },
    { "bevel-mask", "Bevel mask", "Bevelled edges", "", "Diamond", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 10u> kTools_6_2 = {{
    { "tangent-normal", "Tangent normal", "High-to-low tangent normals", "", "Compass", ToolDeckToolMode::Toggle, true },
    { "world-normal", "World normal", "Normals in world space", "", "Waves", ToolDeckToolMode::Toggle, false },
    { "model-normal", "Model normal", "Normals in object space", "", "Orbit", ToolDeckToolMode::Toggle, false },
    { "bent-normal", "Bent normal", "Unoccluded average ray direction", "", "Sun", ToolDeckToolMode::Toggle, true },
    { "height", "Height", "High-to-low displacement height", "", "Mountain", ToolDeckToolMode::Toggle, true },
    { "position", "Position", "World position in the level", "", "Crosshair", ToolDeckToolMode::Toggle, false },
    { "uv-island", "UV island", "One colour per island", "", "LayoutGrid", ToolDeckToolMode::Toggle, false },
    { "part-id", "Part ID", "One colour per mesh part/material", "", "Puzzle", ToolDeckToolMode::Toggle, false },
    { "wireframe", "Wireframe", "UV edges on the texture", "", "Hexagon", ToolDeckToolMode::Toggle, false },
    { "volume-sdf", "Volume SDF", "3D signed distance volume (.fvol)", "", "Boxes", ToolDeckToolMode::Toggle, true },
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_6_3 = {{
    { "resolution", "Resolution", "Cycle 256 / 512 / 1024 / 2048 px", "", "Scan", ToolDeckToolMode::Command, false },
    { "padding", "Padding", "Cycle UV gutter dilation pixels", "", "SquareDashed", ToolDeckToolMode::Command, false },
    { "format", "Format", "Switch export encoding: PNG map / .fvol volume", "", "FileImage", ToolDeckToolMode::Command, false },
    { "export", "Export", "Write the inspected map (or .fvol) to disk", "", "Download", ToolDeckToolMode::Command, false },
    { "send-to-paint", "Send to Paint", "Transfer AO / curvature / normals into Paint", "", "Brush", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_6_4 = {{
    { "bake-all", "Bake all", "Bake every enabled channel", "Ctrl+B", "Flame", ToolDeckToolMode::Command, false },
    { "bake-selected", "Bake selected", "Bake only the selected channel", "", "Zap", ToolDeckToolMode::Command, false },
    { "stop", "Stop", "Stop the running bake", "", "OctagonX", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_6_5 = {{
    { "compare", "Compare", "Split view: before and after", "", "Columns2", ToolDeckToolMode::Toggle, false },
    { "solo-channel", "Solo channel", "Show one channel alone", "", "Eye", ToolDeckToolMode::Toggle, false },
    { "histogram", "Histogram", "Show the channel histogram", "", "ChartColumn", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckGroupEntry, 6u> kGroups_6 = {{
    { "source", "Source", 1, kTools_6_0 },
    { "masks", "Masks", 1, kTools_6_1 },
    { "geometry", "Geometry", 2, kTools_6_2 },
    { "output", "Output", 3, kTools_6_3 },
    { "run", "Bake", 1, kTools_6_4 },
    { "inspect", "Inspect", 4, kTools_6_5 },
}};

constexpr std::array<const char*, 6u> kDebug_6 = {{
    "Result",
    "Low",
    "High",
    "Cage",
    "Ray hits",
    "Errors",
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_7_0 = {{
    { "select", "Select", "Inspect fractured cells", "Q", "MousePointer2", ToolDeckToolMode::Tool, false },
    { "aim-impact", "Aim impact", "Arm impact reticle; click the solid to strike", "", "Zap", ToolDeckToolMode::Tool, false },
    { "orbit", "Orbit", "Drag to orbit the turntable", "", "Orbit", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_7_1 = {{
    { "baked", "Baked", "Precomputed partition cells", "", "Box", ToolDeckToolMode::Tool, false },
    { "realtime", "Realtime", "Realtime fracture partition", "", "Sparkles", ToolDeckToolMode::Tool, false },
    { "run-partition", "Run partition", "Execute fracture partition on the active specimen", "Space", "Play", ToolDeckToolMode::Command, false },
    { "simulate", "Simulate", "Play or pause the Jolt destruction timeline", "Shift+2", "Play", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_7_2 = {{
    { "explode", "Explode cells", "Separate cells to inspect fracture faces", "", "Move3d", ToolDeckToolMode::Toggle, false },
    { "seams", "Cell seams", "Filter Outliner to seam cells", "", "LayoutGrid", ToolDeckToolMode::Toggle, false },
    { "wireframe", "Wireframe", "Overlay triangle edges on cells", "", "Boxes", ToolDeckToolMode::Toggle, false },
    { "collision-shapes", "Collision shapes", "Draw Jolt convex hull / exact collider wireframes", "", "Box", ToolDeckToolMode::Toggle, false },
    { "wavefronts", "Wavefronts", "Draw LEFM crack wavefronts and Voronoi seeds", "", "Sparkles", ToolDeckToolMode::Toggle, false },
    { "ground-grid", "Ground grid", "Draw the Z=0 studio reference floor grid", "", "Grid2x2", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_7_3 = {{
    { "reset-view", "Reset view", "Reset turntable camera", "F", "ScanSearch", ToolDeckToolMode::Command, false },
    { "view-top", "Top view", "Align turntable camera from above", "", "ArrowDown", ToolDeckToolMode::Command, false },
    { "view-front", "Front view", "Align turntable camera from the front", "", "Video", ToolDeckToolMode::Command, false },
    { "view-right", "Right view", "Align turntable camera from the right side", "", "ArrowLeftRight", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckGroupEntry, 4u> kGroups_7 = {{
    { "select", "Select", 1, kTools_7_0 },
    { "partition", "Partition", 1, kTools_7_1 },
    { "inspect", "Inspect", 2, kTools_7_2 },
    { "navigate", "Navigate", 3, kTools_7_3 },
}};

constexpr std::array<const char*, 4u> kDebug_7 = {{
    "OpenPBR",
    "Energy",
    "Cells",
    "Normals",
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_8_0 = {{
    { "static", "Static", "Selection never moves", "", "Anchor", ToolDeckToolMode::Tool, false },
    { "dynamic", "Dynamic", "Selection simulates", "", "Box", ToolDeckToolMode::Tool, false },
    { "kinematic", "Kinematic", "Animated, pushes others", "", "Move", ToolDeckToolMode::Tool, false },
    { "trigger", "Trigger", "Detects overlap, no collision", "", "ScanLine", ToolDeckToolMode::Tool, false },
    { "remove-body", "Remove body", "Remove physics from the selection", "", "CircleMinus", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_8_1 = {{
    { "box-collider", "Box collider", "Fit a box", "", "Square", ToolDeckToolMode::Tool, false },
    { "sphere-collider", "Sphere collider", "Fit a sphere", "", "Circle", ToolDeckToolMode::Tool, false },
    { "capsule-collider", "Capsule collider", "Fit a capsule", "", "Cylinder", ToolDeckToolMode::Tool, false },
    { "convex-hull", "Convex hull", "Wrap a convex hull", "", "Hexagon", ToolDeckToolMode::Tool, false },
    { "auto-fit", "Auto fit", "Pick the tightest proxy", "", "Scan", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 7u> kTools_8_2 = {{
    { "hinge", "Hinge", "Rotate about one axis", "J", "RotateCcw", ToolDeckToolMode::Tool, false },
    { "ball", "Ball", "Rotate freely about a point", "", "CircleDot", ToolDeckToolMode::Tool, false },
    { "slider", "Slider", "Slide along one axis", "", "MoveHorizontal", ToolDeckToolMode::Tool, false },
    { "fixed", "Fixed", "Weld two bodies", "", "Lock", ToolDeckToolMode::Tool, false },
    { "spring", "Spring", "Spring between two bodies", "", "Waves", ToolDeckToolMode::Tool, false },
    { "rope", "Rope", "Distance limit, slack allowed", "", "Cable", ToolDeckToolMode::Tool, false },
    { "motor", "Motor", "Drive a hinge or slider", "", "Cog", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_8_3 = {{
    { "link-bodies", "Link bodies", "Click two bodies to connect them", "", "Link", ToolDeckToolMode::Tool, false },
    { "remove-constraint", "Remove constraint", "Remove the selected constraint", "Del", "Unlink", ToolDeckToolMode::Command, false },
    { "limits", "Limits", "Drag the angle or distance limits", "", "Gauge", ToolDeckToolMode::Tool, false },
    { "axis", "Axis", "Drag the constraint axis", "", "Axis3d", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_8_4 = {{
    { "mass", "Mass", "Mass or density", "", "Weight", ToolDeckToolMode::Tool, false },
    { "centre-of-mass", "Centre of mass", "Drag the centre of mass", "", "Crosshair", ToolDeckToolMode::Tool, false },
    { "friction", "Friction", "Friction and bounce", "", "Grip", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_8_5 = {{
    { "step", "Step", "Advance one step", "", "StepForward", ToolDeckToolMode::Command, false },
    { "simulate", "Simulate", "Run the simulation in the viewport", "Space", "Play", ToolDeckToolMode::Toggle, false },
    { "reset", "Reset", "Back to the start pose", "", "RotateCcw", ToolDeckToolMode::Command, false },
    { "capture-run", "Capture run", "Keep the result for playback", "", "Disc", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckGroupEntry, 6u> kGroups_8 = {{
    { "bodies", "Bodies", 1, kTools_8_0 },
    { "colliders", "Colliders", 1, kTools_8_1 },
    { "constraints", "Add constraint", 1, kTools_8_2 },
    { "edit", "Edit constraint", 2, kTools_8_3 },
    { "mass", "Mass", 3, kTools_8_4 },
    { "simulate", "Simulate", 1, kTools_8_5 },
}};

constexpr std::array<const char*, 6u> kDebug_8 = {{
    "Lit",
    "Colliders",
    "Constraints",
    "Contacts",
    "Sleeping",
    "Mass",
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_9_0 = {{
    { "point-source", "Point source", "Click to place a sound source", "", "Speaker", ToolDeckToolMode::Tool, false },
    { "ambient-zone", "Ambient zone", "Drag out an ambient zone", "", "Radio", ToolDeckToolMode::Tool, false },
    { "spline-source", "Spline source", "Sound along a path (river, road)", "", "Spline", ToolDeckToolMode::Tool, false },
    { "remove-source", "Remove source", "Remove the selected source", "", "VolumeX", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 2u> kTools_9_1 = {{
    { "receiver", "Receiver", "Place where the scene is heard from", "", "Ear", ToolDeckToolMode::Tool, false },
    { "follow-camera", "Follow camera", "Receiver follows the camera", "", "Video", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_9_2 = {{
    { "attenuation", "Attenuation", "Drag the fall-off radius", "", "CircleDashed", ToolDeckToolMode::Tool, false },
    { "cone", "Cone", "Drag the cone angle", "", "Cone", ToolDeckToolMode::Tool, false },
    { "occluder", "Occluder", "Mark walls that block sound", "", "BrickWall", ToolDeckToolMode::Tool, false },
    { "reverb-zone", "Reverb zone", "Drag out a reverb zone", "", "Waves", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_9_3 = {{
    { "bus", "Bus", "Route the source to a bus", "", "SlidersHorizontal", ToolDeckToolMode::Tool, false },
    { "mute", "Mute", "Mute the selection", "", "VolumeX", ToolDeckToolMode::Toggle, false },
    { "solo", "Solo", "Hear only the selection", "", "Headphones", ToolDeckToolMode::Toggle, false },
    { "duck", "Duck", "Lower others while this plays", "", "TrendingDown", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_9_4 = {{
    { "play", "Play", "Play the scene audio", "Space", "Play", ToolDeckToolMode::Toggle, false },
    { "loop", "Loop", "Loop playback", "", "Repeat", ToolDeckToolMode::Toggle, false },
    { "scrub", "Scrub", "Drag to scrub", "", "AudioLines", ToolDeckToolMode::Tool, false },
    { "marker", "Marker", "Drop a marker", "", "Bookmark", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_9_5 = {{
    { "meter", "Meter", "Loudness meter", "", "Gauge", ToolDeckToolMode::Toggle, false },
    { "spectrum", "Spectrum", "Frequency spectrum", "", "AudioWaveform", ToolDeckToolMode::Toggle, false },
    { "sound-rays", "Sound rays", "Show traced sound paths", "", "Radar", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckGroupEntry, 6u> kGroups_9 = {{
    { "sources", "Sources", 1, kTools_9_0 },
    { "receiver", "Receiver", 2, kTools_9_1 },
    { "shape", "Shape", 1, kTools_9_2 },
    { "mix", "Mix", 2, kTools_9_3 },
    { "listen", "Listen", 1, kTools_9_4 },
    { "analyse", "Analyse", 3, kTools_9_5 },
}};

constexpr std::array<const char*, 6u> kDebug_9 = {{
    "Lit",
    "Attenuation",
    "Occlusion",
    "Reverb",
    "Sound rays",
    "Loudness",
}};

constexpr std::array<ToolDeckToolEntry, 7u> kTools_10_0 = {{
    { "wind", "Wind", "Directional wind", "1", "Wind", ToolDeckToolMode::Tool, false },
    { "swirl", "Swirl", "Spin around an axis", "2", "Tornado", ToolDeckToolMode::Tool, false },
    { "attractor", "Attractor", "Pull toward a point", "3", "Magnet", ToolDeckToolMode::Tool, false },
    { "repulsor", "Repulsor", "Push away from a point", "4", "Maximize2", ToolDeckToolMode::Tool, false },
    { "turbulence", "Turbulence", "Noise-driven gusts", "5", "Waves", ToolDeckToolMode::Tool, false },
    { "drag", "Drag", "Slow everything inside", "", "TrendingDown", ToolDeckToolMode::Tool, false },
    { "gravity-well", "Gravity well", "Orbit-style pull", "", "Orbit", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_10_1 = {{
    { "box-bounds", "Box bounds", "Drag a box the field lives in", "", "Box", ToolDeckToolMode::Tool, false },
    { "sphere-bounds", "Sphere bounds", "Drag a sphere", "", "Circle", ToolDeckToolMode::Tool, false },
    { "cylinder-bounds", "Cylinder bounds", "Drag a cylinder", "", "Cylinder", ToolDeckToolMode::Tool, false },
    { "falloff", "Falloff", "Drag the soft edge", "", "CircleDashed", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_10_2 = {{
    { "strength", "Strength", "Drag for strength", "", "Gauge", ToolDeckToolMode::Tool, false },
    { "direction", "Direction", "Drag the arrow", "", "Compass", ToolDeckToolMode::Tool, false },
    { "new-seed", "New seed", "Reroll the noise", "", "Dices", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_10_3 = {{
    { "streamlines", "Streamlines", "Trace streamlines", "", "Spline", ToolDeckToolMode::Toggle, false },
    { "vectors", "Vectors", "Arrow grid", "", "MoveUpRight", ToolDeckToolMode::Toggle, false },
    { "sample", "Sample", "Read the force at a point", "", "Crosshair", ToolDeckToolMode::Tool, false },
    { "bake-field", "Bake field", "Bake to a vector volume", "", "Flame", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckGroupEntry, 4u> kGroups_10 = {{
    { "fields", "Fields", 1, kTools_10_0 },
    { "bounds", "Bounds", 2, kTools_10_1 },
    { "tune", "Tune", 2, kTools_10_2 },
    { "inspect", "Inspect", 1, kTools_10_3 },
}};

constexpr std::array<const char*, 5u> kDebug_10 = {{
    "Lit",
    "Vectors",
    "Streamlines",
    "Magnitude",
    "Divergence",
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_11_0 = {{
    { "container", "Container", "Drag the simulation box", "", "Box", ToolDeckToolMode::Tool, false },
    { "resolution", "Resolution", "Voxel size", "", "Grid2x2", ToolDeckToolMode::Tool, false },
    { "boundaries", "Boundaries", "Open or closed sides", "", "SquareDashed", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_11_1 = {{
    { "inlet", "Inlet", "Fluid enters here", "", "Droplet", ToolDeckToolMode::Tool, false },
    { "outlet", "Outlet", "Fluid leaves here", "", "ArrowDownToLine", ToolDeckToolMode::Tool, false },
    { "obstacle", "Obstacle", "Solid the fluid flows around", "", "BrickWall", ToolDeckToolMode::Tool, false },
    { "effector", "Effector", "Push the fluid by hand", "", "Hand", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_11_2 = {{
    { "pour", "Pour", "Pour liquid from the cursor", "", "Droplets", ToolDeckToolMode::Tool, false },
    { "splash", "Splash", "Spray particles on impact", "", "Sparkles", ToolDeckToolMode::Toggle, false },
    { "foam", "Foam", "Foam on churned surface", "", "Cloud", ToolDeckToolMode::Toggle, false },
    { "viscosity", "Viscosity", "Thin to thick", "", "Gauge", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_11_3 = {{
    { "smoke", "Smoke", "Release smoke", "", "CloudFog", ToolDeckToolMode::Tool, false },
    { "fire", "Fire", "Release fire", "", "Flame", ToolDeckToolMode::Tool, false },
    { "temperature", "Temperature", "Heat drives buoyancy", "", "Thermometer", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_11_4 = {{
    { "step", "Step", "Advance one step", "", "StepForward", ToolDeckToolMode::Command, false },
    { "simulate", "Simulate", "Run in the viewport", "Space", "Play", ToolDeckToolMode::Toggle, false },
    { "reset", "Reset", "Back to the first step", "", "RotateCcw", ToolDeckToolMode::Command, false },
    { "bake-to-disk", "Bake to disk", "Keep the run for playback", "", "HardDrive", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckGroupEntry, 5u> kGroups_11 = {{
    { "container", "Container", 1, kTools_11_0 },
    { "sources", "Sources", 1, kTools_11_1 },
    { "liquid", "Liquid", 2, kTools_11_2 },
    { "gas", "Gas", 2, kTools_11_3 },
    { "simulate", "Simulate", 1, kTools_11_4 },
}};

constexpr std::array<const char*, 6u> kDebug_11 = {{
    "Lit",
    "Velocity",
    "Pressure",
    "Density",
    "Temperature",
    "Particles",
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_12_0 = {{
    { "paint", "Paint", "Brush plants onto surfaces", "B", "Brush", ToolDeckToolMode::Tool, false },
    { "erase", "Erase", "Brush plants away", "E", "Eraser", ToolDeckToolMode::Tool, false },
    { "fill-area", "Fill area", "Fill a region at the chosen density", "", "PaintBucket", ToolDeckToolMode::Tool, false },
    { "single", "Single", "Place one plant per click", "", "MousePointerClick", ToolDeckToolMode::Tool, false },
    { "reapply", "Reapply", "Re-scatter with the current settings", "", "RefreshCw", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_12_1 = {{
    { "select", "Select", "Select plants", "Q", "MousePointer2", ToolDeckToolMode::Tool, false },
    { "lasso", "Lasso", "Lasso plants", "", "Lasso", ToolDeckToolMode::Tool, false },
    { "select-species", "Select species", "Select every plant of this species", "", "Boxes", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_12_2 = {{
    { "grass", "Grass", "Grass and tufts", "", "Sprout", ToolDeckToolMode::Tool, false },
    { "shrub", "Shrub", "Bushes", "", "Shrub", ToolDeckToolMode::Tool, false },
    { "flowers", "Flowers", "Flowers", "", "Flower2", ToolDeckToolMode::Tool, false },
    { "canopy", "Canopy", "Large canopy plants", "", "Umbrella", ToolDeckToolMode::Tool, false },
    { "leaf-litter", "Leaf litter", "Fallen leaves", "", "Leaf", ToolDeckToolMode::Tool, false },
    { "rocks", "Rocks", "Pebbles and rocks", "", "Mountain", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_12_3 = {{
    { "density", "Density", "Plants per square metre", "", "Grid2x2", ToolDeckToolMode::Tool, false },
    { "scale-jitter", "Scale jitter", "Random size", "", "Scaling", ToolDeckToolMode::Tool, false },
    { "turn-jitter", "Turn jitter", "Random rotation", "", "Rotate3d", ToolDeckToolMode::Tool, false },
    { "follow-slope", "Follow slope", "Lean with the ground", "", "Mountain", ToolDeckToolMode::Toggle, false },
    { "spacing", "Spacing", "Minimum gap", "", "Ruler", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 2u> kTools_12_4 = {{
    { "sway", "Sway", "Plants sway in the wind", "", "Wind", ToolDeckToolMode::Toggle, false },
    { "gust", "Gust", "Gust strength", "", "Tornado", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckGroupEntry, 5u> kGroups_12 = {{
    { "paint", "Paint", 1, kTools_12_0 },
    { "select", "Select", 2, kTools_12_1 },
    { "species", "Species", 1, kTools_12_2 },
    { "scatter", "Scatter", 2, kTools_12_3 },
    { "wind", "Wind", 3, kTools_12_4 },
}};

constexpr std::array<const char*, 5u> kDebug_12 = {{
    "Lit",
    "Density",
    "Species",
    "Wind",
    "Overdraw",
}};

constexpr std::array<ToolDeckToolEntry, 8u> kTools_13_0 = {{
    { "comb", "Comb", "Comb strands along the stroke", "C", "Brush", ToolDeckToolMode::Tool, false },
    { "cut", "Cut", "Trim strands", "X", "Scissors", ToolDeckToolMode::Tool, false },
    { "length", "Length", "Grow or shrink", "L", "Ruler", ToolDeckToolMode::Tool, false },
    { "puff", "Puff", "Lift strands off the skin", "", "Cloud", ToolDeckToolMode::Tool, false },
    { "smooth", "Smooth", "Relax kinks", "", "Waves", ToolDeckToolMode::Tool, false },
    { "clump", "Clump", "Gather strands together", "", "Merge", ToolDeckToolMode::Tool, false },
    { "curl", "Curl", "Twist strands", "", "RefreshCw", ToolDeckToolMode::Tool, false },
    { "frizz", "Frizz", "Add noise", "", "Zap", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_13_1 = {{
    { "add-guide", "Add guide", "Click the skin to add a guide", "", "Plus", ToolDeckToolMode::Tool, false },
    { "delete-guide", "Delete guide", "Click a guide to delete it", "", "Minus", ToolDeckToolMode::Tool, false },
    { "select-guides", "Select guides", "Select guides", "Q", "MousePointer2", ToolDeckToolMode::Tool, false },
    { "lock-roots", "Lock roots", "Keep roots fixed", "", "Lock", ToolDeckToolMode::Toggle, false },
    { "density", "Density", "Strands per square centimetre", "", "Grid2x2", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_13_2 = {{
    { "stiffness", "Stiffness", "Root to tip stiffness", "", "Gauge", ToolDeckToolMode::Tool, false },
    { "gravity", "Gravity", "Strands hang with gravity", "", "ArrowDown", ToolDeckToolMode::Toggle, false },
    { "collide", "Collide", "Strands collide with the body", "", "Shield", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckGroupEntry, 3u> kGroups_13 = {{
    { "groom", "Groom", 1, kTools_13_0 },
    { "guides", "Guides", 2, kTools_13_1 },
    { "dynamics", "Dynamics", 3, kTools_13_2 },
}};

constexpr std::array<const char*, 5u> kDebug_13 = {{
    "Lit",
    "Guides",
    "Density",
    "Length",
    "Roots",
}};

constexpr std::array<ToolDeckToolEntry, 8u> kTools_14_0 = {{
    { "raise", "Raise", "Raise the ground", "R", "ArrowUp", ToolDeckToolMode::Tool, false },
    { "lower", "Lower", "Lower the ground", "", "ArrowDown", ToolDeckToolMode::Tool, false },
    { "smooth", "Smooth", "Smooth bumps", "S", "Waves", ToolDeckToolMode::Tool, false },
    { "flatten", "Flatten", "Flatten to the clicked height", "F", "Minus", ToolDeckToolMode::Tool, false },
    { "ramp", "Ramp", "Click two points for a ramp", "", "TrendingUp", ToolDeckToolMode::Tool, false },
    { "erode", "Erode", "Water erosion", "", "Droplets", ToolDeckToolMode::Tool, false },
    { "noise", "Noise", "Add noise", "", "Dices", ToolDeckToolMode::Tool, false },
    { "steps", "Steps", "Cut terraces", "", "Layers", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_14_1 = {{
    { "paint-layer", "Paint layer", "Paint grass, rock, sand", "B", "Brush", ToolDeckToolMode::Tool, false },
    { "erase-layer", "Erase layer", "Remove a layer", "", "Eraser", ToolDeckToolMode::Tool, false },
    { "smooth-weights", "Smooth weights", "Soften layer borders", "", "Blend", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_14_2 = {{
    { "add-tile", "Add tile", "Click beside the edge to add a tile", "", "SquarePlus", ToolDeckToolMode::Tool, false },
    { "remove-tile", "Remove tile", "Click a tile to remove it", "", "SquareMinus", ToolDeckToolMode::Tool, false },
    { "resize", "Resize", "Change the tile resolution", "", "Expand", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 2u> kTools_14_3 = {{
    { "road", "Road", "Lay a road that flattens the ground", "", "Route", ToolDeckToolMode::Tool, false },
    { "river", "River", "Carve a river bed", "", "Spline", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 2u> kTools_14_4 = {{
    { "import-heights", "Import heights", "Load a heightfield", "", "Mountain", ToolDeckToolMode::Command, false },
    { "export-heights", "Export heights", "Save the heightfield", "", "Download", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckGroupEntry, 5u> kGroups_14 = {{
    { "sculpt", "Sculpt", 1, kTools_14_0 },
    { "layers", "Paint layers", 1, kTools_14_1 },
    { "tiles", "Tiles", 3, kTools_14_2 },
    { "paths", "Paths", 2, kTools_14_3 },
    { "io", "Heightfield", 4, kTools_14_4 },
}};

constexpr std::array<const char*, 6u> kDebug_14 = {{
    "Lit",
    "Height",
    "Slope",
    "Layers",
    "Tiles",
    "Wireframe",
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_15_0 = {{
    { "pen", "Pen", "Click to add points, drag for curves", "P", "PenTool", ToolDeckToolMode::Tool, false },
    { "curve", "Curve", "Smooth curve through clicks", "", "Spline", ToolDeckToolMode::Tool, false },
    { "line", "Line", "Straight segment", "", "Slash", ToolDeckToolMode::Tool, false },
    { "circle", "Circle", "Drag a circle", "", "Circle", ToolDeckToolMode::Tool, false },
    { "helix", "Helix", "Drag a helix", "", "Endless", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_15_1 = {{
    { "select-points", "Select points", "Select points", "Q", "MousePointer2", ToolDeckToolMode::Tool, false },
    { "add-point", "Add point", "Click a segment to insert", "", "CirclePlus", ToolDeckToolMode::Tool, false },
    { "delete-point", "Delete point", "Click a point to remove it", "", "CircleMinus", ToolDeckToolMode::Tool, false },
    { "corner-smooth", "Corner - smooth", "Toggle the point type", "", "Diamond", ToolDeckToolMode::Tool, false },
    { "tangent", "Tangent", "Drag tangent handles", "", "MoveDiagonal", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_15_2 = {{
    { "split", "Split", "Cut at the selected point", "", "Scissors", ToolDeckToolMode::Command, false },
    { "join", "Join", "Join two ends", "", "Merge", ToolDeckToolMode::Command, false },
    { "reverse", "Reverse", "Reverse direction", "", "ArrowLeftRight", ToolDeckToolMode::Command, false },
    { "closed", "Closed", "Close the loop", "", "CircleDot", ToolDeckToolMode::Toggle, false },
    { "resample", "Resample", "Even spacing", "", "Ruler", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_15_3 = {{
    { "extrude-profile", "Extrude profile", "Sweep a profile along", "", "Cylinder", ToolDeckToolMode::Tool, false },
    { "distribute", "Distribute", "Place copies along", "", "Copy", ToolDeckToolMode::Tool, false },
    { "road-profile", "Road profile", "Road with kerbs", "", "Route", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckGroupEntry, 4u> kGroups_15 = {{
    { "create", "Create", 1, kTools_15_0 },
    { "points", "Points", 1, kTools_15_1 },
    { "ops", "Operations", 2, kTools_15_2 },
    { "along", "Along the spline", 3, kTools_15_3 },
}};

constexpr std::array<const char*, 5u> kDebug_15 = {{
    "Lit",
    "Points",
    "Tangents",
    "Normals",
    "Length",
}};

// Sketcher deck entries intentionally carry no single-letter deck shortcuts: Sketcher::ApplyShortcuts
// already owns A/Q/W/S (sketches), E/B/C/Q (solid ops), G/R/S (modal transforms), D (dimensions) and
// Space (frame selection). Deck clicks, Shift+digit DEBUG chords and Row 2 sheets dispatch through
// ExecuteSketcherCommand into the exact same native session entry points without stealing modal keys.
constexpr std::array<ToolDeckToolEntry, 7u> kTools_16_0 = {{
    { "select", "Select", "Clear active sketch tool and pick bodies, faces, edges or curves (Esc)", "", "MousePointer2", ToolDeckToolMode::Tool, false },
    { "line", "Line", "Polyline through clicks, closes on first point (A)", "", "Slash", ToolDeckToolMode::Tool, false },
    { "rectangle", "Rectangle", "Corner or centre rectangle (Q)", "", "Square", ToolDeckToolMode::Tool, false },
    { "circle", "Circle", "Centre + rim circle (W)", "", "Circle", ToolDeckToolMode::Tool, false },
    { "arc", "Arc", "Three-point arc", "", "CircleDashed", ToolDeckToolMode::Tool, false },
    { "spline", "Spline", "Hermite / Bezier / NURBS / cubic curve (S)", "", "Spline", ToolDeckToolMode::Tool, false },
    { "polygon", "Polygon", "Regular N-gon (+ / - sides)", "", "Hexagon", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 7u> kTools_16_1 = {{
    { "extrude", "Extrude", "Extrude picked faces or closed sketch (E)", "", "Box", ToolDeckToolMode::Command, false },
    { "revolve", "Revolve", "Revolve profile around an axis (Shift+R)", "", "RotateCw", ToolDeckToolMode::Command, false },
    { "fillet", "Fillet", "Round picked edges (B)", "", "CircleDot", ToolDeckToolMode::Command, false },
    { "chamfer", "Chamfer", "Bevel picked edges flat (C on edges)", "", "Diamond", ToolDeckToolMode::Command, false },
    { "boolean", "Boolean", "Union / difference / intersect bodies (Q)", "", "Group", ToolDeckToolMode::Command, false },
    { "loft", "Loft", "Loft through picked section curves (L)", "", "Layers", ToolDeckToolMode::Command, false },
    { "pipe", "Pipe", "Sweep a profile along a rail curve (P)", "", "Route", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_16_2 = {{
    { "move", "Move", "Modal translate + translate gizmo (G)", "", "Move", ToolDeckToolMode::Tool, false },
    { "rotate", "Rotate", "Modal rotate + rotate gizmo (R)", "", "Rotate3d", ToolDeckToolMode::Tool, false },
    { "scale", "Scale", "Modal scale + scale gizmo (S)", "", "Scale3d", ToolDeckToolMode::Tool, false },
    { "dimension", "Dimension", "Place or edit exact CAD dimensions (D)", "", "Ruler", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 5u> kTools_16_3 = {{
    { "trim", "Trim", "Trim curves at intersections (T)", "", "Scissors", ToolDeckToolMode::Command, false },
    { "constrain", "Constrain", "Add sketch geometric constraints (K)", "", "Anchor", ToolDeckToolMode::Command, false },
    { "measure", "Measure", "Exact distance / radius / angle card (I)", "", "Gauge", ToolDeckToolMode::Toggle, false },
    { "section", "Section", "Section plane with capped solids (Alt+S)", "", "Split", ToolDeckToolMode::Toggle, false },
    { "xray", "X-Ray", "Ghost faces and pick through occluders (Alt+Z)", "", "Scan", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_16_4 = {{
    { "fit", "Fit view", "Frame selection, or all geometry when nothing is picked (Space)", "", "ScanSearch", ToolDeckToolMode::Command, false },
    { "ortho", "Parallel", "Toggle parallel / perspective projection (Keypad 5)", "", "Video", ToolDeckToolMode::Toggle, false },
    { "grid", "Grid", "Show drawing-plane grid", "", "Grid2x2", ToolDeckToolMode::Toggle, false },
    { "combs", "Curvature combs", "Draw curvature combs on picked curves", "", "Waves", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckGroupEntry, 5u> kGroups_16 = {{
    { "sketch", "Sketch", 1, kTools_16_0 },
    { "solid", "Solid", 1, kTools_16_1 },
    { "transform", "Transform", 2, kTools_16_2 },
    { "edit", "Edit", 2, kTools_16_3 },
    { "navigate", "Navigate", 3, kTools_16_4 },
}};

constexpr std::array<const char*, 7u> kDebug_16 = {{
    "Shaded + edges",
    "Wireframe",
    "Zebra stripes",
    "X-Ray",
    "Surface only",
    "Curvature combs",
    "Section cut",
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_17_0 = {{
    { "build-clusters", "Build clusters", "Split the surface into clusters", "", "Boxes", ToolDeckToolMode::Command, false },
    { "cluster-size", "Cluster size", "Triangles per cluster", "", "Grid2x2", ToolDeckToolMode::Tool, false },
    { "show-clusters", "Show clusters", "Tint each cluster", "", "Shapes", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_17_1 = {{
    { "build-levels", "Build levels", "Simplify into nested levels", "", "Layers", ToolDeckToolMode::Command, false },
    { "level", "Level", "Pick a level to view", "", "ListOrdered", ToolDeckToolMode::Tool, false },
    { "screen-error", "Screen error", "Drag the pixel error budget", "", "Gauge", ToolDeckToolMode::Tool, false },
    { "budget", "Budget", "Triangle budget", "", "Target", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_17_2 = {{
    { "split-view", "Split view", "Source beside the level", "", "Columns2", ToolDeckToolMode::Toggle, false },
    { "error-heat", "Error heat", "Tint by deviation", "", "Thermometer", ToolDeckToolMode::Toggle, false },
    { "wireframe", "Wireframe", "Show edges", "", "Hexagon", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 2u> kTools_17_3 = {{
    { "capture-views", "Capture views", "Capture views for an impostor", "", "Camera", ToolDeckToolMode::Command, false },
    { "impostor", "Impostor", "Use the impostor far away", "", "Image", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 2u> kTools_17_4 = {{
    { "bake", "Bake", "Bake the levels", "", "Flame", ToolDeckToolMode::Command, false },
    { "export", "Export", "Write the LOD levels", "", "Download", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckGroupEntry, 5u> kGroups_17 = {{
    { "clusters", "Clusters", 1, kTools_17_0 },
    { "levels", "Levels", 1, kTools_17_1 },
    { "compare", "Compare", 2, kTools_17_2 },
    { "impostor", "Impostor", 3, kTools_17_3 },
    { "output", "Output", 2, kTools_17_4 },
}};

constexpr std::array<const char*, 5u> kDebug_17 = {{
    "Lit",
    "Clusters",
    "Levels",
    "Error",
    "Triangles",
}};

constexpr std::array<ToolDeckToolEntry, 2u> kTools_18_0 = {{
    { "pick", "Pick & orbit", "Click component part; drag orbits camera", "Q", "MousePointer2", ToolDeckToolMode::Tool, false },
    { "pan", "Pan", "Left-drag pans the assembly camera", "H", "Hand", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 7u> kTools_18_1 = {{
    { "duplicate", "Duplicate", "Duplicate selected component part (Ctrl+D)", "", "Copy", ToolDeckToolMode::Command, false },
    { "delete", "Delete", "Remove selected non-root component part (Delete)", "", "Trash2", ToolDeckToolMode::Command, false },
    { "reset-transform", "Reset transform", "Zero location & rotation, unit scale on selected part", "", "RefreshCw", ToolDeckToolMode::Command, false },
    { "select-origin", "Select root", "Select the class spatial origin", "", "Crosshair", ToolDeckToolMode::Command, false },
    { "sequence-view", "Sequence", "Show assembly execution sequence instead of 3D canvas", "", "ListOrdered", ToolDeckToolMode::Toggle, false },
    { "compile", "Compile", "Compile active component class payload", "", "Check", ToolDeckToolMode::Command, false },
    { "new-class", "New class", "Create a new component class document tab", "", "Plus", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_18_2 = {{
    { "add-pivot", "Pivot", "Add a local transform pivot", "", "Axis3d", ToolDeckToolMode::Command, false },
    { "add-constraint", "Constraint", "Add a Jolt physics constraint", "", "Link", ToolDeckToolMode::Command, false },
    { "add-light", "Light", "Add a point / spot / area light", "", "Lightbulb", ToolDeckToolMode::Command, false },
    { "add-camera", "Camera", "Add a pilotable component camera", "", "Camera", ToolDeckToolMode::Command, false },
    { "add-collider", "Collider", "Add a Jolt collision volume proxy", "", "Box", ToolDeckToolMode::Command, false },
    { "add-body", "Rigid body", "Add a Jolt rigid body dynamics driver", "", "Weight", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_18_3 = {{
    { "play", "Simulate", "Run or pause live Jolt / powertrain preview", "Space", "Play", ToolDeckToolMode::Toggle, false },
    { "kick", "Kick joint", "Impulse selected constraint (or root) to test articulation", "", "Zap", ToolDeckToolMode::Command, false },
    { "reset-motion", "Reset motion", "Reset vehicle telemetry, springs and edit pose", "", "RotateCcw", ToolDeckToolMode::Command, false },
    { "drawer", "Payload drawer", "Expand or collapse compiled payload drawer", "", "Columns2", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_18_4 = {{
    { "focus", "Focus", "Frame selected component part or whole class (F)", "F", "Focus", ToolDeckToolMode::Command, false },
    { "turntable", "Turntable", "Slowly orbit the assembly for inspection", "", "Orbit", ToolDeckToolMode::Toggle, false },
    { "dot-floor", "Dot floor", "Show studio dot-grid ground plane", "", "Grid2x2", ToolDeckToolMode::Toggle, false },
    { "helpers", "Helpers", "Draw joint / light / camera debug volumes", "", "Shapes", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckGroupEntry, 5u> kGroups_18 = {{
    { "select", "Select", 1, kTools_18_0 },
    { "edit", "Edit", 1, kTools_18_1 },
    { "add", "Add", 2, kTools_18_2 },
    { "simulate", "Simulate", 2, kTools_18_3 },
    { "navigate", "Navigate", 3, kTools_18_4 },
}};

constexpr std::array<const char*, 7u> kDebug_18 = {{
    "Lit",
    "Unlit",
    "Tri density",
    "Normals",
    "UV checker",
    "LOD clusters",
    "Collision",
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_19_0 = {{
    { "section-width", "Section width", "Drag the shoulder out", "", "MoveHorizontal", ToolDeckToolMode::Tool, false },
    { "aspect", "Aspect", "Sidewall height as a share of width", "", "RectangleVertical", ToolDeckToolMode::Tool, false },
    { "rim-size", "Rim size", "Rim diameter", "", "Circle", ToolDeckToolMode::Tool, false },
    { "shoulder", "Shoulder", "Drag the shoulder curve", "", "Spline", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 6u> kTools_19_1 = {{
    { "pattern", "Pattern", "Pick a tread pattern", "P", "Grid2x2", ToolDeckToolMode::Tool, false },
    { "groove", "Groove", "Cut a circumferential groove", "G", "Minus", ToolDeckToolMode::Tool, false },
    { "sipe", "Sipe", "Cut thin sipes", "", "Slash", ToolDeckToolMode::Tool, false },
    { "block", "Block", "Shape tread blocks", "", "Square", ToolDeckToolMode::Tool, false },
    { "pitch", "Pitch", "Vary the pitch around the tyre", "", "RotateCw", ToolDeckToolMode::Tool, false },
    { "directional", "Directional", "Tread runs one way", "", "ArrowRight", ToolDeckToolMode::Toggle, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_19_2 = {{
    { "lettering", "Lettering", "Raised sidewall text", "", "Type", ToolDeckToolMode::Tool, false },
    { "logo", "Logo", "Stamp a logo", "", "Image", ToolDeckToolMode::Tool, false },
    { "bead", "Bead", "Bead seat profile", "", "CircleDot", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 3u> kTools_19_3 = {{
    { "wear", "Wear", "Brush tread wear", "", "Eraser", ToolDeckToolMode::Tool, false },
    { "puncture", "Puncture", "Click to add a puncture", "", "Target", ToolDeckToolMode::Tool, false },
    { "flat-spot", "Flat spot", "Flat spot from braking", "", "Square", ToolDeckToolMode::Tool, false },
}};

constexpr std::array<ToolDeckToolEntry, 4u> kTools_19_4 = {{
    { "mount-on-rim", "Mount on rim", "Seat the tyre on the selected rim", "", "Disc", ToolDeckToolMode::Command, false },
    { "pressure", "Pressure", "Inflation pressure", "", "Gauge", ToolDeckToolMode::Tool, false },
    { "contact-patch", "Contact patch", "Show the road contact", "", "Footprints", ToolDeckToolMode::Toggle, false },
    { "export", "Export", "Write the tyre", "", "Download", ToolDeckToolMode::Command, false },
}};

constexpr std::array<ToolDeckGroupEntry, 5u> kGroups_19 = {{
    { "profile", "Profile", 1, kTools_19_0 },
    { "tread", "Tread", 1, kTools_19_1 },
    { "sidewall", "Sidewall", 2, kTools_19_2 },
    { "wear", "Wear", 3, kTools_19_3 },
    { "fit", "Fit", 2, kTools_19_4 },
}};

constexpr std::array<const char*, 5u> kDebug_19 = {{
    "Lit",
    "Tread depth",
    "Contact patch",
    "Wear",
    "Sidewall",
}};

constexpr std::array<ToolDeckShelfEntry, 6u> kShelves = {{
    { "Essentials", "Essentials" },
    { "Surface", "Surface" },
    { "Simulation", "Simulation" },
    { "World", "World" },
    { "Optimise", "Optimise" },
    { "Plugins", "Plugins" },
}};

constexpr std::array<ToolDeckWorkspaceEntry, 20u> kWorkspaces = {{
    { "Scene", "Scene", "Place, move and arrange the level", "Essentials", "Box", ToolDeckHostSurface::WorldEditor, false, "", kGroups_0, kDebug_0 },
    { "UV", "UV editor", "Unwrap, cut seams, pack islands", "Essentials", "LayoutGrid", ToolDeckHostSurface::Uv, false, "", kGroups_1, kDebug_1 },
    { "Material", "Material", "Assign materials and edit them", "Essentials", "Droplet", ToolDeckHostSurface::Material, false, "", kGroups_2, kDebug_2 },
    { "Paint", "Texture paint", "Paint channels straight onto the surface", "Surface", "Brush", ToolDeckHostSurface::TexturePaint, false, "", kGroups_3, kDebug_3 },
    { "Pattern", "Pattern", "Tile procedural motifs into pattern layers", "Surface", "LayoutGrid", ToolDeckHostSurface::Pattern, false, "", kGroups_4, kDebug_4 },
    { "Stamp", "Stamp", "Stamp shapes and images onto the surface", "Surface", "Stamp", ToolDeckHostSurface::Stamp, false, "", kGroups_5, kDebug_5 },
    { "Bake", "Texture baking", "Bake masks and detail into textures", "Surface", "Flame", ToolDeckHostSurface::Baking, false, "", kGroups_6, kDebug_6 },
    { "Fracture", "Fracture", "Partition solids into Voronoi cells and simulate destruction", "Simulation", "Boxes", ToolDeckHostSurface::Fracture, false, "", kGroups_7, kDebug_7 },
    { "Physics", "Physics", "Bodies, colliders and constraints", "Simulation", "Anchor", ToolDeckHostSurface::None, false, "Jolt 120 Hz physics runs in Scene (Sim / Play); standalone Physics host not yet registered", kGroups_8, kDebug_8 },
    { "Audio", "Audio", "Sound sources, zones and mixing", "Simulation", "AudioLines", ToolDeckHostSurface::None, false, "AudioSpace runtime is active; standalone Audio authoring host not yet registered", kGroups_9, kDebug_9 },
    { "Forces", "Forces", "Wind and bounded force fields", "Simulation", "Wind", ToolDeckHostSurface::None, false, "Queued un-simplified 1:1 ForceField solver redo (BKL-013)", kGroups_10, kDebug_10 },
    { "Fluid", "Fluid", "Liquid, smoke and fire", "Simulation", "Droplets", ToolDeckHostSurface::None, false, "Queued un-simplified 1:1 Particle / Fluid solver redo (BKL-013)", kGroups_11, kDebug_11 },
    { "Foliage", "Foliage", "Scatter plants over the ground", "World", "Sprout", ToolDeckHostSurface::None, false, "Procedural botanical geometry is active; Foliage scatter host not yet registered", kGroups_12, kDebug_12 },
    { "Hair", "Hair & fur", "Groom strands and guides", "World", "Waves", ToolDeckHostSurface::None, false, "Strand groom host not yet ported to native C++", kGroups_13, kDebug_13 },
    { "Landscape", "Landscape", "Sculpt and paint terrain", "World", "Mountain", ToolDeckHostSurface::None, false, "Terrain sculpt host not yet ported to native C++", kGroups_14, kDebug_14 },
    { "Spline", "Spline", "Curves, paths and profiles", "World", "Spline", ToolDeckHostSurface::None, false, "Road / profile spline host not yet ported; use Sketcher for parametric NURBS curves", kGroups_15, kDebug_15 },
    { "Sketcher", "Sketcher", "Parametric NURBS, B-rep CAD and 2D sketches", "World", "PenLine", ToolDeckHostSurface::Sketcher, false, "", kGroups_16, kDebug_16 },
    { "LOD", "LOD", "Clusters, levels and screen error", "Optimise", "Layers", ToolDeckHostSurface::None, false, "Nanite ClusterPyramid LOD runs in Scene (Render -> Nanite LOD, channels 17..22)", kGroups_17, kDebug_17 },
    { "ComponentEditor", "Component Editor", "Component classes, constraints and vehicle rigs", "Optimise", "Puzzle", ToolDeckHostSurface::ComponentEditor, false, "", kGroups_18, kDebug_18 },
    { "Tyre", "Tyre", "Plugin - profile, tread and sidewall", "Plugins", "Disc", ToolDeckHostSurface::None, true, "HTML Register() plugin; native Tyre plugin host not yet registered", kGroups_19, kDebug_19 },
}};

constexpr std::array<LucideShape, 1u> kShapes_0 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" },
}};

constexpr std::array<LucideShape, 6u> kShapes_1 = {{
    { LucideShapeKind::Rect, 4.0000f, 5.0000f, 6.0000f, 14.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Rect, 14.0000f, 7.0000f, 6.0000f, 10.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 22v-5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 7V2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 22v-3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 5V2" },
}};

constexpr std::array<LucideShape, 4u> kShapes_2 = {{
    { LucideShapeKind::Rect, 3.0000f, 5.0000f, 6.0000f, 14.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Rect, 15.0000f, 7.0000f, 6.0000f, 10.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 2v20" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 2v20" },
}};

constexpr std::array<LucideShape, 3u> kShapes_3 = {{
    { LucideShapeKind::Rect, 5.0000f, 16.0000f, 14.0000f, 6.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Rect, 7.0000f, 2.0000f, 10.0000f, 6.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 12h20" },
}};

constexpr std::array<LucideShape, 4u> kShapes_4 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 6v16" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m19 13 2-1a9 9 0 0 1-18 0l2 1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9 11h6" },
    { LucideShapeKind::Circle, 12.0000f, 4.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 2u> kShapes_5 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 5v14" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m19 12-7 7-7-7" },
}};

constexpr std::array<LucideShape, 3u> kShapes_6 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 17V3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m6 11 6 6 6-6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M19 21H5" },
}};

constexpr std::array<LucideShape, 4u> kShapes_7 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m3 16 4 4 4-4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 20V4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m21 8-4-4-4 4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 4v16" },
}};

constexpr std::array<LucideShape, 4u> kShapes_8 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 3 4 7l4 4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 7h16" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m16 21 4-4-4-4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20 17H4" },
}};

constexpr std::array<LucideShape, 2u> kShapes_9 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 12h14" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m12 5 7 7-7 7" },
}};

constexpr std::array<LucideShape, 2u> kShapes_10 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m5 12 7-7 7 7" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 19V5" },
}};

constexpr std::array<LucideShape, 6u> kShapes_11 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 10v3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M6 6v11" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10 3v18" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 8v7" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M18 5v13" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M22 10v3" },
}};

constexpr std::array<LucideShape, 1u> kShapes_12 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 13a2 2 0 0 0 2-2V7a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0V4a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0v-4a2 2 0 0 1 2-2" },
}};

constexpr std::array<LucideShape, 4u> kShapes_13 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M13.5 10.5 15 9" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 4v15a1 1 0 0 0 1 1h15" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4.293 19.707 6 18" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m9 15 1.5-1.5" },
}};

constexpr std::array<LucideShape, 2u> kShapes_14 = {{
    { LucideShapeKind::Circle, 15.0000f, 9.0000f, 7.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 9.0000f, 15.0000f, 7.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 1u> kShapes_15 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z" },
}};

constexpr std::array<LucideShape, 3u> kShapes_16 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m3.3 7 8.7 5 8.7-5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 22V12" },
}};

constexpr std::array<LucideShape, 12u> kShapes_17 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m7 16.5-4.74-2.85" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m7 16.5 5-3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 16.5v5.17" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m17 16.5-5-3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m17 16.5 4.74-2.85" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 16.5v5.17" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 8 7.26 5.15" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m12 8 4.74-2.85" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 13.5V8" },
}};

constexpr std::array<LucideShape, 8u> kShapes_18 = {{
    { LucideShapeKind::Rect, 3.0000f, 3.0000f, 18.0000f, 18.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 9v6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16 15v6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16 3v6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 15h18" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 9h18" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 15v6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 3v6" },
}};

constexpr std::array<LucideShape, 3u> kShapes_19 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m11 10 3 3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M6.5 21A3.5 3.5 0 1 0 3 17.5a2.62 2.62 0 0 1-.708 1.792A1 1 0 0 0 3 21z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9.969 17.031 21.378 5.624a1 1 0 0 0-3.002-3.002L6.967 14.031" },
}};

constexpr std::array<LucideShape, 7u> kShapes_20 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 19a1 1 0 0 1-1-1v-2a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a1 1 0 0 1-1 1z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 21v-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M19 14V6.5a1 1 0 0 0-7 0v11a1 1 0 0 1-7 0V10" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 21v-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 5V3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 10a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2a2 2 0 0 1-2 2z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 5V3" },
}};

constexpr std::array<LucideShape, 2u> kShapes_21 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z" },
    { LucideShapeKind::Circle, 12.0000f, 13.0000f, 3.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 4u> kShapes_22 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 3v16a2 2 0 0 0 2 2h16" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M18 17V9" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M13 17V5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 17v-3" },
}};

constexpr std::array<LucideShape, 1u> kShapes_23 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20 6 9 17l-5-5" },
}};

constexpr std::array<LucideShape, 1u> kShapes_24 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m6 9 6 6 6-6" },
}};

constexpr std::array<LucideShape, 1u> kShapes_25 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m18 15-6-6-6 6" },
}};

constexpr std::array<LucideShape, 1u> kShapes_26 = {{
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 10.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 8u> kShapes_27 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10.1 2.182a10 10 0 0 1 3.8 0" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M13.9 21.818a10 10 0 0 1-3.8 0" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17.609 3.721a10 10 0 0 1 2.69 2.7" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2.182 13.9a10 10 0 0 1 0-3.8" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20.279 17.609a10 10 0 0 1-2.7 2.69" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21.818 10.1a10 10 0 0 1 0 3.8" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3.721 6.391a10 10 0 0 1 2.7-2.69" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M6.391 20.279a10 10 0 0 1-2.69-2.7" },
}};

constexpr std::array<LucideShape, 2u> kShapes_28 = {{
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 1.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 10.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 2u> kShapes_29 = {{
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 10.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 12h8" },
}};

constexpr std::array<LucideShape, 3u> kShapes_30 = {{
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 10.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 12h8" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 8v8" },
}};

constexpr std::array<LucideShape, 1u> kShapes_31 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9" },
}};

constexpr std::array<LucideShape, 3u> kShapes_32 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16 17H7" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 21H9" },
}};

constexpr std::array<LucideShape, 14u> kShapes_33 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M11 10.27 7 3.34" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m11 13.73-4 6.93" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 22v-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 2v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 12h8" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m17 20.66-1-1.73" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m17 3.34-1 1.73" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 12h2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m20.66 17-1.73-1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m20.66 7-1.73 1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m3.34 17 1.73-1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m3.34 7 1.73 1" },
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 8.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 2u> kShapes_34 = {{
    { LucideShapeKind::Rect, 3.0000f, 3.0000f, 18.0000f, 18.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 3v18" },
}};

constexpr std::array<LucideShape, 2u> kShapes_35 = {{
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 10.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z" },
}};

constexpr std::array<LucideShape, 2u> kShapes_36 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m20.9 18.55-8-15.98a1 1 0 0 0-1.8 0l-8 15.98" },
    { LucideShapeKind::Ellipse, 12.0000f, 19.0000f, 0.0f, 0.0f, 9.0000f, 3.0000f, "" },
}};

constexpr std::array<LucideShape, 5u> kShapes_37 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M22 7.7c0-.6-.4-1.2-.8-1.5l-6.3-3.9a1.72 1.72 0 0 0-1.7 0l-10.3 6c-.5.2-.9.8-.9 1.4v6.6c0 .5.4 1.2.8 1.5l6.3 3.9a1.72 1.72 0 0 0 1.7 0l10.3-6c.5-.3.9-1 .9-1.5Z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10 21.9V14L2.1 9.1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m10 14 11.9-6.9" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 19.8v-8.1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M18 17.5V9.4" },
}};

constexpr std::array<LucideShape, 2u> kShapes_38 = {{
    { LucideShapeKind::Rect, 8.0000f, 8.0000f, 14.0000f, 14.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" },
}};

constexpr std::array<LucideShape, 4u> kShapes_39 = {{
    { LucideShapeKind::Line, 0.0000f, 0.0000f, 0.0000f, 0.0000f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Line, 0.0000f, 0.0000f, 0.0000f, 0.0000f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Rect, 8.0000f, 8.0000f, 14.0000f, 14.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" },
}};

constexpr std::array<LucideShape, 5u> kShapes_40 = {{
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 10.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Line, 0.0000f, 0.0000f, 0.0000f, 0.0000f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Line, 0.0000f, 0.0000f, 0.0000f, 0.0000f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Line, 0.0000f, 0.0000f, 0.0000f, 0.0000f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Line, 0.0000f, 0.0000f, 0.0000f, 0.0000f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 2u> kShapes_41 = {{
    { LucideShapeKind::Ellipse, 12.0000f, 5.0000f, 0.0f, 0.0f, 9.0000f, 3.0000f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 5v14a9 3 0 0 0 18 0V5" },
}};

constexpr std::array<LucideShape, 1u> kShapes_42 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41L13.7 2.71a2.41 2.41 0 0 0-3.41 0Z" },
}};

constexpr std::array<LucideShape, 6u> kShapes_43 = {{
    { LucideShapeKind::Rect, 2.0000f, 10.0000f, 12.0000f, 12.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M6 18h.01" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10 14h.01" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M15 6h.01" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M18 9h.01" },
}};

constexpr std::array<LucideShape, 2u> kShapes_44 = {{
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 10.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 3u> kShapes_45 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 15V3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m7 10 5 5 5-5" },
}};

constexpr std::array<LucideShape, 1u> kShapes_46 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5S5 13 5 15a7 7 0 0 0 7 7" },
}};

constexpr std::array<LucideShape, 2u> kShapes_47 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12.56 6.6A11 11 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97" },
}};

constexpr std::array<LucideShape, 2u> kShapes_48 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4" },
}};

constexpr std::array<LucideShape, 4u> kShapes_49 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21.54 15H17a2 2 0 0 0-2 2v4.54" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 3.34V5a3 3 0 0 0 3 3 2 2 0 0 1 2 2c0 1.1.9 2 2 2a2 2 0 0 0 2-2c0-1.1.9-2 2-2h3.17" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M11 21.95V18a2 2 0 0 0-2-2 2 2 0 0 1-2-2v-1a2 2 0 0 0-2-2H2.05" },
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 10.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 3u> kShapes_50 = {{
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 1.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 19.0000f, 12.0000f, 1.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 5.0000f, 12.0000f, 1.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 1u> kShapes_51 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M6 16c5 0 7-8 12-8a4 4 0 0 1 0 8c-5 0-7-8-12-8a4 4 0 1 0 0 8" },
}};

constexpr std::array<LucideShape, 2u> kShapes_52 = {{
    { LucideShapeKind::Line, 0.0000f, 0.0000f, 0.0000f, 0.0000f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Line, 0.0000f, 0.0000f, 0.0000f, 0.0000f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 2u> kShapes_53 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m5.082 11.09 8.828 8.828" },
}};

constexpr std::array<LucideShape, 8u> kShapes_54 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m15 15 6 6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m15 9 6-6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 16v5h-5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 8V3h-5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 16v5h5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m3 21 6-6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 8V3h5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9 9 3 3" },
}};

constexpr std::array<LucideShape, 2u> kShapes_55 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" },
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 3.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 4u> kShapes_56 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.8 10.8 0 0 1-1.444 2.49" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14.084 14.158a3 3 0 0 1-4.242-4.242" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m2 2 20 20" },
}};

constexpr std::array<LucideShape, 4u> kShapes_57 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 2v5a1 1 0 0 0 1 1h5" },
    { LucideShapeKind::Circle, 10.0000f, 12.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m20 17-1.296-1.296a2.41 2.41 0 0 0-3.408 0L9 22" },
}};

constexpr std::array<LucideShape, 9u> kShapes_58 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 13.12c0 2.38 0 6.38-1 8.88" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17.29 21.02c.12-.6.43-2.3.5-3.02" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 12a10 10 0 0 1 18-6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 16h.01" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21.8 16c.2-2 .131-5.354 0-6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8.65 22c.21-.66.45-1.32.57-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9 6.8a6 6 0 0 1 9 5.2v2" },
}};

constexpr std::array<LucideShape, 1u> kShapes_59 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4" },
}};

constexpr std::array<LucideShape, 6u> kShapes_60 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 14v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 20v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 2v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 8v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3" },
}};

constexpr std::array<LucideShape, 6u> kShapes_61 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10 12H8" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16 12h-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M22 12h-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 12H2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7.298 20.288A1 1 0 0 0 8 22h8a1 1 0 0 0 .703-1.712l-3.991-3.99a1 1 0 0 0-1.424-.001z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7.298 3.712A1 1 0 0 1 8 2h8a1 1 0 0 1 .703 1.712l-3.991 3.99a1 1 0 0 1-1.424.001z" },
}};

constexpr std::array<LucideShape, 5u> kShapes_62 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1" },
    { LucideShapeKind::Circle, 12.0000f, 8.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 10v12" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5" },
}};

constexpr std::array<LucideShape, 5u> kShapes_63 = {{
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 3.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 7V5a2 2 0 0 1 2-2h2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 3h2a2 2 0 0 1 2 2v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 17v2a2 2 0 0 1-2 2h-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 21H5a2 2 0 0 1-2-2v-2" },
}};

constexpr std::array<LucideShape, 1u> kShapes_64 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" },
}};

constexpr std::array<LucideShape, 4u> kShapes_65 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16 17h4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 13h4" },
}};

constexpr std::array<LucideShape, 2u> kShapes_66 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m12 14 4-4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3.34 19a10 10 0 1 1 17.32 0" },
}};

constexpr std::array<LucideShape, 3u> kShapes_67 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10.5 3 8 9l4 13 4-13-2.5-6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 3a2 2 0 0 1 1.6.8l3 4a2 2 0 0 1 .013 2.382l-7.99 10.986a2 2 0 0 1-3.247 0l-7.99-10.986A2 2 0 0 1 2.4 7.8l2.998-3.997A2 2 0 0 1 7 3z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 9h20" },
}};

constexpr std::array<LucideShape, 3u> kShapes_68 = {{
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 10.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 12h20" },
}};

constexpr std::array<LucideShape, 3u> kShapes_69 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 3v18" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 12h18" },
    { LucideShapeKind::Rect, 3.0000f, 3.0000f, 18.0000f, 18.0000f, 2.0000f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 9u> kShapes_70 = {{
    { LucideShapeKind::Circle, 12.0000f, 5.0000f, 1.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 19.0000f, 5.0000f, 1.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 5.0000f, 5.0000f, 1.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 1.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 19.0000f, 12.0000f, 1.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 5.0000f, 12.0000f, 1.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 12.0000f, 19.0000f, 1.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 19.0000f, 19.0000f, 1.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 5.0000f, 19.0000f, 1.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 6u> kShapes_71 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 7V5c0-1.1.9-2 2-2h2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 3h2c1.1 0 2 .9 2 2v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 17v2c0 1.1-.9 2-2 2h-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 21H5c-1.1 0-2-.9-2-2v-2" },
    { LucideShapeKind::Rect, 7.0000f, 7.0000f, 7.0000f, 5.0000f, 1.0000f, 0.0f, "" },
    { LucideShapeKind::Rect, 10.0000f, 12.0000f, 7.0000f, 5.0000f, 1.0000f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 4u> kShapes_72 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" },
}};

constexpr std::array<LucideShape, 4u> kShapes_73 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10 16h.01" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2.212 11.577a2 2 0 0 0-.212.896V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5.527a2 2 0 0 0-.212-.896L18.55 5.11A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21.946 12.013H2.054" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M6 16h.01" },
}};

constexpr std::array<LucideShape, 1u> kShapes_74 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3" },
}};

constexpr std::array<LucideShape, 1u> kShapes_75 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16" },
}};

constexpr std::array<LucideShape, 3u> kShapes_76 = {{
    { LucideShapeKind::Rect, 3.0000f, 3.0000f, 18.0000f, 18.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Circle, 9.0000f, 9.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" },
}};

constexpr std::array<LucideShape, 2u> kShapes_77 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 10a8 8 0 1 1 8 8H4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m8 22-4-4 4-4" },
}};

constexpr std::array<LucideShape, 3u> kShapes_78 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3.704 14.467a10 8 0 1 1 3.115 2.375" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 22a5 5 0 0 1-2-3.994" },
    { LucideShapeKind::Circle, 5.0000f, 16.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 3u> kShapes_79 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" },
}};

constexpr std::array<LucideShape, 4u> kShapes_80 = {{
    { LucideShapeKind::Rect, 3.0000f, 3.0000f, 7.0000f, 7.0000f, 1.0000f, 0.0f, "" },
    { LucideShapeKind::Rect, 14.0000f, 3.0000f, 7.0000f, 7.0000f, 1.0000f, 0.0f, "" },
    { LucideShapeKind::Rect, 14.0000f, 14.0000f, 7.0000f, 7.0000f, 1.0000f, 0.0f, "" },
    { LucideShapeKind::Rect, 3.0000f, 14.0000f, 7.0000f, 7.0000f, 1.0000f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 2u> kShapes_81 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M11 20a10 10 0 0 0 10-10 25.9 25.9 0 0 0-1.04-7.281 1 1 0 0 0-1.755-.325C15.833 5.5 13 5.5 9.8 6.1A7 7 0 0 0 11 20" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 21a5 5 0 0 1 2.911-4.544C7.613 15.212 8.351 15.24 11 13" },
}};

constexpr std::array<LucideShape, 4u> kShapes_82 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m16 6 4 14" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 6v14" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 8v12" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 4v16" },
}};

constexpr std::array<LucideShape, 3u> kShapes_83 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9 18h6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10 22h4" },
}};

constexpr std::array<LucideShape, 3u> kShapes_84 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m9 15 6-6" },
}};

constexpr std::array<LucideShape, 6u> kShapes_85 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M11 5h10" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M11 12h10" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M11 19h10" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 4h1v5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 9h2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M6.5 20H3.4c0-1 2.6-1.925 2.6-3.5a1.5 1.5 0 0 0-2.6-1.02" },
}};

constexpr std::array<LucideShape, 2u> kShapes_86 = {{
    { LucideShapeKind::Rect, 3.0000f, 11.0000f, 18.0000f, 11.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 11V7a5 5 0 0 1 10 0v4" },
}};

constexpr std::array<LucideShape, 3u> kShapes_87 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m12 15 4 4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2.352 10.648a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l6.029-6.029a1 1 0 1 1 3 3l-6.029 6.029a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l6.365-6.367A1 1 0 0 0 8.716 4.282z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m5 8 4 4" },
}};

constexpr std::array<LucideShape, 4u> kShapes_88 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M15 3h6v6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m21 3-7 7" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m3 21 7-7" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9 21H3v-6" },
}};

constexpr std::array<LucideShape, 3u> kShapes_89 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m8 6 4-4 4 4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 2v10.3a4 4 0 0 1-1.172 2.872L4 22" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m20 22-5-5" },
}};

constexpr std::array<LucideShape, 1u> kShapes_90 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" },
}};

constexpr std::array<LucideShape, 1u> kShapes_91 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 12h14" },
}};

constexpr std::array<LucideShape, 1u> kShapes_92 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m8 3 4 8 5-5 5 15H2z" },
}};

constexpr std::array<LucideShape, 1u> kShapes_93 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M13.97 15.76a3 3 0 0 1 1.8-1.8l5.71-2.08a1 1 0 0 0-.1-1.8l-17-7a1 1 0 0 0-1.3 1.3l7 17a1 1 0 0 0 1.86-.04z" },
}};

constexpr std::array<LucideShape, 5u> kShapes_94 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 4.1 12 6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m5.1 8-2.9-.8" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m6 12-1.9 2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7.2 2.2 8 5.1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z" },
}};

constexpr std::array<LucideShape, 6u> kShapes_95 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 2v20" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m15 19-3 3-3-3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m19 9 3 3-3 3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 12h20" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m5 9-3 3 3 3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m9 5 3-3 3 3" },
}};

constexpr std::array<LucideShape, 4u> kShapes_96 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 3v16h16" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m5 19 6-6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m2 6 3-3 3 3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m18 16 3 3-3 3" },
}};

constexpr std::array<LucideShape, 3u> kShapes_97 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M11 19H5v-6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M13 5h6v6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M19 5 5 19" },
}};

constexpr std::array<LucideShape, 3u> kShapes_98 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m18 8 4 4-4 4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 12h20" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m6 8-4 4 4 4" },
}};

constexpr std::array<LucideShape, 2u> kShapes_99 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M13 5h6v6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M19 5 5 19" },
}};

constexpr std::array<LucideShape, 1u> kShapes_100 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04z" },
}};

constexpr std::array<LucideShape, 5u> kShapes_101 = {{
    { LucideShapeKind::Rect, 16.0000f, 16.0000f, 6.0000f, 6.0000f, 1.0000f, 0.0f, "" },
    { LucideShapeKind::Rect, 2.0000f, 16.0000f, 6.0000f, 6.0000f, 1.0000f, 0.0f, "" },
    { LucideShapeKind::Rect, 9.0000f, 2.0000f, 6.0000f, 6.0000f, 1.0000f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 12V8" },
}};

constexpr std::array<LucideShape, 3u> kShapes_102 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m15 9-6 6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2.586 16.726A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2h6.624a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m9 9 6 6" },
}};

constexpr std::array<LucideShape, 5u> kShapes_103 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20.341 6.484A10 10 0 0 1 10.266 21.85" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3.659 17.516A10 10 0 0 1 13.74 2.152" },
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 3.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 19.0000f, 5.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 5.0000f, 19.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 4u> kShapes_104 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M11 7 6 2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M18.992 12H2.041" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21.145 18.38A3.34 3.34 0 0 1 20 16.5a3.3 3.3 0 0 1-1.145 1.88c-.575.46-.855 1.02-.855 1.595A2 2 0 0 0 20 22a2 2 0 0 0 2-2.025c0-.58-.285-1.13-.855-1.595" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m8.5 4.5 2.148-2.148a1.205 1.205 0 0 1 1.704 0l7.296 7.296a1.205 1.205 0 0 1 0 1.704l-7.592 7.592a3.615 3.615 0 0 1-5.112 0l-3.888-3.888a3.615 3.615 0 0 1 0-5.112L5.67 7.33" },
}};

constexpr std::array<LucideShape, 3u> kShapes_105 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m14.622 17.897-10.68-2.913" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M18.376 2.622a1 1 0 1 1 3.002 3.002L17.36 9.643a.5.5 0 0 0 0 .707l.944.944a2.41 2.41 0 0 1 0 3.408l-.944.944a.5.5 0 0 1-.707 0L8.354 7.348a.5.5 0 0 1 0-.707l.944-.944a2.41 2.41 0 0 1 3.408 0l.944.944a.5.5 0 0 0 .707 0z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9 8c-1.804 2.71-3.97 3.46-6.583 3.948a.507.507 0 0 0-.302.819l7.32 8.883a1 1 0 0 0 1.185.204C12.735 20.405 16 16.792 16 15" },
}};

constexpr std::array<LucideShape, 2u> kShapes_106 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M13 21h8" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" },
}};

constexpr std::array<LucideShape, 4u> kShapes_107 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m18 13-.654-4.736a4 4 0 0 0-2.756-3.266l-9.163-2.9a2 2 0 0 0-2.017.493l-.82.819a2 2 0 0 0-.492 2.017l2.9 9.163a4 4 0 0 0 3.266 2.756L13 18" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M18.648 12.352a1.205 1.205 0 0 1 1.704 0l1.296 1.296a1.205 1.205 0 0 1 0 1.704l-6.296 6.296a1.205 1.205 0 0 1-1.704 0l-1.296-1.296a1.205 1.205 0 0 1 0-1.704z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m3 3 6.586 6.586" },
    { LucideShapeKind::Circle, 11.0000f, 11.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 2u> kShapes_108 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 17v5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" },
}};

constexpr std::array<LucideShape, 4u> kShapes_109 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 17v5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m2 2 20 20" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11" },
}};

constexpr std::array<LucideShape, 3u> kShapes_110 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m12 9-8.414 8.414A2 2 0 0 0 3 18.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 3.828 21h1.344a2 2 0 0 0 1.414-.586L15 12" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m18 9 .4.4a1 1 0 1 1-3 3l-3.8-3.8a1 1 0 1 1 3-3l.4.4 3.4-3.4a1 1 0 1 1 3 3z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m2 22 .414-.414" },
}};

constexpr std::array<LucideShape, 1u> kShapes_111 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" },
}};

constexpr std::array<LucideShape, 2u> kShapes_112 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 12h14" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 5v14" },
}};

constexpr std::array<LucideShape, 1u> kShapes_113 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z" },
}};

constexpr std::array<LucideShape, 2u> kShapes_114 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 17h.01" },
}};

constexpr std::array<LucideShape, 8u> kShapes_115 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M19.07 4.93A10 10 0 0 0 6.99 3.34" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 6h.01" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2.29 9.62a10 10 0 1 0 19.02-1.27" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16.24 7.76a6 6 0 1 0-8.01 8.91" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 18h.01" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17.99 11.66a6 6 0 0 1-2.22 5.01" },
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m13.41 10.59 5.66-5.66" },
}};

constexpr std::array<LucideShape, 5u> kShapes_116 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16.247 7.761a6 6 0 0 1 0 8.478" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M19.075 4.933a10 10 0 0 1 0 14.134" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4.925 19.067a10 10 0 0 1 0-14.134" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7.753 16.239a6 6 0 0 1 0-8.478" },
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 1u> kShapes_117 = {{
    { LucideShapeKind::Rect, 2.0000f, 5.0000f, 20.0000f, 14.0000f, 2.0000f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 1u> kShapes_118 = {{
    { LucideShapeKind::Rect, 5.0000f, 2.0000f, 14.0000f, 20.0000f, 2.0000f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 4u> kShapes_119 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 3v5h-5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 16H3v5" },
}};

constexpr std::array<LucideShape, 4u> kShapes_120 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m17 2 4 4-4 4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 11v-1a4 4 0 0 1 4-4h14" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m7 22-4-4 4-4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 13v1a4 4 0 0 1-4 4H3" },
}};

constexpr std::array<LucideShape, 3u> kShapes_121 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m15.194 13.707 3.814 1.86-1.86 3.814" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16.472 7.528A5 10 0 1 0 13 21.798" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21.798 11A10 5 0 1 0 19 15.57" },
}};

constexpr std::array<LucideShape, 2u> kShapes_122 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 3v5h5" },
}};

constexpr std::array<LucideShape, 2u> kShapes_123 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 3v5h-5" },
}};

constexpr std::array<LucideShape, 3u> kShapes_124 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 5H6a2 2 0 0 0-2 2v3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m9 8 3-3-3-3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" },
}};

constexpr std::array<LucideShape, 3u> kShapes_125 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9 5h8.5a1 1 0 0 1 0 7h-11a1 1 0 0 0 0 7H15" },
    { LucideShapeKind::Circle, 18.0000f, 19.0000f, 3.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 6.0000f, 5.0000f, 3.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 5u> kShapes_126 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m14.5 12.5 2-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m11.5 9.5 2-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m8.5 6.5 2-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m17.5 15.5 2-2" },
}};

constexpr std::array<LucideShape, 3u> kShapes_127 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 3v4a1 1 0 0 0 1 1h7" },
}};

constexpr std::array<LucideShape, 4u> kShapes_128 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 7v11a1 1 0 0 0 1 1h11" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5.293 18.707 11 13" },
    { LucideShapeKind::Circle, 19.0000f, 19.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 5.0000f, 5.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 4u> kShapes_129 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 15H9v-5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16 3h5v5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 3 9 15" },
}};

constexpr std::array<LucideShape, 4u> kShapes_130 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 7V5a2 2 0 0 1 2-2h2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 3h2a2 2 0 0 1 2 2v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 17v2a2 2 0 0 1-2 2h-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 21H5a2 2 0 0 1-2-2v-2" },
}};

constexpr std::array<LucideShape, 5u> kShapes_131 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 7V5a2 2 0 0 1 2-2h2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 3h2a2 2 0 0 1 2 2v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 17v2a2 2 0 0 1-2 2h-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 21H5a2 2 0 0 1-2-2v-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 12h10" },
}};

constexpr std::array<LucideShape, 6u> kShapes_132 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 7V5a2 2 0 0 1 2-2h2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 3h2a2 2 0 0 1 2 2v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 17v2a2 2 0 0 1-2 2h-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 21H5a2 2 0 0 1-2-2v-2" },
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 3.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m16 16-1.9-1.9" },
}};

constexpr std::array<LucideShape, 5u> kShapes_133 = {{
    { LucideShapeKind::Circle, 6.0000f, 6.0000f, 3.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8.12 8.12 12 12" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20 4 8.12 15.88" },
    { LucideShapeKind::Circle, 6.0000f, 18.0000f, 3.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14.8 14.8 20 20" },
}};

constexpr std::array<LucideShape, 2u> kShapes_134 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m21 21-4.34-4.34" },
    { LucideShapeKind::Circle, 11.0000f, 11.0000f, 8.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 3u> kShapes_135 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z" },
    { LucideShapeKind::Rect, 3.0000f, 14.0000f, 7.0000f, 7.0000f, 1.0000f, 0.0f, "" },
    { LucideShapeKind::Circle, 17.5000f, 17.5000f, 3.5000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 1u> kShapes_136 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" },
}};

constexpr std::array<LucideShape, 3u> kShapes_137 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 22v-5.172a2 2 0 0 0-.586-1.414L9.5 13.5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14.5 14.5 12 17" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 8.8A6 6 0 0 1 13.8 20H10A6.5 6.5 0 0 1 7 8a5 5 0 0 1 10 0z" },
}};

constexpr std::array<LucideShape, 1u> kShapes_138 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M22 2 2 22" },
}};

constexpr std::array<LucideShape, 9u> kShapes_139 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10 5H3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 19H3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 3v4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16 17v4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 12h-9" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 19h-5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 5h-7" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 10v4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 12H3" },
}};

constexpr std::array<LucideShape, 4u> kShapes_140 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20 2v4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M22 4h-4" },
    { LucideShapeKind::Circle, 4.0000f, 20.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 4u> kShapes_141 = {{
    { LucideShapeKind::Rect, 4.0000f, 2.0000f, 16.0000f, 20.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 6h.01" },
    { LucideShapeKind::Circle, 12.0000f, 14.0000f, 4.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 14h.01" },
}};

constexpr std::array<LucideShape, 3u> kShapes_142 = {{
    { LucideShapeKind::Circle, 19.0000f, 5.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 5.0000f, 19.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 17A12 12 0 0 1 17 5" },
}};

constexpr std::array<LucideShape, 4u> kShapes_143 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16 3h5v5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 3H3v5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m15 9 6-6" },
}};

constexpr std::array<LucideShape, 10u> kShapes_144 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m12 19 8-3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 6h-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M18 8.172V5a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3.172" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m20 11-8 3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20 20a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-9a3 3 0 0 1 3-3h2a3 3 0 0 1 3 3z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 10h.01" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 2h.01" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 6h.01" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 4h.01" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 8h.01" },
}};

constexpr std::array<LucideShape, 3u> kShapes_145 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 9.536V7a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V5a4 4 0 0 1-4 4 4 4 0 0 0-4 4c0 2 1 3 1 5a5 5 0 0 1-1 3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 9a5 5 0 0 1 8 4 5 5 0 0 1-8-4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 21h14" },
}};

constexpr std::array<LucideShape, 1u> kShapes_146 = {{
    { LucideShapeKind::Rect, 3.0000f, 3.0000f, 18.0000f, 18.0000f, 2.0000f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 12u> kShapes_147 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 3a2 2 0 0 0-2 2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M19 3a2 2 0 0 1 2 2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 19a2 2 0 0 1-2 2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 21a2 2 0 0 1-2-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9 3h1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9 21h1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 3h1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 21h1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 9v1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 9v1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 14v1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 14v1" },
}};

constexpr std::array<LucideShape, 10u> kShapes_148 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12.034 12.681a.498.498 0 0 1 .647-.647l9 3.5a.5.5 0 0 1-.033.943l-3.444 1.068a1 1 0 0 0-.66.66l-1.067 3.443a.5.5 0 0 1-.943.033z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 3a2 2 0 0 0-2 2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M19 3a2 2 0 0 1 2 2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 21a2 2 0 0 1-2-2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9 3h1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9 21h2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 3h1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 9v1" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 9v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 14v1" },
}};

constexpr std::array<LucideShape, 2u> kShapes_149 = {{
    { LucideShapeKind::Rect, 3.0000f, 3.0000f, 18.0000f, 18.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 12h8" },
}};

constexpr std::array<LucideShape, 3u> kShapes_150 = {{
    { LucideShapeKind::Rect, 3.0000f, 3.0000f, 18.0000f, 18.0000f, 2.0000f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 12h8" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 8v8" },
}};

constexpr std::array<LucideShape, 3u> kShapes_151 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-6 0c0 2 1 2 1 3.5V13" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20 15.5a2.5 2.5 0 0 0-2.5-2.5h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 22h14" },
}};

constexpr std::array<LucideShape, 2u> kShapes_152 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10.029 4.285A2 2 0 0 0 7 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 4v16" },
}};

constexpr std::array<LucideShape, 5u> kShapes_153 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 9a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M15 3v5a1 1 0 0 0 1 1h5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 13h.01" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16 13h.01" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10 16s.8 1 2 1c1.3 0 2-1 2-1" },
}};

constexpr std::array<LucideShape, 9u> kShapes_154 = {{
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 4.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 2v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 20v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m4.93 4.93 1.41 1.41" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m17.66 17.66 1.41 1.41" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 12h2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20 12h2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m6.34 17.66-1.41 1.41" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m19.07 4.93-1.41 1.41" },
}};

constexpr std::array<LucideShape, 8u> kShapes_155 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 3v6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16 17a4 4 0 0 0-8 0" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m19.07 9.93-1.41 1.41" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 17h2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20 17h2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M22 21H2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m4.93 9.93 1.41 1.41" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m9 6 3-3 3 3" },
}};

constexpr std::array<LucideShape, 3u> kShapes_156 = {{
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 10.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 6.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 12.0000f, 12.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 1u> kShapes_157 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0" },
}};

constexpr std::array<LucideShape, 5u> kShapes_158 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 4H3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M18 8H6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M19 12H9" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16 16h-6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M11 20H9" },
}};

constexpr std::array<LucideShape, 5u> kShapes_159 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10 11v6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M14 11v6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M3 6h18" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" },
}};

constexpr std::array<LucideShape, 2u> kShapes_160 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16 17h6v-6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m22 17-8.5-8.5-5 5L2 7" },
}};

constexpr std::array<LucideShape, 2u> kShapes_161 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M16 7h6v6" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m22 7-8.5 8.5-5-5L2 17" },
}};

constexpr std::array<LucideShape, 1u> kShapes_162 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M22 18a2 2 0 0 1-2 2H3c-1.1 0-1.3-.6-.4-1.3L20.4 4.3c.9-.7 1.6-.4 1.6.7Z" },
}};

constexpr std::array<LucideShape, 3u> kShapes_163 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 4v16" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9 20h6" },
}};

constexpr std::array<LucideShape, 3u> kShapes_164 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 13v7a2 2 0 0 0 4 0" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12 2v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20.992 13a1 1 0 0 0 .97-1.274 10.284 10.284 0 0 0-19.923 0A1 1 0 0 0 3 13z" },
}};

constexpr std::array<LucideShape, 6u> kShapes_165 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17 20v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 7h2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M20 17h2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 2v2" },
}};

constexpr std::array<LucideShape, 2u> kShapes_166 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" },
    { LucideShapeKind::Rect, 2.0000f, 6.0000f, 14.0000f, 12.0000f, 2.0000f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 3u> kShapes_167 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M11 4.702a.7.7 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.7.7 0 0 0 11 19.298z" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m16.5 14.5 5-5" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m16.5 9.5 5 5" },
}};

constexpr std::array<LucideShape, 8u> kShapes_168 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m14 7 3 3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M5 6v4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M19 14v4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M10 2v2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M7 8H3" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M21 16h-4" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M11 3H9" },
}};

constexpr std::array<LucideShape, 3u> kShapes_169 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 12q2.5 2 5 0t5 0 5 0 5 0" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 19q2.5 2 5 0t5 0 5 0 5 0" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M2 5q2.5 2 5 0t5 0 5 0 5 0" },
}};

constexpr std::array<LucideShape, 7u> kShapes_170 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m10.586 5.414-5.172 5.172" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m18.586 13.414-5.172 5.172" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M6 12h12" },
    { LucideShapeKind::Circle, 12.0000f, 20.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 12.0000f, 4.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 20.0000f, 12.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Circle, 4.0000f, 12.0000f, 2.0000f, 0.0f, 0.0f, 0.0f, "" },
}};

constexpr std::array<LucideShape, 2u> kShapes_171 = {{
    { LucideShapeKind::Circle, 12.0000f, 5.0000f, 3.0000f, 0.0f, 0.0f, 0.0f, "" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M6.5 8a2 2 0 0 0-1.905 1.46L2.1 18.5A2 2 0 0 0 4 21h16a2 2 0 0 0 1.925-2.54L19.4 9.5A2 2 0 0 0 17.48 8Z" },
}};

constexpr std::array<LucideShape, 3u> kShapes_172 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M12.8 19.6A2 2 0 1 0 14 16H2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M17.5 8a2.5 2.5 0 1 1 2 4H2" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M9.8 4.4A2 2 0 1 1 11 8H2" },
}};

constexpr std::array<LucideShape, 2u> kShapes_173 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M18 6 6 18" },
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "m6 6 12 12" },
}};

constexpr std::array<LucideShape, 1u> kShapes_174 = {{
    { LucideShapeKind::Path, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, "M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z" },
}};

constexpr std::array<LucideSymbolEntry, 175u> kSymbols = {{
    { "Activity", kShapes_0 },
    { "AlignHorizontalDistributeCenter", kShapes_1 },
    { "AlignHorizontalSpaceBetween", kShapes_2 },
    { "AlignVerticalJustifyCenter", kShapes_3 },
    { "Anchor", kShapes_4 },
    { "ArrowDown", kShapes_5 },
    { "ArrowDownToLine", kShapes_6 },
    { "ArrowDownUp", kShapes_7 },
    { "ArrowLeftRight", kShapes_8 },
    { "ArrowRight", kShapes_9 },
    { "ArrowUp", kShapes_10 },
    { "AudioLines", kShapes_11 },
    { "AudioWaveform", kShapes_12 },
    { "Axis3d", kShapes_13 },
    { "Blend", kShapes_14 },
    { "Bookmark", kShapes_15 },
    { "Box", kShapes_16 },
    { "Boxes", kShapes_17 },
    { "BrickWall", kShapes_18 },
    { "Brush", kShapes_19 },
    { "Cable", kShapes_20 },
    { "Camera", kShapes_21 },
    { "ChartColumn", kShapes_22 },
    { "Check", kShapes_23 },
    { "ChevronDown", kShapes_24 },
    { "ChevronUp", kShapes_25 },
    { "Circle", kShapes_26 },
    { "CircleDashed", kShapes_27 },
    { "CircleDot", kShapes_28 },
    { "CircleMinus", kShapes_29 },
    { "CirclePlus", kShapes_30 },
    { "Cloud", kShapes_31 },
    { "CloudFog", kShapes_32 },
    { "Cog", kShapes_33 },
    { "Columns2", kShapes_34 },
    { "Compass", kShapes_35 },
    { "Cone", kShapes_36 },
    { "Container", kShapes_37 },
    { "Copy", kShapes_38 },
    { "CopyPlus", kShapes_39 },
    { "Crosshair", kShapes_40 },
    { "Cylinder", kShapes_41 },
    { "Diamond", kShapes_42 },
    { "Dices", kShapes_43 },
    { "Disc", kShapes_44 },
    { "Download", kShapes_45 },
    { "Droplet", kShapes_46 },
    { "Droplets", kShapes_47 },
    { "Ear", kShapes_48 },
    { "Earth", kShapes_49 },
    { "Ellipsis", kShapes_50 },
    { "Endless", kShapes_51 },
    { "Equal", kShapes_52 },
    { "Eraser", kShapes_53 },
    { "Expand", kShapes_54 },
    { "Eye", kShapes_55 },
    { "EyeOff", kShapes_56 },
    { "FileImage", kShapes_57 },
    { "Fingerprint", kShapes_58 },
    { "Flame", kShapes_59 },
    { "FlipHorizontal", kShapes_60 },
    { "FlipHorizontal2", kShapes_61 },
    { "Flower2", kShapes_62 },
    { "Focus", kShapes_63 },
    { "Folder", kShapes_64 },
    { "Footprints", kShapes_65 },
    { "Gauge", kShapes_66 },
    { "Gem", kShapes_67 },
    { "Globe", kShapes_68 },
    { "Grid2x2", kShapes_69 },
    { "Grip", kShapes_70 },
    { "Group", kShapes_71 },
    { "Hand", kShapes_72 },
    { "HardDrive", kShapes_73 },
    { "Headphones", kShapes_74 },
    { "Hexagon", kShapes_75 },
    { "Image", kShapes_76 },
    { "IterationCw", kShapes_77 },
    { "Lasso", kShapes_78 },
    { "Layers", kShapes_79 },
    { "LayoutGrid", kShapes_80 },
    { "Leaf", kShapes_81 },
    { "Library", kShapes_82 },
    { "Lightbulb", kShapes_83 },
    { "Link", kShapes_84 },
    { "ListOrdered", kShapes_85 },
    { "Lock", kShapes_86 },
    { "Magnet", kShapes_87 },
    { "Maximize2", kShapes_88 },
    { "Merge", kShapes_89 },
    { "MessageSquare", kShapes_90 },
    { "Minus", kShapes_91 },
    { "Mountain", kShapes_92 },
    { "MousePointer2", kShapes_93 },
    { "MousePointerClick", kShapes_94 },
    { "Move", kShapes_95 },
    { "Move3d", kShapes_96 },
    { "MoveDiagonal", kShapes_97 },
    { "MoveHorizontal", kShapes_98 },
    { "MoveUpRight", kShapes_99 },
    { "Navigation", kShapes_100 },
    { "Network", kShapes_101 },
    { "OctagonX", kShapes_102 },
    { "Orbit", kShapes_103 },
    { "PaintBucket", kShapes_104 },
    { "Paintbrush", kShapes_105 },
    { "PenLine", kShapes_106 },
    { "PenTool", kShapes_107 },
    { "Pin", kShapes_108 },
    { "PinOff", kShapes_109 },
    { "Pipette", kShapes_110 },
    { "Play", kShapes_111 },
    { "Plus", kShapes_112 },
    { "Puzzle", kShapes_113 },
    { "QuestionMark", kShapes_114 },
    { "Radar", kShapes_115 },
    { "Radio", kShapes_116 },
    { "RectangleHorizontal", kShapes_117 },
    { "RectangleVertical", kShapes_118 },
    { "RefreshCw", kShapes_119 },
    { "Repeat", kShapes_120 },
    { "Rotate3d", kShapes_121 },
    { "RotateCcw", kShapes_122 },
    { "RotateCw", kShapes_123 },
    { "RotateCwSquare", kShapes_124 },
    { "Route", kShapes_125 },
    { "Ruler", kShapes_126 },
    { "Save", kShapes_127 },
    { "Scale3d", kShapes_128 },
    { "Scaling", kShapes_129 },
    { "Scan", kShapes_130 },
    { "ScanLine", kShapes_131 },
    { "ScanSearch", kShapes_132 },
    { "Scissors", kShapes_133 },
    { "Search", kShapes_134 },
    { "Shapes", kShapes_135 },
    { "Shield", kShapes_136 },
    { "Shrub", kShapes_137 },
    { "Slash", kShapes_138 },
    { "SlidersHorizontal", kShapes_139 },
    { "Sparkles", kShapes_140 },
    { "Speaker", kShapes_141 },
    { "Spline", kShapes_142 },
    { "Split", kShapes_143 },
    { "SprayCan", kShapes_144 },
    { "Sprout", kShapes_145 },
    { "Square", kShapes_146 },
    { "SquareDashed", kShapes_147 },
    { "SquareDashedMousePointer", kShapes_148 },
    { "SquareMinus", kShapes_149 },
    { "SquarePlus", kShapes_150 },
    { "Stamp", kShapes_151 },
    { "StepForward", kShapes_152 },
    { "Sticker", kShapes_153 },
    { "Sun", kShapes_154 },
    { "Sunrise", kShapes_155 },
    { "Target", kShapes_156 },
    { "Thermometer", kShapes_157 },
    { "Tornado", kShapes_158 },
    { "Trash2", kShapes_159 },
    { "TrendingDown", kShapes_160 },
    { "TrendingUp", kShapes_161 },
    { "TriangleRight", kShapes_162 },
    { "Type", kShapes_163 },
    { "Umbrella", kShapes_164 },
    { "Unlink", kShapes_165 },
    { "Video", kShapes_166 },
    { "VolumeX", kShapes_167 },
    { "WandSparkles", kShapes_168 },
    { "Waves", kShapes_169 },
    { "Waypoints", kShapes_170 },
    { "Weight", kShapes_171 },
    { "Wind", kShapes_172 },
    { "X", kShapes_173 },
    { "Zap", kShapes_174 },
}};

[[nodiscard]] const LucideSymbolEntry* FindSymbol(std::string_view Name) noexcept
{
    const auto It = std::lower_bound(
        kSymbols.begin(), kSymbols.end(), Name,
        [](const LucideSymbolEntry& Entry, std::string_view Needle)
        {
            return std::string_view(Entry.Name) < Needle;
        });
    if (It != kSymbols.end() && std::string_view(It->Name) == Name)
    {
        return &(*It);
    }
    return nullptr;
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                                   TOOLDECKREPOSITORY                                                   
//------------------------------------------------------------------------------------------------------------------------

namespace ToolDeckRepository
{

[[nodiscard]] bool QuerySymbolRegistered(std::string_view SymbolName) noexcept
{
    const LucideSymbolEntry* Symbol = FindSymbol(SymbolName);
    return (Symbol != nullptr && std::string_view(Symbol->Name) == SymbolName);
}

std::span<const ToolDeckShelfEntry> QueryShelves() noexcept
{
    return kShelves;
}

std::span<const ToolDeckWorkspaceEntry> QueryWorkspaces() noexcept
{
    return kWorkspaces;
}

const ToolDeckWorkspaceEntry* FindWorkspace(std::string_view Key) noexcept
{
    for (const ToolDeckWorkspaceEntry& Entry : kWorkspaces)
    {
        if (Key == Entry.Key)
        {
            return &Entry;
        }
    }
    return nullptr;
}

const ToolDeckWorkspaceEntry* FindWorkspaceForHost(ToolDeckHostSurface Surface) noexcept
{
    if (Surface == ToolDeckHostSurface::None)
    {
        return nullptr;
    }
    for (const ToolDeckWorkspaceEntry& Entry : kWorkspaces)
    {
        if (Entry.HostSurface == Surface)
        {
            return &Entry;
        }
    }
    return nullptr;
}

uint32_t QueryWorkspaceOrdinal(const ToolDeckWorkspaceEntry& Workspace) noexcept
{
    if (&Workspace >= kWorkspaces.data() && &Workspace < kWorkspaces.data() + kWorkspaces.size())
    {
        return static_cast<uint32_t>(&Workspace - kWorkspaces.data());
    }
    return 0u;
}

void ConstructSymbol(
    PixelSpace&      Surface,
    std::string_view SymbolName,
    Point2D          TopLeft,
    float            SizePx,
    ColorRgba        Ink,
    float            StrokeWidth) noexcept
{
    const LucideSymbolEntry* Symbol = FindSymbol(SymbolName);
    if (Symbol == nullptr || std::string_view(Symbol->Name) != SymbolName)
    {
        Symbol = FindSymbol("QuestionMark");
    }
    if (Symbol == nullptr || SizePx <= 0.0f)
    {
        return;
    }

    const float Scale     = SizePx / 24.0f;
    const float Thickness = std::max(0.5f, StrokeWidth * Scale);
    for (const LucideShape& Shape : Symbol->Shapes)
    {
        switch (Shape.Kind)
        {
        case LucideShapeKind::Path:
        case LucideShapeKind::Polyline:
        case LucideShapeKind::Polygon:
            VectorIconRepository::StrokeSvgPath(
                Surface, Shape.Text, { TopLeft.X, TopLeft.Y, SizePx, Ink, StrokeWidth }, 24.0f);
            break;
        case LucideShapeKind::Rect:
            Surface.StrokeRectangle(
                { TopLeft.X + Shape.A * Scale, TopLeft.Y + Shape.B * Scale, Shape.C * Scale, Shape.D * Scale },
                Ink, Shape.Rx * Scale, Thickness);
            break;
        case LucideShapeKind::Circle:
            Surface.StrokeCircle(
                { TopLeft.X + Shape.A * Scale, TopLeft.Y + Shape.B * Scale },
                Shape.C * Scale, Ink, Thickness);
            break;
        case LucideShapeKind::Line:
            Surface.StrokeLine(
                { TopLeft.X + Shape.A * Scale, TopLeft.Y + Shape.B * Scale },
                { TopLeft.X + Shape.C * Scale, TopLeft.Y + Shape.D * Scale },
                Ink, Thickness);
            break;
        case LucideShapeKind::Ellipse:
        {
            std::array<Point2D, 32u> Ring {};
            for (uint32_t Step = 0u; Step < Ring.size(); ++Step)
            {
                const float Angle = (6.28318530718f * static_cast<float>(Step)) / static_cast<float>(Ring.size());
                Ring[Step] = {
                    TopLeft.X + (Shape.A + Shape.Rx * std::cos(Angle)) * Scale,
                    TopLeft.Y + (Shape.B + Shape.Ry * std::sin(Angle)) * Scale
                };
            }
            Surface.StrokePolyline(Ring, Ink, Thickness, true);
            break;
        }
        default:
            break;
        }
    }
}

} // namespace ToolDeckRepository

} // namespace Frontier
