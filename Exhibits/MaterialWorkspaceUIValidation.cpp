/*==========================================================================================================================================
                                                 MATERIALWORKSPACEUIVALIDATION.CPP
==========================================================================================================================================*/
// 🧩 Native Frontier UI exhibit for Material Workspace (Viewport-only + ContentBrowser, matching Pattern/Baking Studio chrome; Inspector deferred)

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Appearance/ThemeRepository.h"
#include "Engine/Components/Appearance/TypographyRepository.h"
#include "Engine/Components/ContentBrowser/ContentBrowserPanel.h"
#include "Engine/Components/ControlCentre/ControlCentrePanel.h"
#include "Engine/Components/Docking/WorkspaceDockContainer.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"
#include "Engine/Configuration/EngineConfiguration.h"
#include "Engine/GeometricRaster/VulkanInterchange.h"
#include "Engine/Workspaces/Material/MaterialWorkspaceHost.h"
#include "Exhibits/SoftwareCanvasRasterizer.h"

#include <imgui.h>
#include <imgui_internal.h>

#include <cstdio>
#include <filesystem>
#include <string>
#include <string_view>

namespace
{

[[nodiscard]] bool VerifyCondition(bool Condition, const char* Message) noexcept
{
    if (!Condition)
    {
        std::fprintf(stderr, "[MaterialWorkspaceUIValidation] FAIL: %s\n", Message);
        return false;
    }
    return true;
}

[[nodiscard]] bool CaptureMaterialWorkspacePng(
    ImGuiIO&                                              Io,
    Frontier::Components::HeadlessWorkspaceDockContainer& Dock,
    Frontier::ControlCentrePanel&                         ControlCentre,
    Frontier::ContentBrowserPanel&                        Browser,
    Frontier::Workspaces::MaterialWorkspaceHost&          Host,
    const std::filesystem::path                          TargetPngPath,
    uint32_t                                              WidthPx  = 1600u,
    uint32_t                                              HeightPx = 980u,
    bool                                                  SharedShell = false)
{
    const Frontier::Rectangle2D HostBounds { 0.0f, 0.0f, static_cast<float>(WidthPx), static_cast<float>(HeightPx) };
    const Frontier::ContentBrowserPointerInput IdlePtr {};

    for (int Tick = 0; Tick < 4; ++Tick)
    {
        Io.DisplaySize = ImVec2(static_cast<float>(WidthPx), static_cast<float>(HeightPx));
        Io.DeltaTime   = 1.0f / 60.0f;
        Browser.SynchronizeHostBounds(HostBounds, 1.0f);
        Host.SynchronizeContentBrowserOcclusion(1.0f);

        ImGui::NewFrame();
        if (SharedShell &&
            !VerifyCondition(
                Host.PresentSharedCentreShell(Dock.InspectCentralViewportRegion(Frontier::Components::HostWindowToken{ 0u }), 1.0f, 1.0 / 60.0, false),
                "Material shared 192px centre shell presented"))
        {
            return false;
        }
        Dock.PresentWindowImGuiPanes(Frontier::Components::HostWindowToken{ 0u });

        Frontier::PixelSpace OverlaySurface(ImGui::GetForegroundDrawList(), { 0.0f, 0.0f }, 1.0f);
        Browser.RenderWithInput(OverlaySurface, HostBounds, IdlePtr, 1.0 / 60.0);
        ControlCentre.Render(HostBounds, 1.0 / 60.0, 60.0f);
        Dock.ConfigureTopCenterReservedBounds(ControlCentre.QueryTabPhysicalBounds());
        ImGui::Render();
    }

    Frontier::Exhibits::SoftwareRasterCanvas Canvas(WidthPx, HeightPx, { 11u, 11u, 12u, 255u });
    Canvas.RasterizeImGuiBatches(ImGui::GetDrawData());
    return VerifyCondition(Canvas.WritePngFile(TargetPngPath), TargetPngPath.filename().string().c_str());
}

} // namespace

int main()
{
    using namespace Frontier;
    using namespace Frontier::Configuration;
    using namespace Frontier::MaterialSpace::Dynamic;
    using namespace Frontier::Workspaces;

    const std::filesystem::path RepoRoot = Exhibits::ResolveRepositoryRootPath();
    const std::filesystem::path ImageDir = RepoRoot / "Exhibits/Images/Materials";
    std::filesystem::create_directories(ImageDir);

    // 1. Initialize ImGui + Frontier TypographyRepository (exact match to Pattern/Baking Studio exhibits)
    IMGUI_CHECKVERSION();
    ImGuiContext* GuiCtx = ImGui::CreateContext();
    ImGui::SetCurrentContext(GuiCtx);
    ImGuiIO& Io    = ImGui::GetIO();
    Io.IniFilename = nullptr;
    Io.LogFilename = nullptr;
    Io.ConfigFlags |= ImGuiConfigFlags_DockingEnable;

    TypographyRepository Typefaces {};
    (void)Typefaces.LoadRepository(RepoRoot / "EngineContent/FontsArchives");
    TypographyRepository::AssignCurrent(&Typefaces);
    if (ImFont* TabFont = Typefaces.QueryTabStripFont())
    {
        Io.FontDefault = TabFont;
    }

    unsigned char* FontSheetPixels = nullptr;
    int            FontSheetWidth  = 0;
    int            FontSheetHeight = 0;
    Io.Fonts->GetTexDataAsRGBA32(&FontSheetPixels, &FontSheetWidth, &FontSheetHeight);

    // 2. Initialize Vulkan 1.3 SwiftShader device for GPU Direct OpenPBR viewport + thumbnails
    GeometricRaster::VulkanInterchange VulkanDevice {};
    std::string VulkanDiag {};
    const bool VulkanReady = VulkanDevice.InitializeInterchange(RepoRoot, &VulkanDiag);
#ifdef FRONTIER_COMPILED_SHADER_DIR
    const std::filesystem::path ShaderDir = std::filesystem::path(FRONTIER_COMPILED_SHADER_DIR);
#else
    const std::filesystem::path ShaderDir = RepoRoot / "build/CompiledShaders";
#endif
    const std::filesystem::path SpvPath   = ShaderDir / "DynamicMaterialResolve.comp.spv";

    // 3. Mount Material Workspace (Viewport-only + ContentBrowser; Inspector & Layer Stack intentionally deferred)
    {
        ThemeRepository Theme {};
        Theme.ConfigureTheme(ThemePreset::Dark);

        ContentBrowserPanel Browser {};
        Browser.AttachThemeRepository(&Theme);
        Browser.ConfigureOriginFilter(ContentOriginFilter::Project);

        MaterialWorkspaceHost MaterialHost {};
        MaterialHost.ConfigureLaunchPolicy(EngineConfiguration(EngineConfiguration::ConstructFeatureSetDefault()));
        if (VulkanReady && std::filesystem::exists(SpvPath))
        {
            (void)MaterialHost.AttachVulkanDevice(&VulkanDevice, ShaderDir);
        }
        MaterialHost.AttachContentBrowserPanel(&Browser);

        if (!VerifyCondition(MaterialHost.QueryPopulatedThumbnailCount() == 13u, "All 13 dynamic presets populated in ContentBrowser"))
        {
            ImGui::DestroyContext(GuiCtx);
            return 1;
        }

        Components::HeadlessWorkspaceDockContainer Dock {};
        const auto WinDesc = Windowing::WindowConfigurationDescriptor::ConstructApplicationWindow("Frontier Material Studio", 1600, 980);
        if (!VerifyCondition(Dock.Initialize(WinDesc), "Initialized HeadlessWorkspaceDockContainer for Material Studio"))
        {
            ImGui::DestroyContext(GuiCtx);
            return 1;
        }
        MaterialHost.RegisterDockPanes(Dock);
        if (!VerifyCondition(MaterialHost.QueryRegisteredTabCount() == 3u, "Full 3-column Material dock (Outliner | Material | Material Inspector) registered"))
        {
            Dock.Finalize();
            ImGui::DestroyContext(GuiCtx);
            return 1;
        }

        Components::ConfigureImGuiWorkspaceTheme(Dock.ActiveTabMetrics(), Theme);

        ControlCentrePanel ControlCentre {};
        ControlCentre.AttachTypefaces(&Typefaces);
        ControlCentre.AccessDraftAppearance().Theme = ThemePreset::Dark;
        ControlCentre.ApplyDraftAppearanceImmediate();
        ControlCentre.AccessNotificationStream().ClearPending();

        // Proof 1: Full 3-Column Material Workspace (Outliner 28 Channels + Material Viewport + Material Inspector OpenPBR 1.1 with side-by-side Colour & Roughness)
        MaterialHost.AccessSession().SelectPresetIdentity(DynamicPresetIdentity::VolcanicPahoehoeMagma);
        MaterialHost.AccessSession().PlaybackRunning      = false;
        MaterialHost.AccessSession().PlaybackClockSeconds = 1.45;
        Browser.ConfigureShelfExtent(ContentShelfExtent::Closed, true);
        if (!CaptureMaterialWorkspacePng(Io, Dock, ControlCentre, Browser, MaterialHost, ImageDir / "CppMaterialWorkspace_Viewport_Volcanic.png"))
        {
            Dock.Finalize();
            ImGui::DestroyContext(GuiCtx);
            return 1;
        }

        // Verify 3-column Outliner | Material | Material Inspector dock alignment
        {
            ImGuiWindow* OutlinerWin  = nullptr;
            ImGuiWindow* MaterialWin  = nullptr;
            ImGuiWindow* InspectorWin = nullptr;
            if (ImGuiContext* Ctx = ImGui::GetCurrentContext())
            {
                for (ImGuiWindow* Win : Ctx->Windows)
                {
                    if (Win != nullptr && Win->Active)
                    {
                        const std::string_view Name(Win->Name);
                        if (Name.starts_with("Outliner##")) OutlinerWin = Win;
                        else if (Name.starts_with("Material##")) MaterialWin = Win;
                        else if (Name.starts_with("Material Inspector##")) InspectorWin = Win;
                    }
                }
            }
            if (!VerifyCondition(OutlinerWin != nullptr && MaterialWin != nullptr && InspectorWin != nullptr, "All 3 Material columns (Outliner | Material | Material Inspector) mounted") ||
                !VerifyCondition(OutlinerWin->Pos.x + OutlinerWin->Size.x <= MaterialWin->Pos.x + 2.0f && MaterialWin->Pos.x + MaterialWin->Size.x <= InspectorWin->Pos.x + 2.0f, "Left -> Center -> Right 3-column alignment verified"))
            {
                Dock.Finalize();
                ImGui::DestroyContext(GuiCtx);
                return 1;
            }
        }

        // Proof 2: Material Viewport + ContentBrowser SplitHalf showing all 13 live Dynamic Material thumbnails (Hexagonal Energy Barrier)
        MaterialHost.AccessSession().SelectPresetIdentity(DynamicPresetIdentity::HexagonalEnergyBarrier);
        MaterialHost.AccessSession().TriggerViewportImpactPulse({ 0.30f, 0.28f, 0.91f });
        Browser.ConfigureShelfExtent(ContentShelfExtent::SplitHalf, true);
        (void)Browser.ActivateCategory(ContentCategory::Materials);
        Browser.ConfigureOriginFilter(ContentOriginFilter::Project);
        if (!CaptureMaterialWorkspacePng(Io, Dock, ControlCentre, Browser, MaterialHost, ImageDir / "CppMaterialWorkspace_ViewportBrowser_Shield.png"))
        {
            Dock.Finalize();
            ImGui::DestroyContext(GuiCtx);
            return 1;
        }

        // Proof 3: ContentBrowser entry activation switches viewport to Surface Material Transition seamlessly
        bool ActivatedTransition = false;
        const auto& Entries = Browser.QueryThumbnailRepository().QueryAllEntries();
        for (std::size_t Idx = 0u; Idx < Entries.size(); ++Idx)
        {
            if (Entries[Idx].DisplayTitle == "Surface Material Transition")
            {
                ActivatedTransition = Browser.ActivateContentEntryAt(Idx);
                break;
            }
        }
        if (!VerifyCondition(
                ActivatedTransition &&
                MaterialHost.InspectSession().InspectActiveRecipe().PresetIdentity == DynamicPresetIdentity::SurfaceMaterialTransition,
                "Activating dynamic preset in ContentBrowser updates live Material Viewport"))
        {
            Dock.Finalize();
            ImGui::DestroyContext(GuiCtx);
            return 1;
        }

        MaterialHost.AccessSession().ActiveSpecimen = PreviewSpecimenGeometry::ShaderballPedestal;
        if (!CaptureMaterialWorkspacePng(Io, Dock, ControlCentre, Browser, MaterialHost, ImageDir / "CppMaterialWorkspace_ViewportBrowser_Transition.png"))
        {
            Dock.Finalize();
            ImGui::DestroyContext(GuiCtx);
            return 1;
        }

    // 4. M6 ToolDeck census (32 tools / 6 groups / 8 debug isolates), gating, .fmaterial roundtrip & zero-dt guard
        const auto* Ws = ToolDeckRepository::FindWorkspace("Material");
        std::size_t ToolTotal = 0u;
        if (Ws != nullptr)
        {
            for (const auto& G : Ws->Groups) ToolTotal += G.Tools.size();
        }
        if (!VerifyCondition(Ws != nullptr && Ws->Groups.size() == 6u && ToolTotal == 32u && Ws->DebugViews.size() == 8u,
                             "M6 Material census: 6 groups / 32 tools / 8 debug isolates"))
        {
            ImGui::DestroyContext(GuiCtx);
            return 1;
        }

        MaterialWorkspaceHost LogicHost {};
        LogicHost.ConfigureLaunchPolicy(EngineConfiguration(EngineConfiguration::ConstructFeatureSetDefault()));
        LogicHost.ConfigureRepositoryRoot(RepoRoot);
        auto MakeDir = [](std::string_view GKey, std::string_view TKey) -> ToolDeckDirective
        {
            ToolDeckDirective D {};
            const auto* W = ToolDeckRepository::FindWorkspace("Material");
            if (W == nullptr) return D;
            D.Workspace = W;
            for (const auto& G : W->Groups)
            {
                if (G.Key != GKey) continue;
                D.Group = &G;
                for (const auto& T : G.Tools) { if (T.Key == TKey) { D.Tool = &T; break; } }
                break;
            }
            return D;
        };

        auto& LS = LogicHost.AccessSession();
        const bool StartedWithThree = (LS.DocumentTabs.size() == 3u);
        LogicHost.ExecuteToolDeckDirective(MakeDir("assign", "close-tab"));
        LogicHost.ExecuteToolDeckDirective(MakeDir("assign", "close-tab"));
        if (!VerifyCondition(StartedWithThree && LS.DocumentTabs.size() == 1u &&
                             !LogicHost.VerifyToolDeckSupport(MakeDir("assign", "close-tab")) &&
                             !LogicHost.VerifyToolDeckSupport(MakeDir("assign", "next-tab")),
                             "Single material tab gates close-tab / next-tab") ||
            !VerifyCondition(!LogicHost.VerifyToolDeckSupport(MakeDir("library", "load-preset")) &&
                             !LogicHost.VerifyToolDeckSupport(MakeDir("library", "browse")),
                             "Unsaved recipe & unbound browser gate load-preset / browse"))
        {
            ImGui::DestroyContext(GuiCtx);
            return 1;
        }

        LogicHost.ExecuteToolDeckDirective(MakeDir("assign", "open-tab"));
        const bool TwoTabs = (LS.DocumentTabs.size() == 2u);
        LogicHost.ExecuteToolDeckDirective(MakeDir("assign", "next-tab"));
        const bool CycledBack = TwoTabs && (LS.ActiveTabIndex == 0u);
        if (!VerifyCondition(TwoTabs && LogicHost.VerifyToolDeckSupport(MakeDir("assign", "close-tab")) && CycledBack,
                             "new-tab + next-tab cycle material document tabs"))
        {
            ImGui::DestroyContext(GuiCtx);
            return 1;
        }

        // All 8 PreviewRenderMode debug isolates are bijective and update the live preview resolve
        for (uint32_t Ord = 0u; Ord < 8u; ++Ord)
        {
            LogicHost.AssignToolDeckDebugOption(Ord);
            if (!VerifyCondition(LogicHost.QueryToolDeckDebugOptionIndex() == static_cast<int32_t>(Ord) &&
                                 static_cast<uint32_t>(LS.ActiveRenderMode) == Ord,
                                 "PreviewRenderMode debug ordinal roundtrip"))
            {
                ImGui::DestroyContext(GuiCtx);
                return 1;
            }
        }
        LogicHost.AssignToolDeckDebugOption(0u);

        // .fmaterial save/load roundtrip in scratch space (never touches tracked MaterialLibrary)
        const std::filesystem::path ScratchDir = std::filesystem::temp_directory_path() / "FrontierM6MaterialCensus";
        std::error_code Ec {};
        std::filesystem::remove_all(ScratchDir, Ec);
        std::filesystem::create_directories(ScratchDir, Ec);
        auto& Recipe = LS.AccessActiveRecipe();
        Recipe.RecipeId                      = "m6_roundtrip_probe";
        Recipe.DisplayTitle                  = "M6 Roundtrip Probe";
        Recipe.Parameters.TransitionProgress = 0.37f;
        Recipe.TransparentSurface            = true;
        const std::filesystem::path ProbeFile = ScratchDir / "m6_roundtrip_probe.fmaterial";
        std::string SaveDiag {};
        const bool Saved = LS.SaveActiveRecipeToFile(ProbeFile, &SaveDiag);
        Recipe.DisplayTitle                  = "Mutated";
        Recipe.Parameters.TransitionProgress = 0.90f;
        Recipe.TransparentSurface            = false;
        const bool Loaded = Saved && LS.LoadRecipeFromFile(ProbeFile, &SaveDiag);
        if (!VerifyCondition(Loaded && LS.InspectActiveRecipe().DisplayTitle == "M6 Roundtrip Probe" &&
                             std::fabs(LS.InspectActiveRecipe().Parameters.TransitionProgress - 0.37f) < 1.0e-4f &&
                             LS.InspectActiveRecipe().TransparentSurface,
                             SaveDiag.empty() ? ".fmaterial save/load roundtrip preserves linear colour & roughness" : SaveDiag.c_str()))
        {
            ImGui::DestroyContext(GuiCtx);
            return 1;
        }

        // Zero-delta guard: StepTransitionProgress & AdvanceSimulationClock never divide by zero
        LS.AccessActiveRecipe().Parameters.TransitionProgress = 0.5f;
        const double Clock0 = LS.PlaybackClockSeconds;
        LS.StepTransitionProgress(0.1f);
        const float Stepped = LS.AccessActiveRecipe().Parameters.TransitionProgress;
        LS.AdvanceSimulationClock(0.0);
        char GuardMsg[128]; std::snprintf(GuardMsg, sizeof(GuardMsg), "step-transition +10%% & zero-dt guard (Stepped=%.6f Clock0=%.17g Clock1=%.17g diff=%.3g condA=%d)", Stepped, Clock0, LS.PlaybackClockSeconds, LS.PlaybackClockSeconds - Clock0, (std::fabs(Stepped - 0.6f) < 1.0e-4f) ? 1 : 0);
        if (!VerifyCondition(std::fabs(Stepped - 0.6f) < 1.0e-4f && std::fabs(LS.PlaybackClockSeconds - Clock0) < 1.0e-12, GuardMsg))
        {
            ImGui::DestroyContext(GuiCtx);
            return 1;
        }
        std::filesystem::remove_all(ScratchDir, Ec);

        // Proof 4 & 5: Shared 192px centre shell over the 3-column dock (Studio + Normals isolate)
        Browser.ConfigureShelfExtent(ContentShelfExtent::Closed, true);
        MaterialHost.AccessSession().SelectPresetIdentity(DynamicPresetIdentity::VolcanicPahoehoeMagma);
        MaterialHost.AccessSession().PlaybackRunning = false;
        MaterialHost.AssignToolDeckDebugOption(0u);
        if (!CaptureMaterialWorkspacePng(Io, Dock, ControlCentre, Browser, MaterialHost,
                                         ImageDir / "CppMaterialWorkspace_SharedShell_Studio.png", 1600u, 980u, true) ||
            !([&]()
              {
                  MaterialHost.AssignToolDeckDebugOption(4u); // World normals isolate (bypasses ACES)
                  return CaptureMaterialWorkspacePng(Io, Dock, ControlCentre, Browser, MaterialHost,
                                                     ImageDir / "CppMaterialWorkspace_SharedShell_Normals.png", 1600u, 980u, true);
              }()))
        {
            Dock.Finalize();
            ImGui::DestroyContext(GuiCtx);
            return 1;
        }

        Dock.Finalize();
    }

    if (VulkanReady)
    {
        VulkanDevice.TeardownInterchange();
    }

    ImGui::DestroyContext(GuiCtx);
    TypographyRepository::AssignCurrent(nullptr);
    std::printf("[MaterialWorkspaceUIValidation] ALL CHECKS PASSED (Viewport-only + ContentBrowser 13 Dynamic Material thumbnails)\n");
    return 0;
}
