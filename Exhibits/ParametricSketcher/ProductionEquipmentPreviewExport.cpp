/*============================================================================================================================================
                                            PRODUCTIONEQUIPMENTPREVIEWEXPORT.CPP
============================================================================================================================================*/
// Exports tessellated SolidArc documents for the offline MegaPlant preview. CAD remains the source of truth.

#include "Engine/Codecs/SolidArcContainerCodec.h"
#include "Engine/Workspaces/ParametricSketcher/Document/SketcherDocumentCodec.h"

#include <array>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>

namespace
{
std::string Quote(const std::string& Value)
{
    std::string Result = "\"";
    for (const unsigned char Ch : Value)
    {
        if (Ch == '\\' || Ch == '"') Result.push_back('\\');
        if (Ch < 0x20) return "\"\"";
        Result.push_back(static_cast<char>(Ch));
    }
    return Result + "\"";
}
}

int main(int Argc, char** Argv)
{
    constexpr std::array Names { "CinemaCamera", "FluidHeadTripod", "BarnDoorFresnel", "LightTripodStand", "LedSpotHead",
                                 "RectangularSoftbox", "CircularSoftbox", "BroadcastCamera", "WheeledLightStand" };
    const std::filesystem::path Root = FRONTIER_REPO_ROOT_DIR;
    const auto Target = Root / "Experimental/MegaPlant/ProductionEquipmentData.js";
    std::ostringstream Output;
    Output << "// Generated from Content/SolidArc/ProductionEquipment/*.solidarc; do not hand-edit.\n";
    Output << "export const ProductionEquipmentData = {\n" << std::fixed << std::setprecision(6);
    bool FirstDocument = true;
    for (const char* Name : Names)
    {
        const auto Path = Root / "Content/SolidArc/ProductionEquipment" / (std::string(Name) + ".solidarc");
        const auto Authoring = Frontier::Workspaces::Sketcher::LoadSketcherDocumentFile(Path.string());
        Frontier::Codecs::SolidArcRuntimeDocument Runtime {};
        std::string Refusal {};
        if (!Authoring.Refusal.empty() || !Frontier::Codecs::SolidArcContainerDecoder::DecodeFromFile(Path, Runtime, Refusal) ||
            !Runtime.GeometryPresent || Runtime.Geometry.Network.Faces.empty() ||
            Runtime.Geometry.FaceCornerNormals.size() != Runtime.Geometry.Network.Faces.size() * 9u)
        {
            std::cerr << Name << ": unable to read triangle geometry: " << Authoring.Refusal << Refusal << '\n';
            return 1;
        }
        if (!FirstDocument) Output << ",\n";
        FirstDocument = false;
        Output << Quote(Name) << ":[";
        bool FirstPart = true;
        const auto& Network = Runtime.Geometry.Network;
        for (const auto& Slot : Runtime.Geometry.SurfaceSlots)
        {
            const auto Matcap = Authoring.Appearance.BodyMatcaps.find(Slot.SlotTitle);
            const auto Caption = Authoring.Captions.find(Slot.SlotTitle);
            if (!FirstPart) Output << ',';
            FirstPart = false;
            Output << "{name:" << Quote(Caption == Authoring.Captions.end() ? Slot.SlotTitle : Caption->second)
                   << ",material:" << Quote(Matcap == Authoring.Appearance.BodyMatcaps.end() ? Authoring.Appearance.BodyMatcap : Matcap->second)
                   << ",vertices:[";
            bool FirstValue = true;
            for (std::size_t FaceIndex = 0; FaceIndex < Network.Faces.size(); ++FaceIndex)
            {
                const auto& Face = Network.Faces[FaceIndex];
                if (Face.PartGroupOrdinal != Slot.PartGroupOrdinal) continue;
                if (Face.CornerCount != 3u || Face.BoundaryLoopEdgeIndex >= Network.Edges.size())
                {
                    std::cerr << Name << ": non-triangular or invalid face\n";
                    return 1;
                }
                auto EdgeIndex = Face.BoundaryLoopEdgeIndex;
                for (std::size_t Corner = 0; Corner < 3; ++Corner)
                {
                    if (EdgeIndex >= Network.Edges.size() || Network.Edges[EdgeIndex].OriginVertexIndex >= Network.Vertices.size())
                    {
                        std::cerr << Name << ": invalid triangle edge\n";
                        return 1;
                    }
                    const auto& Edge = Network.Edges[EdgeIndex];
                    const auto& Position = Network.Vertices[Edge.OriginVertexIndex].Axes;
                    const auto NormalOffset = FaceIndex * 9u + Corner * 3u;
                    if (!FirstValue) Output << ',';
                    FirstValue = false;
                    Output << Position.X << ',' << Position.Y << ',' << Position.Z << ','
                           << Runtime.Geometry.FaceCornerNormals[NormalOffset] << ','
                           << Runtime.Geometry.FaceCornerNormals[NormalOffset + 1u] << ','
                           << Runtime.Geometry.FaceCornerNormals[NormalOffset + 2u];
                    EdgeIndex = Edge.NextEdgeIndex;
                }
            }
            Output << "]}";
        }
        Output << ']';
        std::cout << Name << ": " << Network.Faces.size() << " CAD triangles\n";
    }
    Output << "\n};\n";
    if (Argc > 1 && std::string(Argv[1]) == "--check")
    {
        std::ifstream Existing(Target, std::ios::binary);
        std::ostringstream Contents;
        Contents << Existing.rdbuf();
        if (!Existing || Contents.str() != Output.str())
        {
            std::cerr << "ProductionEquipmentData.js does not match its SolidArc sources\n";
            return 1;
        }
    }
    else
    {
        std::ofstream Destination(Target, std::ios::binary | std::ios::trunc);
        Destination << Output.str();
        if (!Destination) return 1;
    }
    return 0;
}
