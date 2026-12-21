/*============================================================================================================================================
                                                        LEVELLOADINGVALIDATION.CPP
============================================================================================================================================*/
// 🧩 Repeatable end-to-end timing and correctness validation for disk-backed AutoSpace lobby loading

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Projects/AutoSpace/Source/Serialization/AutoSpaceSpaceResourceRepository.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <cstdint>
#include <cstdlib>
#include <filesystem>
#include <iomanip>
#include <iostream>
#include <string>
#include <string_view>
#include <vector>

namespace
{

using AutoSpace::AutoSpaceSpaceResourceRepository;
using AutoSpace::LobbyArchiveSummary;
using AutoSpace::LobbyLoadedCameraPreset;
using AutoSpace::StudioLobbyId;
using Frontier::GeometricRaster::ShowcaseWorldSceneBundle;

struct LobbyTiming
{
    StudioLobbyId Lobby = StudioLobbyId::StudioLobby1Cyclorama;
    std::string   Scenario {};
    std::string   Label {};
    uint32_t      Repetition = 0u;
    double        ElapsedMilliseconds = 0.0;
    std::size_t   PlacementCount = 0u;
    std::size_t   UniqueGeometryCount = 0u;
    AutoSpace::LobbyLoadPhaseDurations Durations {};
    bool          LoadSucceeded = false;
    std::string   Diagnostic {};
};

[[nodiscard]] std::array<std::pair<StudioLobbyId, const char*>, 4u> EnumerateDiskBackedLobbies() noexcept
{
    return {{
        { StudioLobbyId::StudioLobby1Cyclorama, "Lobby 1 · Cyclorama" },
        { StudioLobbyId::StudioLobby2ForestStage, "Lobby 2 · Forest Stage" },
        { StudioLobbyId::StudioLobby3RacingGarage, "Lobby 3 · Racing Garage" },
        { StudioLobbyId::StudioLobby4TrainingGround, "Lobby 4 · Training Ground" },
    }};
}

[[nodiscard]] LobbyTiming MeasureLobbyLoad(
    const std::filesystem::path& ProjectRoot,
    StudioLobbyId                Lobby,
    std::string_view              Scenario,
    const char*                  Label,
    uint32_t                     Repetition)
{
    ShowcaseWorldSceneBundle Bundle {};
    std::vector<LobbyLoadedCameraPreset> ExtraCameras {};
    LobbyArchiveSummary Summary {};
    std::string Diagnostic {};

    const auto Start = std::chrono::steady_clock::now();
    const bool Loaded = AutoSpaceSpaceResourceRepository::LoadLobbyFromDisk(
        ProjectRoot,
        Lobby,
        1280u,
        720u,
        Bundle,
        ExtraCameras,
        Summary,
        Diagnostic);
    const auto End = std::chrono::steady_clock::now();

    LobbyTiming Timing {};
    Timing.Lobby = Lobby;
    Timing.Scenario = std::string(Scenario);
    Timing.Label = Label;
    Timing.Repetition = Repetition;
    Timing.ElapsedMilliseconds = std::chrono::duration<double, std::milli>(End - Start).count();
    Timing.PlacementCount = Bundle.Objects.size();
    Timing.UniqueGeometryCount = Bundle.DynamicGeometryAssets.size();
    Timing.Durations = Summary.LoadDurations;
    bool SceneReferencesValid = Bundle.Scene.ClusterInstances.size() == Summary.PlacementEntriesCount;
    for (const auto& Entry : Bundle.Objects)
    {
        SceneReferencesValid = SceneReferencesValid &&
            !Entry.StableIdentifier.empty() &&
            Entry.ClusterInstanceIndex < Bundle.Scene.ClusterInstances.size() &&
            Bundle.Scene.ClusterInstances[Entry.ClusterInstanceIndex].PyramidAsset != nullptr;
    }
    Timing.LoadSucceeded = Loaded && Summary.LoadedFromDisk &&
        Summary.GeometryFilesCount == Bundle.DynamicGeometryAssets.size() &&
        Summary.PlacementEntriesCount == Bundle.Objects.size() &&
        SceneReferencesValid;
    Timing.Diagnostic = std::move(Diagnostic);
    return Timing;
}

[[nodiscard]] std::string EscapeJsonString(std::string_view Text)
{
    std::string Escaped;
    Escaped.reserve(Text.size());
    for (const unsigned char Character : Text)
    {
        switch (Character)
        {
            case '\\': Escaped += "\\\\"; break;
            case '"': Escaped += "\\\""; break;
            case '\n': Escaped += "\\n"; break;
            case '\r': Escaped += "\\r"; break;
            case '\t': Escaped += "\\t"; break;
            default:
                if (Character < 0x20u)
                {
                    Escaped += '?';
                }
                else
                {
                    Escaped += static_cast<char>(Character);
                }
                break;
        }
    }
    return Escaped;
}

void WriteTiming(const LobbyTiming& Timing)
{
    std::cout << "{\"scenario\":\"" << EscapeJsonString(Timing.Scenario)
              << "\",\"lobby\":\"" << EscapeJsonString(Timing.Label)
              << "\",\"repetition\":" << Timing.Repetition
              << ",\"elapsed_ms\":" << std::fixed << std::setprecision(3) << Timing.ElapsedMilliseconds
              << ",\"placements\":" << Timing.PlacementCount
              << ",\"unique_geometry_assets\":" << Timing.UniqueGeometryCount
              << ",\"phases_ms\":{\"world_decode\":" << Timing.Durations.WorldDecodeMilliseconds
              << ",\"atmosphere_decode\":" << Timing.Durations.AtmosphereDecodeMilliseconds
              << ",\"material_decode\":" << Timing.Durations.MaterialDecodeMilliseconds
              << ",\"photometry_decode\":" << Timing.Durations.PhotometryDecodeMilliseconds
              << ",\"geometry_decode\":" << Timing.Durations.GeometryDecodeMilliseconds
              << ",\"geometry_assembly\":" << Timing.Durations.GeometryAssemblyMilliseconds
              << ",\"spatial_acceleration\":" << Timing.Durations.SpatialAccelerationMilliseconds
              << ",\"camera_assembly\":" << Timing.Durations.CameraAssemblyMilliseconds
              << ",\"loader_total\":" << Timing.Durations.TotalMilliseconds << '}'
              << ",\"loaded\":" << (Timing.LoadSucceeded ? "true" : "false")
              << ",\"diagnostic\":\"" << EscapeJsonString(Timing.Diagnostic) << "\"}\n";
}

} // namespace

int main(int ArgumentCount, char** ArgumentVector)
{
    const std::filesystem::path ProjectRoot = (ArgumentCount > 1)
        ? std::filesystem::path(ArgumentVector[1])
        : std::filesystem::path("Projects/AutoSpace");
    const uint32_t RepetitionCount = (ArgumentCount > 2)
        ? static_cast<uint32_t>(std::max(1, std::atoi(ArgumentVector[2])))
        : 5u;

    const bool SwitchingSequenceEnabled = ArgumentCount > 3 &&
        std::string_view(ArgumentVector[3]) == "--switching-sequence";
    const std::string_view Scenario = SwitchingSequenceEnabled
        ? "switching_sequence"
        : "same_lobby_repetition";

    std::cout << "{\"record\":\"autospace-level-load-benchmark\",\"scenario\":\"" << Scenario
              << "\",\"project\":\"AutoSpace\",\"repetitions_per_lobby\":" << RepetitionCount << "}\n";

    uint32_t FailureCount = 0u;
    auto MeasureAndRecord = [&](StudioLobbyId Lobby, const char* Label, uint32_t Repetition)
    {
        const LobbyTiming Timing = MeasureLobbyLoad(ProjectRoot, Lobby, Scenario, Label, Repetition);
        WriteTiming(Timing);
        if (!Timing.LoadSucceeded)
        {
            ++FailureCount;
        }
    };

    if (SwitchingSequenceEnabled)
    {
        for (uint32_t Repetition = 0u; Repetition < RepetitionCount; ++Repetition)
        {
            for (const auto& [Lobby, Label] : EnumerateDiskBackedLobbies())
            {
                MeasureAndRecord(Lobby, Label, Repetition);
            }
        }
    }
    else
    {
        for (const auto& [Lobby, Label] : EnumerateDiskBackedLobbies())
        {
            for (uint32_t Repetition = 0u; Repetition < RepetitionCount; ++Repetition)
            {
                MeasureAndRecord(Lobby, Label, Repetition);
            }
        }
    }

    std::cout << "{\"record\":\"validation-summary\",\"failed_loads\":" << FailureCount << "}\n";
    return FailureCount == 0u ? 0 : 1;
}
