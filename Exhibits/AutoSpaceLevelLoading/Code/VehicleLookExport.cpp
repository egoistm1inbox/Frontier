// Rebuild the authored ControlVehicle from its FCT1 source archives and optionally export
// its actual decoded triangles for the self-contained comparison page.
#include "Engine/Codecs/ControlVehicleSurfaceDecoder.h"

#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <string>

int main(int ArgumentCount, char** ArgumentVector)
{
    if (ArgumentCount < 2)
    {
        std::cerr << "usage: AutoSpaceVehicleLookExport <repository-root> [output-json]\n";
        return 2;
    }

    Frontier::Codecs::AssembledControlVehicle Vehicle {};
    std::string Diagnostic {};
    if (!Frontier::Codecs::ControlVehicleSurfaceDecoder::DecodeAssembledVehicle(
            ArgumentVector[1],
            Frontier::Codecs::VehicleCoordinateConvention::FrontierWorldZUp,
            Vehicle,
            Diagnostic))
    {
        std::cerr << "ControlVehicle decode failed: " << Diagnostic << '\n';
        return 1;
    }

    if (Vehicle.Triangles.size() != 25068u ||
        Vehicle.BodyTriangleCount == 0u ||
        Vehicle.RimTriangleCount == 0u ||
        Vehicle.TyreTriangleCount == 0u)
    {
        std::cerr << "Unexpected ControlVehicle mesh counts: triangles=" << Vehicle.Triangles.size()
                  << ", body=" << Vehicle.BodyTriangleCount
                  << ", rims=" << Vehicle.RimTriangleCount
                  << ", tyres=" << Vehicle.TyreTriangleCount << '\n';
        return 1;
    }

    if (ArgumentCount > 2)
    {
        std::ofstream Output(ArgumentVector[2], std::ios::binary);
        if (!Output)
        {
            std::cerr << "Unable to open output JSON path.\n";
            return 1;
        }
        Output << std::setprecision(7);
        Output << "{\"triangles\":[";
        bool First = true;
        for (const auto& Triangle : Vehicle.Triangles)
        {
            if (!First)
            {
                Output << ',';
            }
            First = false;
            Output << '['
                   << Triangle.CornerA.X << ',' << Triangle.CornerA.Y << ',' << Triangle.CornerA.Z << ','
                   << Triangle.CornerB.X << ',' << Triangle.CornerB.Y << ',' << Triangle.CornerB.Z << ','
                   << Triangle.CornerC.X << ',' << Triangle.CornerC.Y << ',' << Triangle.CornerC.Z << ','
                   << static_cast<uint32_t>(Triangle.SurfaceSlot) << ']';
        }
        Output << "],\"body_triangles\":" << Vehicle.BodyTriangleCount
               << ",\"rim_triangles\":" << Vehicle.RimTriangleCount
               << ",\"tyre_triangles\":" << Vehicle.TyreTriangleCount
               << ",\"bounds_min\":[" << Vehicle.BoundsMin.X << ',' << Vehicle.BoundsMin.Y << ',' << Vehicle.BoundsMin.Z << ']'
               << ",\"bounds_max\":[" << Vehicle.BoundsMax.X << ',' << Vehicle.BoundsMax.Y << ',' << Vehicle.BoundsMax.Z << "]}\n";
        if (!Output)
        {
            std::cerr << "Failed while writing vehicle mesh JSON.\n";
            return 1;
        }
    }

    std::cout << "{\"record\":\"control-vehicle-validation\",\"triangles\":" << Vehicle.Triangles.size()
              << ",\"body_triangles\":" << Vehicle.BodyTriangleCount
              << ",\"rim_triangles\":" << Vehicle.RimTriangleCount
              << ",\"tyre_triangles\":" << Vehicle.TyreTriangleCount
              << ",\"bounds_min\":[" << Vehicle.BoundsMin.X << ',' << Vehicle.BoundsMin.Y << ',' << Vehicle.BoundsMin.Z << ']'
              << ",\"bounds_max\":[" << Vehicle.BoundsMax.X << ',' << Vehicle.BoundsMax.Y << ',' << Vehicle.BoundsMax.Z << "]}\n";
    return 0;
}
