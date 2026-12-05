/*============================================================================================================================================
                                                         MATERIALWORKSPACESESSION.CPP
============================================================================================================================================*/
// 🧩 Implementation of MaterialWorkspaceSession (modular preset switching, non-destructive layer stack mutations & 120 Hz parameter updates)

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/Material/MaterialWorkspaceSession.h"

#include <algorithm>
#include <cmath>
#include <fstream>
#include <iterator>

namespace Frontier::Workspaces
{

MaterialWorkspaceSession::MaterialWorkspaceSession()
{
    PresetRepository = MaterialSpace::Dynamic::BuildAllDynamicMaterialPresets();

    // Open 3 curated default tabs showing the breadth of Frontier's modular dynamic material architecture
    DocumentTabs.push_back({
        "Volcanic Pahoehoe",
        MaterialSpace::Dynamic::ConstructDynamicMaterialPreset(MaterialSpace::Dynamic::DynamicPresetIdentity::VolcanicPahoehoeMagma),
        0u
    });
    DocumentTabs.push_back({
        "Hex Energy Barrier",
        MaterialSpace::Dynamic::ConstructDynamicMaterialPreset(MaterialSpace::Dynamic::DynamicPresetIdentity::HexagonalEnergyBarrier),
        0u
    });
    DocumentTabs.push_back({
        "Surface Transition",
        MaterialSpace::Dynamic::ConstructDynamicMaterialPreset(MaterialSpace::Dynamic::DynamicPresetIdentity::SurfaceMaterialTransition),
        0u
    });

    ActiveTabIndex = 0u;
    AdvanceSimulationClock(0.0);
}

MaterialSpace::Dynamic::DynamicMaterialRecipe& MaterialWorkspaceSession::AccessActiveRecipe() noexcept
{
    return DocumentTabs[ActiveTabIndex].Recipe;
}

const MaterialSpace::Dynamic::DynamicMaterialRecipe& MaterialWorkspaceSession::InspectActiveRecipe() const noexcept
{
    return DocumentTabs[ActiveTabIndex].Recipe;
}

std::size_t MaterialWorkspaceSession::QuerySelectedLayerIndex() const noexcept
{
    const auto& Tab = DocumentTabs[ActiveTabIndex];
    if (Tab.Recipe.LayerStack.Layers.empty())
    {
        return 0u;
    }
    return std::min(Tab.SelectedLayerIndex, Tab.Recipe.LayerStack.Layers.size() - 1u);
}

void MaterialWorkspaceSession::SelectPresetIdentity(MaterialSpace::Dynamic::DynamicPresetIdentity Identity)
{
    auto& Tab = DocumentTabs[ActiveTabIndex];
    Tab.Recipe = MaterialSpace::Dynamic::ConstructDynamicMaterialPreset(Identity);
    Tab.TabTitle = Tab.Recipe.DisplayTitle;
    Tab.SelectedLayerIndex = 0u;
    LastCompiledSignatureHash = MaterialSpace::Dynamic::CompileMaterialLayerStack(Tab.Recipe).StructuralHash;
    StatusMessage = "Loaded modular preset: " + Tab.Recipe.DisplayTitle;
    DirtyPreviewRequested = true;
}

bool MaterialWorkspaceSession::SelectPresetIdentifier(std::string_view RecipeId)
{
    MaterialSpace::Dynamic::DynamicMaterialRecipe Loaded {};
    if (!MaterialSpace::Dynamic::FindDynamicMaterialPreset(RecipeId, Loaded))
    {
        return false;
    }
    auto& Tab = DocumentTabs[ActiveTabIndex];
    Tab.Recipe = std::move(Loaded);
    Tab.TabTitle = Tab.Recipe.DisplayTitle;
    Tab.SelectedLayerIndex = 0u;
    LastCompiledSignatureHash = MaterialSpace::Dynamic::CompileMaterialLayerStack(Tab.Recipe).StructuralHash;
    StatusMessage = "Loaded modular preset: " + Tab.Recipe.DisplayTitle;
    DirtyPreviewRequested = true;
    return true;
}

void MaterialWorkspaceSession::SelectLayer(std::size_t LayerIndex) noexcept
{
    auto& Tab = DocumentTabs[ActiveTabIndex];
    if (!Tab.Recipe.LayerStack.Layers.empty())
    {
        Tab.SelectedLayerIndex = std::min(LayerIndex, Tab.Recipe.LayerStack.Layers.size() - 1u);
    }
}

void MaterialWorkspaceSession::AppendProceduralLayer()
{
    auto& Recipe = AccessActiveRecipe();
    MaterialSpace::Dynamic::MaterialLayerEntry Entry {};
    Entry.LayerTitle   = "Procedural Relief Field";
    Entry.Category     = MaterialSpace::Dynamic::MaterialLayerCategory::ProceduralFieldLayer;
    Entry.FieldPattern = MaterialSpace::Dynamic::ProceduralFieldPattern::DualScaleVoronoiFaults;
    Entry.DriverMode   = MaterialSpace::Dynamic::ParameterDriverMode::PlaybackClock;
    Recipe.LayerStack.AppendLayer(std::move(Entry));
    MaterialSpace::Dynamic::SynchronizeRecipeParameters(Recipe);
    DocumentTabs[ActiveTabIndex].SelectedLayerIndex = Recipe.LayerStack.Layers.size() - 1u;
    LastCompiledSignatureHash = MaterialSpace::Dynamic::CompileMaterialLayerStack(Recipe).StructuralHash;
    StatusMessage = "Appended ProceduralFieldLayer to stack";
    DirtyPreviewRequested = true;
}

void MaterialWorkspaceSession::AppendTransitionLayer()
{
    auto& Recipe = AccessActiveRecipe();
    MaterialSpace::Dynamic::MaterialLayerEntry Entry {};
    Entry.LayerTitle       = "Finish A -> Finish B Sweep";
    Entry.Category         = MaterialSpace::Dynamic::MaterialLayerCategory::SurfaceTransitionLayer;
    Entry.MaskMode         = MaterialSpace::Dynamic::MaskModifierMode::SweepWaveMask;
    Entry.DriverMode       = MaterialSpace::Dynamic::ParameterDriverMode::ExternalTimeline;
    Entry.SeamGlowStrength = 2.4f;
    Recipe.LayerStack.AppendLayer(std::move(Entry));
    MaterialSpace::Dynamic::SynchronizeRecipeParameters(Recipe);
    DocumentTabs[ActiveTabIndex].SelectedLayerIndex = Recipe.LayerStack.Layers.size() - 1u;
    LastCompiledSignatureHash = MaterialSpace::Dynamic::CompileMaterialLayerStack(Recipe).StructuralHash;
    StatusMessage = "Appended SurfaceTransitionLayer to stack";
    DirtyPreviewRequested = true;
}

void MaterialWorkspaceSession::RemoveSelectedLayer()
{
    auto& Tab = DocumentTabs[ActiveTabIndex];
    if (Tab.Recipe.LayerStack.RemoveLayer(QuerySelectedLayerIndex()))
    {
        MaterialSpace::Dynamic::SynchronizeRecipeParameters(Tab.Recipe);
        Tab.SelectedLayerIndex = std::min(Tab.SelectedLayerIndex, Tab.Recipe.LayerStack.Layers.size() - 1u);
        LastCompiledSignatureHash = MaterialSpace::Dynamic::CompileMaterialLayerStack(Tab.Recipe).StructuralHash;
        StatusMessage = "Removed layer from stack";
        DirtyPreviewRequested = true;
    }
}

void MaterialWorkspaceSession::ToggleLayerVisibility(std::size_t LayerIndex) noexcept
{
    auto& Recipe = AccessActiveRecipe();
    Recipe.LayerStack.ToggleLayerVisibility(LayerIndex);
    MaterialSpace::Dynamic::SynchronizeRecipeParameters(Recipe);
    LastCompiledSignatureHash = MaterialSpace::Dynamic::CompileMaterialLayerStack(Recipe).StructuralHash;
    DirtyPreviewRequested = true;
}

void MaterialWorkspaceSession::ToggleLayerSolo(std::size_t LayerIndex) noexcept
{
    auto& Recipe = AccessActiveRecipe();
    Recipe.LayerStack.ToggleLayerSolo(LayerIndex);
    MaterialSpace::Dynamic::SynchronizeRecipeParameters(Recipe);
    LastCompiledSignatureHash = MaterialSpace::Dynamic::CompileMaterialLayerStack(Recipe).StructuralHash;
    DirtyPreviewRequested = true;
}

void MaterialWorkspaceSession::AssignLayerVisibility(std::size_t LayerIndex, bool Visible) noexcept
{
    auto& Recipe = AccessActiveRecipe();
    if (LayerIndex >= Recipe.LayerStack.Layers.size()) return;
    if (Recipe.LayerStack.Layers[LayerIndex].VisibilityEnabled == Visible) return;
    Recipe.LayerStack.Layers[LayerIndex].VisibilityEnabled = Visible;
    MaterialSpace::Dynamic::SynchronizeRecipeParameters(Recipe);
    LastCompiledSignatureHash = MaterialSpace::Dynamic::CompileMaterialLayerStack(Recipe).StructuralHash;
    DirtyPreviewRequested = true;
}

void MaterialWorkspaceSession::AssignLayerSolo(std::size_t LayerIndex, bool Solo) noexcept
{
    auto& Recipe = AccessActiveRecipe();
    if (LayerIndex >= Recipe.LayerStack.Layers.size()) return;
    if (Recipe.LayerStack.Layers[LayerIndex].SoloEnabled == Solo) return;
    Recipe.LayerStack.Layers[LayerIndex].SoloEnabled = Solo;
    MaterialSpace::Dynamic::SynchronizeRecipeParameters(Recipe);
    LastCompiledSignatureHash = MaterialSpace::Dynamic::CompileMaterialLayerStack(Recipe).StructuralHash;
    DirtyPreviewRequested = true;
}

void MaterialWorkspaceSession::TriggerViewportImpactPulse(Mathematics::Axis3D LocalHitDirection) noexcept
{
    auto& Recipe = AccessActiveRecipe();
    MaterialSpace::Dynamic::TriggerImpactPulse(Recipe.Parameters, LocalHitDirection);
    StatusMessage = "Triggered 3D geodesic impact ripple";
    DirtyPreviewRequested = true;
}

void MaterialWorkspaceSession::AdvanceSimulationClock(double DeltaSeconds) noexcept
{
    if (PlaybackRunning && DeltaSeconds > 0.0)
    {
        PlaybackClockSeconds += DeltaSeconds;
        DirtyPreviewRequested = true;
    }

    auto& Recipe = AccessActiveRecipe();
    MaterialSpace::Dynamic::DynamicDriverInputs Inputs {};
    Inputs.ElapsedSeconds      = PlaybackClockSeconds;
    Inputs.ExternalProgress    = Recipe.Parameters.TransitionProgress;
    Inputs.GlobalRainIntensity = Recipe.Parameters.WeatherRainIntensity;
    Inputs.GlobalSnowDepth     = Recipe.Parameters.WeatherSnowDepth;
    Inputs.UseExternalProgress = (static_cast<MaterialSpace::Dynamic::ParameterDriverMode>(Recipe.Parameters.PrimaryDriverOrdinal) ==
                                  MaterialSpace::Dynamic::ParameterDriverMode::ExternalTimeline);
    MaterialSpace::Dynamic::ResolveDynamicParameters(Recipe.Parameters, Inputs);
    LastCompiledSignatureHash = MaterialSpace::Dynamic::CompileMaterialLayerStack(Recipe).StructuralHash;
}

void MaterialWorkspaceSession::RequestChannelSnapshotBake() noexcept
{
    ChannelBakeCompleted = true;
    StatusMessage = "Baked static OpenPBR channel snapshots (Albedo / Roughness / Normal / Glow)";
}


//------------------------------------------------------------------------------------------------------------------------
//                                               M6 TOOLDECK MUTATORS
//------------------------------------------------------------------------------------------------------------------------

const std::array<const char*, 8u>& MaterialWorkspaceSession::InspectRenderModeLabels() noexcept
{
    static const std::array<const char*, 8u> Labels {{
        "Final (OpenPBR)", "Albedo", "Roughness", "Metallic", "Normals", "Glow", "Opacity", "UV checker"
    }};
    return Labels;
}

void MaterialWorkspaceSession::OpenPresetInNewTab()
{
    const auto& Active = InspectActiveRecipe();
    DocumentTabs.push_back({ Active.DisplayTitle, Active, 0u });
    ActiveTabIndex = DocumentTabs.size() - 1u;
    StatusMessage = "Opened preset in new material tab";
    DirtyPreviewRequested = true;
}

void MaterialWorkspaceSession::CloseActiveTab() noexcept
{
    if (DocumentTabs.size() <= 1u)
    {
        return;
    }
    DocumentTabs.erase(DocumentTabs.begin() + static_cast<std::ptrdiff_t>(ActiveTabIndex));
    ActiveTabIndex = std::min(ActiveTabIndex, DocumentTabs.size() - 1u);
    StatusMessage = "Closed material tab";
    DirtyPreviewRequested = true;
}

void MaterialWorkspaceSession::SelectNextTab() noexcept
{
    if (DocumentTabs.empty())
    {
        return;
    }
    ActiveTabIndex = (ActiveTabIndex + 1u) % DocumentTabs.size();
    StatusMessage = "Active material: " + DocumentTabs[ActiveTabIndex].TabTitle;
    DirtyPreviewRequested = true;
}

void MaterialWorkspaceSession::DuplicateActiveTab()
{
    auto CopyTab = DocumentTabs[ActiveTabIndex];
    CopyTab.TabTitle += " (Copy)";
    CopyTab.Recipe.DisplayTitle = CopyTab.TabTitle;
    CopyTab.Recipe.RecipeId += "-copy";
    DocumentTabs.insert(DocumentTabs.begin() + static_cast<std::ptrdiff_t>(ActiveTabIndex + 1u), std::move(CopyTab));
    ++ActiveTabIndex;
    StatusMessage = "Duplicated material recipe into new tab";
    DirtyPreviewRequested = true;
}

void MaterialWorkspaceSession::ResetActivePreset()
{
    if (SelectPresetIdentifier(InspectActiveRecipe().RecipeId))
    {
        return;
    }
    SelectPresetIdentity(InspectActiveRecipe().PresetIdentity);
}

void MaterialWorkspaceSession::SelectNextPreset()
{
    if (PresetRepository.empty())
    {
        return;
    }
    const std::string_view ActiveId = InspectActiveRecipe().RecipeId;
    std::size_t Found = 0u;
    for (std::size_t Idx = 0u; Idx < PresetRepository.size(); ++Idx)
    {
        if (PresetRepository[Idx].RecipeId == ActiveId)
        {
            Found = (Idx + 1u) % PresetRepository.size();
            break;
        }
    }
    (void)SelectPresetIdentifier(PresetRepository[Found].RecipeId);
}

void MaterialWorkspaceSession::StepTransitionProgress(float DeltaProgress) noexcept
{
    auto& Recipe = AccessActiveRecipe();
    Recipe.Parameters.PrimaryDriverOrdinal =
        static_cast<uint32_t>(MaterialSpace::Dynamic::ParameterDriverMode::ExternalTimeline);
    Recipe.Parameters.TransitionProgress = std::clamp(Recipe.Parameters.TransitionProgress + DeltaProgress, 0.0f, 1.0f);
    AdvanceSimulationClock(0.0);
    StatusMessage = "Transition progress " + std::to_string(static_cast<int>(std::lround(Recipe.Parameters.TransitionProgress * 100.0f))) + "%";
    DirtyPreviewRequested = true;
}

bool MaterialWorkspaceSession::SaveActiveRecipeToFile(
    const std::filesystem::path& TargetPath,
    std::string*                 OptionalDiagnostic)
{
    std::error_code Ec {};
    if (!TargetPath.parent_path().empty())
    {
        std::filesystem::create_directories(TargetPath.parent_path(), Ec);
    }
    const std::string Text = MaterialSpace::Dynamic::SerializeDynamicMaterialRecipe(InspectActiveRecipe());
    std::ofstream Out(TargetPath, std::ios::binary | std::ios::trunc);
    if (!Out.is_open())
    {
        if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = "Unable to open recipe target for writing";
        return false;
    }
    Out.write(Text.data(), static_cast<std::streamsize>(Text.size()));
    Out.close();
    if (!Out.good())
    {
        if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = "Recipe write incomplete";
        return false;
    }
    StatusMessage = "Saved recipe: " + TargetPath.filename().string();
    if (OptionalDiagnostic != nullptr) OptionalDiagnostic->clear();
    return true;
}

bool MaterialWorkspaceSession::LoadRecipeFromFile(
    const std::filesystem::path& SourcePath,
    std::string*                 OptionalDiagnostic)
{
    std::ifstream In(SourcePath, std::ios::binary);
    if (!In.is_open())
    {
        if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = "Saved recipe file not found";
        return false;
    }
    const std::string Text((std::istreambuf_iterator<char>(In)), std::istreambuf_iterator<char>());
    MaterialSpace::Dynamic::DynamicMaterialRecipe Loaded {};
    if (!MaterialSpace::Dynamic::DeserializeDynamicMaterialRecipe(Text, Loaded))
    {
        if (OptionalDiagnostic != nullptr) *OptionalDiagnostic = "Recipe parse failed";
        return false;
    }
    MaterialSpace::Dynamic::SynchronizeRecipeParameters(Loaded);
    auto& Tab = DocumentTabs[ActiveTabIndex];
    Tab.Recipe = std::move(Loaded);
    Tab.TabTitle = Tab.Recipe.DisplayTitle;
    Tab.SelectedLayerIndex = 0u;
    LastCompiledSignatureHash = MaterialSpace::Dynamic::CompileMaterialLayerStack(Tab.Recipe).StructuralHash;
    StatusMessage = "Loaded recipe: " + SourcePath.filename().string();
    DirtyPreviewRequested = true;
    if (OptionalDiagnostic != nullptr) OptionalDiagnostic->clear();
    return true;
}

} // namespace Frontier::Workspaces

