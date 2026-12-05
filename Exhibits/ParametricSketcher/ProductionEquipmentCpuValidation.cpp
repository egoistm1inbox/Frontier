/*============================================================================================================================================
                                             PRODUCTIONEQUIPMENTCPUVALIDATION.CPP
============================================================================================================================================*/
// CPU checks for the newly authored production equipment documents and their on-disk SolidArc containers.

#include "Engine/Codecs/SolidArcContainerCodec.h"
#include "Engine/Workspaces/ParametricSketcher/Document/SketcherDocumentCodec.h"
#include "Engine/Workspaces/ParametricSketcher/Document/SketcherScene.h"
#include "Engine/Workspaces/ParametricSketcher/Document/SolidArcProductionEquipment.h"

#include <array>
#include <cmath>
#include <cstdio>
#include <filesystem>
#include <string>

using namespace Frontier::Workspaces::Sketcher;

int main()
{
    constexpr std::array Ordinals {
        ProductionEquipmentOrdinal::CircularSoftbox,
        ProductionEquipmentOrdinal::LightTripodStand,
        ProductionEquipmentOrdinal::LedSpotHead,
        ProductionEquipmentOrdinal::RectangularSoftbox,
        ProductionEquipmentOrdinal::BroadcastCamera,
    };
    const std::filesystem::path Directory = std::filesystem::path(FRONTIER_REPO_ROOT_DIR) / "Content/SolidArc/ProductionEquipment";
    for (const auto Ordinal : Ordinals)
    {
        const auto& Descriptor = RetrieveProductionEquipmentDescriptor(Ordinal);
        std::string Diagnostic {};
        const SketcherDocument Constructed = ConstructProductionEquipmentDocument(Ordinal, Diagnostic);
        if (!Diagnostic.empty() || !Constructed.Summary.SoundCondition || Constructed.Summary.Bodies.empty())
        {
            std::fprintf(stderr, "%s: construction failed: %s\n", std::string(Descriptor.Identifier).c_str(), Diagnostic.c_str());
            return 1;
        }
        const auto Path = Directory / std::string(Descriptor.ContainerFilename);
        const SketcherDocumentFile File = LoadSketcherDocumentFile(Path.string());
        if (!File.Refusal.empty() || File.Tree.Steps.size() != Constructed.Tree.Steps.size())
        {
            std::fprintf(stderr, "%s: stored feature tree mismatch: %s\n", std::string(Descriptor.Identifier).c_str(), File.Refusal.c_str());
            return 1;
        }
        SketcherDocument Replayed = CreateSketcherDocument(File.Title);
        Replayed.Tree = File.Tree;
        Replayed.Captions = File.Captions;
        Replayed.Appearance = File.Appearance;
        RegenerateSketcherDocument(Replayed, true);
        const SketcherScene Scene = BuildSketcherScene(Replayed);
        if (!Replayed.Summary.SoundCondition || Replayed.Summary.Bodies.size() != Constructed.Summary.Bodies.size() ||
            Scene.Corners.empty() || EncodeSketcherDocument(Replayed) != EncodeSketcherDocument(Constructed))
        {
            std::fprintf(stderr, "%s: feature tree replay failed\n", std::string(Descriptor.Identifier).c_str());
            return 1;
        }
        Frontier::Codecs::SolidArcRuntimeDocument Runtime {};
        if (!Frontier::Codecs::SolidArcContainerDecoder::DecodeFromFile(Path, Runtime, Diagnostic) ||
            !Runtime.GeometryPresent || !Runtime.CurvesPresent || Runtime.Geometry.Network.Faces.empty() ||
            Runtime.Geometry.SurfaceSlots.size() != Constructed.Summary.Bodies.size())
        {
            std::fprintf(stderr, "%s: container decode failed: %s\n", std::string(Descriptor.Identifier).c_str(), Diagnostic.c_str());
            return 1;
        }
        std::printf("%s: %zu steps, %zu bodies, %zu runtime faces\n", std::string(Descriptor.Identifier).c_str(),
                    Constructed.Tree.Steps.size(), Constructed.Summary.Bodies.size(), Runtime.Geometry.Network.Faces.size());
    }
    std::string Diagnostic {};
    const SketcherDocument Variant = ConstructCircularSoftboxDocument({ 0.72, 0.48 }, Diagnostic);
    const SketcherScene Scene = BuildSketcherScene(Variant);
    if (!Diagnostic.empty() || !Variant.Summary.SoundCondition || Scene.Corners.empty() ||
        std::abs(Scene.BoundsHigh[0] - Scene.BoundsLow[0] - 0.72) > 0.01 || std::abs(Scene.BoundsLow[1] + 0.48) > 0.005)
    {
        std::fprintf(stderr, "CircularSoftbox variant failed: %s\n", Diagnostic.c_str());
        return 1;
    }
    (void)ConstructCircularSoftboxDocument({ 0.0, 0.48 }, Diagnostic);
    if (Diagnostic.empty())
    {
        std::fprintf(stderr, "CircularSoftbox accepted an invalid aperture\n");
        return 1;
    }
    return 0;
}
