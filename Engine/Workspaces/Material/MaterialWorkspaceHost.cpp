/*============================================================================================================================================
                                                          MATERIALWORKSPACEHOST.CPP
============================================================================================================================================*/
// 🧩 Implementation of MaterialWorkspaceHost: docked Material Viewport + ContentBrowser dynamic preset thumbnail sync & drop assignment

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/Material/MaterialWorkspaceHost.h"
#include "Engine/Components/Controls/DropdownSelector.h"
#include "Engine/Workspaces/Texturing/TexturingPaneAppearance.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <string>
#include <string_view>

namespace Frontier::Workspaces
{

namespace
{

[[nodiscard]] uint8_t ChannelByte(float LinearChannel) noexcept
{
    const float Clamped = std::clamp(LinearChannel, 0.0f, 1.0f);
    const float Srgb    = std::pow(Clamped, 1.0f / 2.2f);
    return static_cast<uint8_t>(std::clamp(std::lround(Srgb * 255.0f), 0l, 255l));
}

[[nodiscard]] ColorRgba BuildRecipeSwatchRgba(const MaterialSpace::Dynamic::DynamicMaterialRecipe& Recipe) noexcept
{
    const auto& Col = Recipe.Parameters.PrimaryColorRgba;
    return { ChannelByte(Col[0]), ChannelByte(Col[1]), ChannelByte(Col[2]), 255u };
}

} // namespace

MaterialWorkspaceHost::MaterialWorkspaceHost()
{
    ViewportHost.AttachSession(&Session);
    ViewportHost.AttachRenderer(&PreviewRenderer);
    OutlinerPane.AttachSession(&Session);
    InspectorPane.AttachSession(&Session, &OutlinerPane);

    ViewportHost.ConfigureExternalOverlayQuery([this]() { return QueryChromeBlockingActive(); });
    ViewportHost.ConfigureShortcutConsumedQuery([this]() { return DeckFrame.QueryShortcutConsumed(); });

    DeckFrame.ConfigureActiveHost(ToolDeckHostSurface::Material);
    DeckFrame.ConfigureSupportQuery([this](const ToolDeckDirective& D) { return VerifyToolDeckSupport(D); });
    DeckFrame.ConfigureDirectiveSink([this](const ToolDeckDirective& D) { ExecuteToolDeckDirective(D); });
    DeckFrame.ConfigureReadingSyncSink([this](ToolShelf& Deck) { SynchronizeToolDeckReading(Deck); });
    DeckFrame.ConfigureDebugSelectionSink(
        [this](const ToolDeckWorkspaceEntry&, uint32_t OptionIndex, std::string_view)
        {
            AssignToolDeckDebugOption(OptionIndex);
        });
    DeckFrame.ConfigureChromeContextSink([this](ViewportChromeContext& Ctx) { PopulateChromeContext(Ctx); });
    DeckFrame.ConfigureChromeResultSink([this](const ViewportChromeResult& Res) { HandleChromeResult(Res); });
    DeckFrame.ConfigureHostSheetOpenQuery([this]() { return ActiveChromeSheet != ChromeSheetKind::None; });
    DeckFrame.ConfigureRow1AccessorySink(
        [this](PixelSpace& Surf, Rectangle2D Row, const PaneInputReading& In, std::vector<Rectangle2D>& Shields)
        {
            PresentRow1Accessories(Surf, Row, In, Shields);
        });
    DeckFrame.ConfigureHostOverlaySink(
        [this](PixelSpace& Surf, Rectangle2D Pane, const PaneInputReading& In, std::vector<Rectangle2D>& Shields)
        {
            PresentChromeOverlays(Surf, Pane, In, Shields);
        });
    DeckFrame.ConfigureExternalTextFocusQuery(
        []() { return ImGui::GetCurrentContext() != nullptr && ImGui::GetIO().WantTextInput; });
    DeckFrame.ConfigureLevelChosenSink(
        [this](const LevelSelectorEntry& Entry)
        {
            if (Entry.VariantIndex < Session.PresetRepository.size())
            {
                (void)Session.SelectPresetIdentifier(Session.PresetRepository[Entry.VariantIndex].RecipeId);
                ViewportHost.InvalidatePreviewCache();
            }
        });
}

void MaterialWorkspaceHost::ConfigureLaunchPolicy(const Configuration::EngineConfiguration& Config) noexcept
{
    ActiveEngineConfig = Config;
}

bool MaterialWorkspaceHost::AttachVulkanDevice(
    GeometricRaster::VulkanInterchange* ExternalDevice,
    const std::filesystem::path&        CompiledShaderDir)
{
    if (ExternalDevice == nullptr)
    {
        return false;
    }

    std::filesystem::path ShaderDir = CompiledShaderDir;
    if (ShaderDir.empty())
    {
#ifdef FRONTIER_COMPILED_SHADER_DIR
        ShaderDir = std::filesystem::path(FRONTIER_COMPILED_SHADER_DIR);
#else
        ShaderDir = std::filesystem::path("build/CompiledShaders");
#endif
    }

    const bool Attached = PreviewRenderer.InitializeVulkanPreview(*ExternalDevice, ShaderDir);
    ViewportHost.InvalidatePreviewCache();
    if (Attached && BoundBrowserPanel != nullptr)
    {
        PopulateDynamicMaterialThumbnails();
    }
    return Attached;
}

void MaterialWorkspaceHost::PopulateDynamicMaterialThumbnails()
{
    if (BoundBrowserPanel == nullptr)
    {
        return;
    }

    PopulatedThumbnailCount = 0u;
    PreviewCameraSetup ThumbCam {};
    ThumbCam.OrbitYawRadians   = 0.42f;
    ThumbCam.OrbitPitchRadians = 0.14f;
    ThumbCam.OrbitDistanceM    = 2.48f;

    for (const auto& Recipe : Session.PresetRepository)
    {
        auto EvalRecipe = Recipe;
        MaterialSpace::Dynamic::SynchronizeRecipeParameters(EvalRecipe);
        EvalRecipe.Parameters.ClockSeconds = 1.45f;

        PreviewRenderResult Thumb = PreviewRenderer.RenderPreview(
            EvalRecipe,
            EvalRecipe.Parameters,
            PreviewSpecimenGeometry::ShaderballPedestal,
            PreviewRenderMode::DirectStudioOpenPbr,
            ThumbCam,
            128u,
            128u);

        const std::filesystem::path VirtualPath =
            std::filesystem::path("preset://material") / EvalRecipe.RecipeId;

        (void)BoundBrowserPanel->AccessThumbnailRepository().RegisterOrUpdateProjectEntry(
            EvalRecipe.DisplayTitle,
            ContentCategory::Materials,
            BuildRecipeSwatchRgba(EvalRecipe),
            VirtualPath,
            !Thumb.DisplayRgba8.empty() ? std::span<const uint8_t>(Thumb.DisplayRgba8) : std::span<const uint8_t>{});
        ++PopulatedThumbnailCount;
    }
}

bool MaterialWorkspaceHost::ApplyContentBrowserEntry(const ContentRepositoryEntry& Entry)
{
    const std::string NormalizedPath = Entry.DiskPath.generic_string();
    constexpr std::string_view Prefix = "preset://material/";
    if (NormalizedPath.starts_with(Prefix))
    {
        const std::string_view RecipeKey = std::string_view(NormalizedPath).substr(Prefix.size());
        if (Session.SelectPresetIdentifier(RecipeKey))
        {
            ViewportHost.InvalidatePreviewCache();
            return true;
        }
    }

    for (const auto& Recipe : Session.PresetRepository)
    {
        if (Recipe.DisplayTitle == Entry.DisplayTitle)
        {
            Session.SelectPresetIdentity(Recipe.PresetIdentity);
            ViewportHost.InvalidatePreviewCache();
            return true;
        }
    }
    return false;
}

void MaterialWorkspaceHost::AttachContentBrowserPanel(ContentBrowserPanel* TargetPanel)
{
    BoundBrowserPanel = TargetPanel;
    if (TargetPanel == nullptr)
    {
        return;
    }

    TargetPanel->ConfigureWorkspaceDomain(WorkspaceCategory::Material);
    (void)TargetPanel->ActivateCategory(ContentCategory::Materials);
    PopulateDynamicMaterialThumbnails();

    TargetPanel->ClearContentDropZones();
    TargetPanel->RegisterContentDropZone(ContentDropZoneRegistration{
        "material.viewport",
        "Material Viewport",
        ViewportHost.QueryCanvasLogicalBounds(),
        ContentCategory::Materials,
        [this](const ContentRepositoryEntry& Entry, Point2D)
        {
            (void)ApplyContentBrowserEntry(Entry);
        },
    });

    TargetPanel->AssignContentActivationCallback([this](const ContentRepositoryEntry& Entry)
    {
        (void)ApplyContentBrowserEntry(Entry);
    });
}

#if FRONTIER_EDITOR_ENABLED
void MaterialWorkspaceHost::AttachContentBrowser(Editor::Explorer::ContentBrowser* TargetBrowser)
{
    BoundBrowser = TargetBrowser;
    AttachContentBrowserPanel(TargetBrowser != nullptr ? &TargetBrowser->AccessPanel() : nullptr);
}
#endif

void MaterialWorkspaceHost::SynchronizeContentBrowserOcclusion(float ViewportScaleFactor) noexcept
{
    const float SafeScale = std::max(0.25f, ViewportScaleFactor);
    if (BoundBrowserPanel == nullptr)
    {
        ViewportHost.AssignBottomOcclusionHeight(0.0f);
        return;
    }

    const Rectangle2D DrawerPhys = BoundBrowserPanel->QueryDrawerPhysicalBounds();
    const float Ratio            = BoundBrowserPanel->QueryVisibleDrawerHeightRatio();
    const float OcclusionLogical = (Ratio > 0.02f && DrawerPhys.Height > 1.0f) ? (DrawerPhys.Height / SafeScale) : 0.0f;
    ViewportHost.AssignBottomOcclusionHeight(OcclusionLogical);

    const Rectangle2D ViewportScreen = ViewportHost.QueryScreenBounds();
    if (ViewportScreen.Width > 8.0f && ViewportScreen.Height > 8.0f)
    {
        const Rectangle2D CanvasLocal = ViewportHost.QueryCanvasLogicalBounds();
        const Rectangle2D DropBounds {
            ViewportScreen.X / SafeScale + CanvasLocal.X,
            ViewportScreen.Y / SafeScale + CanvasLocal.Y,
            CanvasLocal.Width,
            CanvasLocal.Height,
        };
        BoundBrowserPanel->UpdateContentDropZoneBounds("material.viewport", DropBounds);
    }
}

void MaterialWorkspaceHost::RegisterDockPanes(Components::HeadlessWorkspaceDockContainer& DockContainer)
{
    using Components::DockPlacementDirection;
    using Components::PaneDirectiveMask;
    using Components::WorkspaceDockPaneDescriptor;

    RegisteredTabCount = 0u;

    // 1. Left Outliner ("Outliner · 28 CHANNELS · 6 GROUPS" + "+ Enable | Preset | Reset · Solo | Mute")
    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "Outliner",
        DockPlacementDirection::SplitLeft,
        0.195f,
        PaneDirectiveMask::StandardPaneDirectives,
        [this]()
        {
            OutlinerPane.PresentInImGuiPane(1.0 / 60.0, 1.0f);
        },
    });
    ++RegisteredTabCount;

    // 2. Center Material Viewport
    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "Material",
        DockPlacementDirection::CenterTabGroup,
        1.0f,
        PaneDirectiveMask::CentralViewportDirectives,
        [this]()
        {
            SynchronizeContentBrowserOcclusion(1.0f);
            ViewportHost.PresentImGuiPane(1.0 / 60.0, 1.0f);
        },
    });
    ++RegisteredTabCount;

    // 3. Right Project Zero Material Inspector ("Material Inspector · OPENPBR 1.1")
    (void)DockContainer.RegisterPane(WorkspaceDockPaneDescriptor{
        "Material Inspector",
        DockPlacementDirection::SplitRight,
        0.265f,
        PaneDirectiveMask::StandardPaneDirectives,
        [this]()
        {
            InspectorPane.PresentInImGuiPane(1.0 / 60.0, 1.0f);
        },
    });
    ++RegisteredTabCount;
}


//------------------------------------------------------------------------------------------------------------------------
//                                               SHARED TOOLDECK WIRING (M6)
//------------------------------------------------------------------------------------------------------------------------

namespace
{

[[nodiscard]] const char* PresetSymbolFor(MaterialSpace::Dynamic::DynamicPresetIdentity Identity) noexcept
{
    switch (Identity)
    {
        case MaterialSpace::Dynamic::DynamicPresetIdentity::VolcanicPahoehoeMagma: return "Flame";
        case MaterialSpace::Dynamic::DynamicPresetIdentity::HexagonalEnergyBarrier: return "Shield";
        case MaterialSpace::Dynamic::DynamicPresetIdentity::LatticeVoxelDissolve:   return "Boxes";
        default: return "Sparkles";
    }
}

[[nodiscard]] std::string_view ChannelToolKeyForMode(PreviewRenderMode Mode) noexcept
{
    switch (Mode)
    {
        case PreviewRenderMode::IsolateAlbedo:    return "channels/albedo";
        case PreviewRenderMode::IsolateRoughness: return "channels/roughness";
        case PreviewRenderMode::IsolateMetallic:  return "channels/metallic";
        case PreviewRenderMode::IsolateNormals:   return "channels/normals";
        case PreviewRenderMode::IsolateEmission:  return "channels/glow";
        case PreviewRenderMode::IsolateOpacity:   return "channels/opacity";
        default: return {};
    }
}

[[nodiscard]] std::string_view SpecimenToolKeyFor(PreviewSpecimenGeometry Specimen) noexcept
{
    switch (Specimen)
    {
        case PreviewSpecimenGeometry::ShaderballPedestal: return "preview/sphere";
        case PreviewSpecimenGeometry::DrapedClothSheet:   return "preview/cloth";
        case PreviewSpecimenGeometry::RoundedStudioBox:   return "preview/cube";
        case PreviewSpecimenGeometry::TurntablePlane:     return "preview/plane";
        default: return "preview/sphere";
    }
}

[[nodiscard]] ToolDeckDirective ResolveMaterialDirective(std::string_view GroupKey, std::string_view ToolKey) noexcept
{
    ToolDeckDirective D {};
    const auto* Ws = ToolDeckRepository::FindWorkspace("Material");
    if (Ws == nullptr) return D;
    D.Workspace = Ws;
    for (const auto& G : Ws->Groups)
    {
        if (GroupKey != G.Key) continue;
        D.Group = &G;
        for (const auto& T : G.Tools)
        {
            if (ToolKey == T.Key) { D.Tool = &T; break; }
        }
        break;
    }
    return D;
}

} // namespace

bool MaterialWorkspaceHost::VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
{
    const std::string_view G = (Directive.Group != nullptr) ? std::string_view(Directive.Group->Key) : std::string_view{};
    const std::string_view T = (Directive.Tool != nullptr) ? std::string_view(Directive.Tool->Key) : std::string_view{};
    if (G == "assign" && (T == "close-tab" || T == "next-tab"))
    {
        return Session.DocumentTabs.size() > 1u;
    }
    if (G == "layers" && (T == "remove-layer" || T == "toggle-visible" || T == "toggle-solo"))
    {
        return !Session.InspectActiveRecipe().LayerStack.Layers.empty();
    }
    if (G == "library")
    {
        if (T == "load-preset")
        {
            std::error_code Ec {};
            return !LastSavedRecipePath.empty() && std::filesystem::exists(LastSavedRecipePath, Ec);
        }
        if (T == "browse")
        {
            return BoundBrowserPanel != nullptr;
        }
    }
    return true;
}

void MaterialWorkspaceHost::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (!VerifyToolDeckSupport(Directive))
    {
        return;
    }
    const std::string_view G = (Directive.Group != nullptr) ? std::string_view(Directive.Group->Key) : std::string_view{};
    const std::string_view T = (Directive.Tool != nullptr) ? std::string_view(Directive.Tool->Key) : std::string_view{};

    if (G == "assign")
    {
        if (T == "open-tab")          Session.OpenPresetInNewTab();
        else if (T == "next-tab")     Session.SelectNextTab();
        else if (T == "close-tab")    Session.CloseActiveTab();
        else if (T == "reset-preset") Session.ResetActivePreset();
    }
    else if (G == "channels")
    {
        PreviewRenderMode Target = PreviewRenderMode::DirectStudioOpenPbr;
        if      (T == "albedo")    Target = PreviewRenderMode::IsolateAlbedo;
        else if (T == "roughness") Target = PreviewRenderMode::IsolateRoughness;
        else if (T == "metallic")  Target = PreviewRenderMode::IsolateMetallic;
        else if (T == "normals")   Target = PreviewRenderMode::IsolateNormals;
        else if (T == "glow")      Target = PreviewRenderMode::IsolateEmission;
        else if (T == "opacity")   Target = PreviewRenderMode::IsolateOpacity;
        Session.ActiveRenderMode = (Session.ActiveRenderMode == Target) ? PreviewRenderMode::DirectStudioOpenPbr : Target;
        Session.DirtyPreviewRequested = true;
    }
    else if (G == "layers")
    {
        if      (T == "add-procedural") Session.AppendProceduralLayer();
        else if (T == "add-transition") Session.AppendTransitionLayer();
        else if (T == "remove-layer")   Session.RemoveSelectedLayer();
        else if (T == "toggle-visible") Session.AssignLayerVisibility(Session.QuerySelectedLayerIndex(), Directive.ToggleOn);
        else if (T == "toggle-solo")    Session.AssignLayerSolo(Session.QuerySelectedLayerIndex(), Directive.ToggleOn);
        else if (T == "recompile")
        {
            Session.LastCompiledSignatureHash =
                MaterialSpace::Dynamic::CompileMaterialLayerStack(Session.AccessActiveRecipe()).StructuralHash;
            Session.StatusMessage = "Recompiled dynamic layer stack";
            Session.DirtyPreviewRequested = true;
        }
    }
    else if (G == "dynamics")
    {
        if (T == "playback")
        {
            Session.PlaybackRunning = Directive.ToggleOn;
        }
        else if (T == "impact-pulse")
        {
            Session.TriggerViewportImpactPulse({ 0.28f, 0.24f, 0.92f });
        }
        else if (T == "step-transition")
        {
            auto& Recipe = Session.AccessActiveRecipe();
            const bool External = (static_cast<MaterialSpace::Dynamic::ParameterDriverMode>(Recipe.Parameters.PrimaryDriverOrdinal) ==
                                   MaterialSpace::Dynamic::ParameterDriverMode::ExternalTimeline);
            const float Next = (!External || Recipe.Parameters.TransitionProgress >= 0.999f)
                ? ((External && Recipe.Parameters.TransitionProgress >= 0.999f) ? 0.0f : 0.1f)
                : (Recipe.Parameters.TransitionProgress + 0.1f);
            Session.StepTransitionProgress(Next - Recipe.Parameters.TransitionProgress);
        }
        else if (T == "reset-clock")
        {
            Session.PlaybackClockSeconds = 0.0;
            Session.AdvanceSimulationClock(0.0);
            Session.StatusMessage = "Playback clock rewound";
            Session.DirtyPreviewRequested = true;
        }
    }
    else if (G == "preview")
    {
        if      (T == "sphere") Session.ActiveSpecimen = PreviewSpecimenGeometry::ShaderballPedestal;
        else if (T == "cloth")  Session.ActiveSpecimen = PreviewSpecimenGeometry::DrapedClothSheet;
        else if (T == "cube")   Session.ActiveSpecimen = PreviewSpecimenGeometry::RoundedStudioBox;
        else if (T == "plane")  Session.ActiveSpecimen = PreviewSpecimenGeometry::TurntablePlane;
        else if (T == "fit-view") Session.Camera = PreviewCameraSetup{};
        else if (T == "uv-checker")
        {
            Session.ActiveRenderMode = Directive.ToggleOn
                ? PreviewRenderMode::UvChecker : PreviewRenderMode::DirectStudioOpenPbr;
        }
        Session.DirtyPreviewRequested = true;
    }
    else if (G == "library")
    {
        if (T == "browse" && BoundBrowserPanel != nullptr)
        {
            BoundBrowserPanel->ConfigureShelfExtent(ContentShelfExtent::SplitHalf, true);
            (void)BoundBrowserPanel->ActivateCategory(ContentCategory::Materials);
            Session.StatusMessage = "Material library browser opened";
        }
        else if (T == "next-preset")
        {
            Session.SelectNextPreset();
        }
        else if (T == "duplicate")
        {
            Session.DuplicateActiveTab();
        }
        else if (T == "save-preset")
        {
            std::string Stem = Session.InspectActiveRecipe().RecipeId;
            for (char& Ch : Stem) { if (Ch == '/' || Ch == '\\' || Ch == ':' || Ch == ' ') Ch = '-'; }
            const auto Target = ResolveMaterialRecipeDirectory() / (Stem + ".fmaterial");
            std::string Diag {};
            if (Session.SaveActiveRecipeToFile(Target, &Diag))
            {
                LastSavedRecipePath = Target;
            }
            else if (!Diag.empty())
            {
                Session.StatusMessage = Diag;
            }
        }
        else if (T == "load-preset")
        {
            std::string Diag {};
            if (!Session.LoadRecipeFromFile(LastSavedRecipePath, &Diag) && !Diag.empty())
            {
                Session.StatusMessage = Diag;
            }
        }
        else if (T == "bake-channels")
        {
            Session.RequestChannelSnapshotBake();
        }
    }
    ViewportHost.InvalidatePreviewCache();
}

void MaterialWorkspaceHost::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    if (std::string_view(Deck.QueryActiveWorkspace().Key) != "Material")
    {
        return;
    }
    std::string_view Exclusive = ChannelToolKeyForMode(Session.ActiveRenderMode);
    if (Exclusive.empty())
    {
        Exclusive = SpecimenToolKeyFor(Session.ActiveSpecimen);
    }
    if (Exclusive != LastPushedExclusiveTool)
    {
        const std::size_t Slash = Exclusive.find('/');
        if (Slash != std::string_view::npos)
        {
            Deck.SelectActiveTool(Exclusive.substr(0u, Slash), Exclusive.substr(Slash + 1u));
        }
        LastPushedExclusiveTool = std::string(Exclusive);
    }

    const auto& Layers = Session.InspectActiveRecipe().LayerStack.Layers;
    const bool LayerPresent = !Layers.empty();
    if (LayerPresent)
    {
        const auto& Sel = Layers[Session.QuerySelectedLayerIndex()];
        Deck.AssignToolToggle("layers", "toggle-visible", Sel.VisibilityEnabled);
        Deck.AssignToolToggle("layers", "toggle-solo", Sel.SoloEnabled);
    }
    Deck.AssignToolToggle("dynamics", "playback", Session.PlaybackRunning);
    Deck.AssignToolToggle("preview", "uv-checker", Session.ActiveRenderMode == PreviewRenderMode::UvChecker);

    const int32_t DebugOrd = QueryToolDeckDebugOptionIndex();
    if (DebugOrd != LastSyncedDebugOrdinal)
    {
        ToolShelfExternalReading Reading {};
        Reading.ActiveDebugOrdinal = DebugOrd;
        Deck.ApplyExternalReading(Reading);
        LastSyncedDebugOrdinal = DebugOrd;
    }
}

int32_t MaterialWorkspaceHost::QueryToolDeckDebugOptionIndex() const noexcept
{
    return static_cast<int32_t>(Session.ActiveRenderMode);
}

void MaterialWorkspaceHost::AssignToolDeckDebugOption(uint32_t OptionIndex)
{
    Session.ActiveRenderMode = static_cast<PreviewRenderMode>(std::min(OptionIndex, 7u));
    Session.DirtyPreviewRequested = true;
    ViewportHost.InvalidatePreviewCache();
}

void MaterialWorkspaceHost::ConfigureToolDeckWorkspaceSwitchSink(ToolDeckViewportFrame::WorkspaceSwitchSink Sink)
{
    DeckFrame.ConfigureWorkspaceSwitchSink(std::move(Sink));
}

void MaterialWorkspaceHost::ConfigureProjectReturnSink(ToolDeckViewportFrame::ProjectReturnSink Sink)
{
    DeckFrame.ConfigureProjectReturnSink(std::move(Sink));
}

void MaterialWorkspaceHost::EnableSharedChromeForViewports(bool Enable) noexcept
{
    ViewportHost.EnableSharedChrome(Enable);
    if (!Enable)
    {
        ActiveChromeSheet = ChromeSheetKind::None;
    }
}

std::filesystem::path MaterialWorkspaceHost::ResolveMaterialRecipeDirectory() const
{
    if (!RepositoryRootPath.empty())
    {
        return RepositoryRootPath / "Projects" / "MaterialLibrary";
    }
    return std::filesystem::current_path() / "Projects" / "MaterialLibrary";
}

bool MaterialWorkspaceHost::QueryChromeBlockingActive() const
{
    return ActiveChromeSheet != ChromeSheetKind::None || DeckFrame.QueryAnyOverlayOpen();
}

void MaterialWorkspaceHost::RefreshPresetLevelEntries()
{
    const auto& Presets = Session.PresetRepository;
    const auto& ActiveId = Session.InspectActiveRecipe().RecipeId;
    if (CachedPresetCount == Presets.size() && CachedActiveTabIndex == Session.ActiveTabIndex &&
        CachedActiveRecipeId == ActiveId && !Presets.empty())
    {
        return;
    }
    CachedPresetCount    = Presets.size();
    CachedActiveTabIndex = Session.ActiveTabIndex;
    CachedActiveRecipeId = ActiveId;

    std::vector<LevelSelectorEntry> Entries;
    Entries.reserve(Presets.size());
    uint32_t ActiveOrdinal = 0u;
    for (std::size_t Idx = 0u; Idx < Presets.size(); ++Idx)
    {
        LevelSelectorEntry E {};
        E.Title        = Presets[Idx].DisplayTitle;
        E.Summary      = Presets[Idx].SummaryNote.empty() ? Presets[Idx].CategoryLabel : Presets[Idx].SummaryNote;
        E.Kind         = LevelSelectorKind::ProjectVariant;
        E.VariantIndex = static_cast<uint32_t>(Idx);
        E.Symbol       = PresetSymbolFor(Presets[Idx].PresetIdentity);
        if (Presets[Idx].RecipeId == ActiveId)
        {
            ActiveOrdinal = static_cast<uint32_t>(Idx);
        }
        Entries.push_back(std::move(E));
    }
    DeckFrame.ConfigureLevelEntries(std::move(Entries), ActiveOrdinal);
}

void MaterialWorkspaceHost::PopulateChromeContext(ViewportChromeContext& Context)
{
    RefreshPresetLevelEntries();
    const auto& Recipe = Session.InspectActiveRecipe();

    char Summary[112] {};
    std::snprintf(
        Summary, sizeof(Summary), "Tab %zu/%zu · %zu layers · T=%.1fs · Sweep %d%%",
        Session.ActiveTabIndex + 1u, Session.DocumentTabs.size(), Recipe.LayerStack.Layers.size(),
        Session.PlaybackClockSeconds,
        static_cast<int>(std::lround(Recipe.Parameters.TransitionProgress * 100.0f)));
    Context.LevelSummary       = Summary;
    Context.ShowPreviewTag     = true;
    Context.PreviewTagLabel    = (PreviewRenderer.QueryVulkanReady() || Session.LastRenderUsedGpu) ? "GPU OPENPBR" : "CPU REF";
    Context.ShowExecutionStrip = false;

    Context.ConstructEnabled       = true;
    Context.ConstructLabel         = "Document";
    Context.ConstructShortcutLabel = "";
    Context.FitEnabled             = true;

    static constexpr std::array<const char*, 4u> SpecimenNames {{ "Shaderball", "Cloth", "Box", "Plane" }};
    const std::size_t SpecOrd = std::min(static_cast<std::size_t>(Session.ActiveSpecimen), std::size_t{3u});
    Context.ProjectionLabel   = std::string("Specimen · ") + SpecimenNames[SpecOrd];
    Context.ProjectionSymbol  = "Box";
    Context.ProjectionEnabled = true;
    Context.ProjectionOpen    = (ActiveChromeSheet == ChromeSheetKind::Specimen);

    Context.SplitVisible       = false;
    Context.DiagnosticsVisible = true;
    Context.DiagnosticsEnabled = (ActiveChromeSheet == ChromeSheetKind::Specimen) || !Session.PlaybackRunning;

    const auto& ChLabels = MaterialWorkspaceSession::InspectRenderModeLabels();
    const std::size_t ChOrd = std::min(static_cast<std::size_t>(Session.ActiveRenderMode), ChLabels.size() - 1u);
    Context.RenderVisible = true;
    Context.RenderLabel   = ChLabels[ChOrd];
    Context.RenderActive  = (ActiveChromeSheet == ChromeSheetKind::Channels);

    Context.CategoryCaption  = "MATERIAL · " + std::to_string(Recipe.LayerStack.Layers.size()) + " LAYERS";
    Context.HeadingTitle     = Session.DocumentTabs[Session.ActiveTabIndex].TabTitle;
    Context.SelectionPresent = true;
}

void MaterialWorkspaceHost::OpenExclusiveChromeSheet(ChromeSheetKind Sheet) noexcept
{
    ActiveChromeSheet = (ActiveChromeSheet == Sheet) ? ChromeSheetKind::None : Sheet;
    DeckFrame.DismissOverlays();
}

void MaterialWorkspaceHost::HandleChromeResult(const ViewportChromeResult& Result)
{
    LastChromeResult = Result;
    if (Result.LevelsJustOpened)
    {
        ActiveChromeSheet = ChromeSheetKind::None;
    }
    if (Result.ConstructClicked)   OpenExclusiveChromeSheet(ChromeSheetKind::Document);
    if (Result.FitClicked)
    {
        Session.Camera = PreviewCameraSetup{};
        Session.DirtyPreviewRequested = true;
        ViewportHost.InvalidatePreviewCache();
    }
    if (Result.ProjectionClicked)  OpenExclusiveChromeSheet(ChromeSheetKind::Specimen);
    if (Result.DiagnosticsClicked) OpenExclusiveChromeSheet(ChromeSheetKind::Specimen);
    if (Result.RenderClicked)      OpenExclusiveChromeSheet(ChromeSheetKind::Channels);
}

void MaterialWorkspaceHost::PresentRow1Accessories(
    PixelSpace&               Surface,
    Rectangle2D               RowBounds,
    const PaneInputReading&   Input,
    std::vector<Rectangle2D>& OutShieldBounds)
{
    const auto Theme = TexturingAppearance::QueryTexturingThemeColors();
    const ControlPointer Cursor = Input.PrimaryPointer;
    const bool Pressed = Cursor.Pressed;
    const float CapH   = 28.0f;
    const float CapY   = RowBounds.Y + (RowBounds.Height - CapH) * 0.5f;
    float RightX       = LastChromeResult.ConstructButtonBounds.X - 10.0f;
    if (RightX < RowBounds.X + 40.0f)
    {
        RightX = RowBounds.Right() - 12.0f;
    }

    const Rectangle2D PlayRect { RightX - 76.0f, CapY, 76.0f, CapH };
    OutShieldBounds.push_back(PlayRect);
    if (TexturingAppearance::ConstructCapsuleButtonControl(
            Surface, PlayRect, Session.PlaybackRunning ? "Pause" : "Play", Theme, { Cursor.X, Cursor.Y }, Pressed,
            !Session.PlaybackRunning, false, ControlIcon::Count, 9.8f, -1.0f,
            OptionalTooltip::FromText("Run or pause dynamic material playback clock (K).")))
    {
        ExecuteToolDeckDirective(ResolveMaterialDirective("dynamics", "playback"));
    }
    RightX = PlayRect.X - 6.0f;

    const Rectangle2D PulseRect { RightX - 76.0f, CapY, 76.0f, CapH };
    OutShieldBounds.push_back(PulseRect);
    if (TexturingAppearance::ConstructCapsuleButtonControl(
            Surface, PulseRect, "Impact", Theme, { Cursor.X, Cursor.Y }, Pressed,
            false, false, ControlIcon::SparklesAntiAliasing, 9.8f, 13.0f,
            OptionalTooltip::FromText("Trigger 3D geodesic impact ripple (J).")))
    {
        ExecuteToolDeckDirective(ResolveMaterialDirective("dynamics", "impact-pulse"));
    }
    RightX = PulseRect.X - 6.0f;

    const Rectangle2D SaveRect { RightX - 72.0f, CapY, 72.0f, CapH };
    OutShieldBounds.push_back(SaveRect);
    if (TexturingAppearance::ConstructCapsuleButtonControl(
            Surface, SaveRect, "Save", Theme, { Cursor.X, Cursor.Y }, Pressed,
            false, false, ControlIcon::SaveDisk, 9.8f, 13.0f,
            OptionalTooltip::FromText("Serialize active recipe to Projects/MaterialLibrary/*.fmaterial.")))
    {
        ExecuteToolDeckDirective(ResolveMaterialDirective("library", "save-preset"));
    }
}

void MaterialWorkspaceHost::PresentChromeOverlays(
    PixelSpace&               OverlaySurface,
    Rectangle2D               PaneBounds,
    const PaneInputReading&   Input,
    std::vector<Rectangle2D>& OutShieldBounds)
{
    if (ActiveChromeSheet == ChromeSheetKind::None)
    {
        return;
    }
    const ControlPointer Ptr = Input.PrimaryPointer;
    auto ClampSheet = [&](Rectangle2D Sheet) -> Rectangle2D
    {
        Sheet.X = std::clamp(Sheet.X, PaneBounds.X + 6.0f, std::max(PaneBounds.X + 6.0f, PaneBounds.Right() - Sheet.Width - 6.0f));
        if (Sheet.Bottom() > PaneBounds.Bottom() - 6.0f)
        {
            Sheet.Y = std::max(6.0f, PaneBounds.Bottom() - 6.0f - Sheet.Height);
        }
        return Sheet;
    };
    auto DismissOnOutsidePress = [&](Rectangle2D Sheet, std::initializer_list<Rectangle2D> Anchors)
    {
        if (!Ptr.Pressed || Sheet.Contains({ Ptr.X, Ptr.Y })) return;
        for (const Rectangle2D& Anchor : Anchors) { if (Anchor.Contains({ Ptr.X, Ptr.Y })) return; }
        ActiveChromeSheet = ChromeSheetKind::None;
    };

    auto RunDirective = [&](const char* Group, const char* Tool)
    {
        ExecuteToolDeckDirective(ResolveMaterialDirective(Group, Tool));
    };

    if (ActiveChromeSheet == ChromeSheetKind::Document)
    {
        struct Action { std::string Label; ControlIcon Icon; uint32_t Op; std::size_t TabIdx; bool Disabled; const char* Reason; };
        std::vector<Action> Actions;
        Actions.push_back({ "OPEN TABS", ControlIcon::Count, 0u, 0u, false, "" });
        for (std::size_t Idx = 0u; Idx < Session.DocumentTabs.size(); ++Idx)
        {
            Actions.push_back({ Session.DocumentTabs[Idx].TabTitle, ControlIcon::MaterialSphere, 1u, Idx, false, "" });
        }
        Actions.push_back({ "Open active in new tab", ControlIcon::PlusAdd, 2u, 0u, false, "" });
        Actions.push_back({ "Duplicate active tab", ControlIcon::CopyDuplicate, 3u, 0u, false, "" });
        Actions.push_back({ "Close active tab", ControlIcon::CloseCross, 4u, 0u, Session.DocumentTabs.size() <= 1u, "Keep at least one material tab open." });
        Actions.push_back({ "Reset active preset", ControlIcon::RefreshCycle, 5u, 0u, false, "" });
        Actions.push_back({ "Save .fmaterial", ControlIcon::SaveDisk, 6u, 0u, false, "" });
        Actions.push_back({ "Reload last saved", ControlIcon::UploadImport, 7u, 0u, !VerifyToolDeckSupport(ResolveMaterialDirective("library", "load-preset")), "Save a recipe first to enable reload." });

        std::vector<DropdownDirectiveEntry> Entries;
        Entries.reserve(Actions.size());
        for (const auto& A : Actions)
        {
            DropdownDirectiveEntry E {};
            E.Label = A.Label.c_str(); E.LeadingIcon = A.Icon;
            E.SectionCaption = (A.Op == 0u);
            E.Selected = (A.Op == 1u && A.TabIdx == Session.ActiveTabIndex);
            E.Disabled = A.Disabled; E.DisabledReason = A.Reason;
            E.DividerAbove = (A.Op == 2u || A.Op == 5u);
            Entries.push_back(E);
        }
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { LastChromeResult.ConstructButtonBounds.X, LastChromeResult.ConstructButtonBounds.Bottom() + 6.0f }, 248.0f, Entries);
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        int32_t Chosen = -1;
        if (DropdownSelector::ConstructDirectiveSheet(OverlaySurface, Sheet, Entries, Ptr, Chosen).Clicked &&
            Chosen >= 0 && Chosen < static_cast<int32_t>(Actions.size()))
        {
            const auto& A = Actions[static_cast<std::size_t>(Chosen)];
            if (A.Op == 1u) { Session.ActiveTabIndex = A.TabIdx; Session.DirtyPreviewRequested = true; ViewportHost.InvalidatePreviewCache(); ActiveChromeSheet = ChromeSheetKind::None; }
            else if (A.Op == 2u) { RunDirective("assign", "open-tab"); ActiveChromeSheet = ChromeSheetKind::None; }
            else if (A.Op == 3u) { RunDirective("library", "duplicate"); ActiveChromeSheet = ChromeSheetKind::None; }
            else if (A.Op == 4u) { RunDirective("assign", "close-tab"); ActiveChromeSheet = ChromeSheetKind::None; }
            else if (A.Op == 5u) { RunDirective("assign", "reset-preset"); ActiveChromeSheet = ChromeSheetKind::None; }
            else if (A.Op == 6u) { RunDirective("library", "save-preset"); ActiveChromeSheet = ChromeSheetKind::None; }
            else if (A.Op == 7u) { RunDirective("library", "load-preset"); ActiveChromeSheet = ChromeSheetKind::None; }
        }
        DismissOnOutsidePress(Sheet, { LastChromeResult.ConstructButtonBounds });
    }
    else if (ActiveChromeSheet == ChromeSheetKind::Specimen)
    {
        struct Action { const char* Label; const char* Hint; ControlIcon Icon; uint32_t Op; };
        static constexpr std::array<Action, 10u> Actions {{
            { "SPECIMEN", "", ControlIcon::Count, 0u },
            { "Shaderball pedestal", "", ControlIcon::ShapeCircle, 1u },
            { "Draped cloth sheet", "", ControlIcon::NoiseWave, 2u },
            { "Rounded studio box", "", ControlIcon::CubeShape, 3u },
            { "Turntable plane", "", ControlIcon::ShapeSquare, 4u },
            { "CAMERA & DIAGNOSTICS", "", ControlIcon::Count, 0u },
            { "Playback clock", "K", ControlIcon::MotionActivity, 5u },
            { "UV checker overlay", "U", ControlIcon::LayoutGrid, 6u },
            { "Step transition +10%", "N", ControlIcon::PointGradient, 7u },
            { "Fit turntable camera", "F", ControlIcon::MoveArrows, 8u },
        }};
        std::vector<DropdownDirectiveEntry> Entries;
        Entries.reserve(Actions.size());
        for (const auto& A : Actions)
        {
            DropdownDirectiveEntry E {};
            E.Label = A.Label; E.ShortcutHint = A.Hint; E.LeadingIcon = A.Icon;
            E.SectionCaption = (A.Op == 0u);
            if (A.Op >= 1u && A.Op <= 4u) E.Selected = (static_cast<uint32_t>(Session.ActiveSpecimen) + 1u == A.Op);
            if (A.Op == 5u) E.Selected = Session.PlaybackRunning;
            if (A.Op == 6u) E.Selected = (Session.ActiveRenderMode == PreviewRenderMode::UvChecker);
            if (A.Op == 8u) E.DividerAbove = true;
            Entries.push_back(E);
        }
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { LastChromeResult.ProjectionButtonBounds.X, LastChromeResult.ProjectionButtonBounds.Bottom() + 6.0f }, 236.0f, Entries);
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        int32_t Chosen = -1;
        if (DropdownSelector::ConstructDirectiveSheet(OverlaySurface, Sheet, Entries, Ptr, Chosen).Clicked &&
            Chosen >= 0 && Chosen < static_cast<int32_t>(Actions.size()))
        {
            const uint32_t Op = Actions[static_cast<std::size_t>(Chosen)].Op;
            if      (Op == 1u) RunDirective("preview", "sphere");
            else if (Op == 2u) RunDirective("preview", "cloth");
            else if (Op == 3u) RunDirective("preview", "cube");
            else if (Op == 4u) RunDirective("preview", "plane");
            else if (Op == 5u) RunDirective("dynamics", "playback");
            else if (Op == 6u) RunDirective("preview", "uv-checker");
            else if (Op == 7u) RunDirective("dynamics", "step-transition");
            else if (Op == 8u) RunDirective("preview", "fit-view");
            if (Op != 5u && Op != 6u) ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, { LastChromeResult.ProjectionButtonBounds });
    }
    else if (ActiveChromeSheet == ChromeSheetKind::Channels)
    {
        const auto& Labels = MaterialWorkspaceSession::InspectRenderModeLabels();
        std::vector<DropdownDirectiveEntry> Entries;
        Entries.reserve(Labels.size() + 1u);
        DropdownDirectiveEntry Cap {};
        Cap.Label = "RENDER CHANNEL"; Cap.SectionCaption = true;
        Entries.push_back(Cap);
        for (std::size_t Idx = 0u; Idx < Labels.size(); ++Idx)
        {
            DropdownDirectiveEntry E {};
            E.Label = Labels[Idx];
            E.Selected = (Idx == static_cast<std::size_t>(Session.ActiveRenderMode));
            E.LeadingIcon = (Idx == 0u) ? ControlIcon::MaterialSphere : ControlIcon::Count;
            Entries.push_back(E);
        }
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { LastChromeResult.RenderButtonBounds.X, LastChromeResult.RenderButtonBounds.Bottom() + 6.0f }, 216.0f, Entries);
        Sheet = ClampSheet(Sheet);
        OutShieldBounds.push_back(Sheet);
        int32_t Chosen = -1;
        if (DropdownSelector::ConstructDirectiveSheet(OverlaySurface, Sheet, Entries, Ptr, Chosen).Clicked &&
            Chosen >= 1 && Chosen <= static_cast<int32_t>(Labels.size()))
        {
            AssignToolDeckDebugOption(static_cast<uint32_t>(Chosen - 1));
            ActiveChromeSheet = ChromeSheetKind::None;
        }
        DismissOnOutsidePress(Sheet, { LastChromeResult.RenderButtonBounds });
    }
}

bool MaterialWorkspaceHost::PresentSharedCentreShell(
    const Components::CentralViewportRegionReading& CentralRegion,
    float                                           HostUiScale,
    double                                          DeltaTimeSeconds,
    bool                                            ExternalBlocking)
{
    if (!ExternalBlocking && !DeckFrame.QueryAnyOverlayOpen() &&
        ImGui::GetCurrentContext() != nullptr && !ImGui::GetIO().WantTextInput &&
        ImGui::IsKeyPressed(ImGuiKey_F3, false))
    {
        OpenExclusiveChromeSheet(ChromeSheetKind::Specimen);
    }

    const bool Presented = DeckFrame.PresentCentreShell(CentralRegion, HostUiScale, DeltaTimeSeconds, ExternalBlocking);
    if (Presented)
    {
        EnableSharedChromeForViewports(true);
        if (DeckFrame.AccessDeck().QueryOverlayOpen())
        {
            ActiveChromeSheet = ChromeSheetKind::None;
        }
    }
    return Presented;
}

} // namespace Frontier::Workspaces

