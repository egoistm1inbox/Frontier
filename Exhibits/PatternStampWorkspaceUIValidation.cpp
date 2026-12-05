/*==========================================================================================================================================
                                                 PATTERNSTAMPWORKSPACEUIVALIDATION.CPP
==========================================================================================================================================*/
// 🧩 Domain & ImGui UI exhibit for Step 2 (Pattern Studio) + Step 3 (Stamp Studio) + ControlIcon 0..77 contour verification (live GPU Vulkan + ThorVG 2D/PBR viewport).

#include "Engine/Components/Appearance/ThemeRepository.h"
#include "Engine/Components/Appearance/TypographyRepository.h"
#include "Engine/Components/ControlCentre/ControlCentrePanel.h"
#include "Engine/Components/Docking/WorkspaceDockContainer.h"
#include "Engine/Components/Overlays/ToolDeckRepository.h"
#include "Engine/Components/Panes/ToolDeckViewportFrame.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"
#include "Engine/Components/VectorIcons/VectorIconRepository.h"
#include "Engine/Configuration/EngineConfiguration.h"
#include "Engine/GeometricRaster/VulkanInterchange.h"
#include "Engine/GeometricRaster/Vector/VectorCanvasRasterizer.h"
#include "Engine/Workspaces/Texturing/PatternWorkspaceHost.h"
#include "Engine/Workspaces/Texturing/StampWorkspaceHost.h"
#include "Exhibits/SoftwareCanvasRasterizer.h"

#include <imgui.h>
#include <imgui_internal.h>

#include <cmath>
#include <cstdio>
#include <filesystem>
#include <string_view>

namespace
{

[[nodiscard]] bool VerifyCondition(bool Condition, const char* Description) noexcept
{
    if (!Condition)
    {
        std::fprintf(stderr, "[PatternStampWorkspaceUIValidation] FAIL: %s\n", Description);
        return false;
    }
    return true;
}

[[nodiscard]] bool CapturePatternStampWorkspacePng(
    ImGuiIO&                                              Io,
    Frontier::Components::HeadlessWorkspaceDockContainer& Dock,
    Frontier::ControlCentrePanel&                         ControlCentre,
    const std::filesystem::path&                          TargetPngPath,
    uint32_t                                              WidthPx  = 1600u,
    uint32_t                                              HeightPx = 980u,
    Frontier::Workspaces::PatternStampWorkspaceHost*      SharedShellHost = nullptr)
{
    for (int Tick = 0; Tick < 3; ++Tick)
    {
        Io.DisplaySize = ImVec2(static_cast<float>(WidthPx), static_cast<float>(HeightPx));
        Io.DeltaTime   = 1.0f / 60.0f;
        ImGui::NewFrame();
        if (SharedShellHost != nullptr)
        {
            if (!VerifyCondition(
                    SharedShellHost->PresentSharedCentreShell(
                        Dock.InspectCentralViewportRegion(Frontier::Components::HostWindowToken{ 0u }),
                        1.0f, 1.0 / 60.0, false),
                    "Shared 192px centre shell presented"))
            {
                return false;
            }
        }
        Dock.PresentWindowImGuiPanes(Frontier::Components::HostWindowToken{ 0u });
        ControlCentre.Render({ 0.0f, 0.0f, static_cast<float>(WidthPx), static_cast<float>(HeightPx) }, 1.0 / 60.0, 60.0f);
        ImGui::Render();
    }

    Frontier::Exhibits::SoftwareRasterCanvas Canvas(WidthPx, HeightPx, { 16, 17, 20, 255 });
    Canvas.RasterizeImGuiBatches(ImGui::GetDrawData());
    return VerifyCondition(Canvas.WritePngFile(TargetPngPath), TargetPngPath.filename().string().c_str());
}

} // namespace

int main()
{
    using namespace Frontier;
    using namespace Frontier::Configuration;
    using namespace Frontier::Workspaces;

    const std::filesystem::path RepoRoot = Exhibits::ResolveRepositoryRootPath();
    const std::filesystem::path ImageDir = RepoRoot / "Exhibits/Images/Texturing";
    std::filesystem::create_directories(ImageDir);

    // 1. Verify ALL 78 ControlIcon SVG entries (including 50..77) flatten cleanly
    for (uint8_t Idx = 0u; Idx < static_cast<uint8_t>(ControlIcon::Count); ++Idx)
    {
        const ControlIcon      Icon     = static_cast<ControlIcon>(Idx);
        const VectorIconEntry& Entry    = VectorIconRepository::QueryControl(Icon);
        const auto             Contours = VectorIconRepository::FlattenSvgPath(Entry.SvgPath);
        if (!VerifyCondition(!Contours.empty(), Entry.Name.data()))
        {
            return 1;
        }
    }

    // 2. Validate Pattern & Stamp PatternStampWorkspaceSession logic (layers, 22 PBR channels, 8 modifiers, undo/redo, resolution)
    {
        PatternWorkspaceHost PatternHost {};
        auto& PatSess = PatternHost.AccessSession();
        if (!VerifyCondition(PatSess.Document.DocumentName == "Noise-Scaled Hex Matrix", "Default pattern preset is Noise-Scaled Hex Matrix") ||
            !VerifyCondition(PatSess.QueryPresetDirectory().size() == 6u, "Pattern preset directory provides 6 starter presets") ||
            !VerifyCondition(PatSess.Document.Layers.size() == 2u, "Hex Matrix initializes 2 layers") ||
            !VerifyCondition(PatSess.CountEnabledModifiers() == 4u, "Hex Matrix initializes 4 active modifiers") ||
            !VerifyCondition(PatSess.InspectSelectedLayer() != nullptr && PatSess.InspectSelectedLayer()->Channels.size() == 4u, "Fine Accent Rings has 4 active PBR channels") ||
            !VerifyCondition(PatSess.QueryAvailableChannelsForSelectedLayer().size() == 18u, "18 remaining unadded PBR channels"))
        {
            return 1;
        }

        for (std::size_t P = 0u; P < 6u; ++P)
        {
            PatSess.LoadPresetByIndex(P);
            if (!VerifyCondition(!PatSess.Document.Layers.empty(), "Pattern preset populates non-empty layer stack"))
            {
                return 1;
            }
        }
        PatSess.LoadPresetByIndex(0u);

        PatSess.AddChannelToSelectedLayer(PatternStampSurfaceChannelKey::Clearcoat);
        if (!VerifyCondition(PatSess.InspectSelectedLayer()->Channels.size() == 5u, "Adding Clearcoat yields 5 active PBR channels"))
        {
            return 1;
        }
        if (!VerifyCondition(PatSess.ApplyUndo(), "Undo reverts AddChannelToSelectedLayer") ||
            !VerifyCondition(PatSess.InspectSelectedLayer()->Channels.size() == 4u, "Undo restores 4 active PBR channels") ||
            !VerifyCondition(PatSess.ApplyRedo(), "Redo reapplies Clearcoat channel") ||
            !VerifyCondition(PatSess.InspectSelectedLayer()->Channels.size() == 5u, "Redo restores 5 active PBR channels"))
        {
            return 1;
        }

        PatSess.AddLayer(PatternStampLayerCategory::Folder);
        PatSess.DuplicateSelectedLayer();
        PatSess.AddModifierToSelectedLayer(PatternStampModifierCategory::RadialArray);
        PatSess.AssignResolution(2048u);
        if (!VerifyCondition(PatSess.Document.Layers.size() == 4u && PatSess.ResolutionPx == 2048u, "Layer creation, duplication & 2048px assignment pass"))
        {
            return 1;
        }

        StampWorkspaceHost StampHost {};
        auto& StSess = StampHost.AccessSession();
        if (!VerifyCondition(StSess.Document.DocumentName == "Solid Circle Disc", "Default stamp preset is Solid Circle Disc") ||
            !VerifyCondition(StSess.QueryPresetDirectory().size() == 6u, "Stamp preset directory provides 6 starter presets") ||
            !VerifyCondition(StSess.Document.Layers.size() == 1u, "Solid Circle Disc initializes 1 layer") ||
            !VerifyCondition(!StSess.Document.GroundEnabled, "Stamp starts with transparent alpha cutout ground") ||
            !VerifyCondition(StSess.SurfaceFractionPct == 27, "Solid Circle Disc evaluates 27% cutout fill"))
        {
            return 1;
        }
        for (std::size_t P = 0u; P < 6u; ++P)
        {
            StSess.LoadPresetByIndex(P);
            if (!VerifyCondition(!StSess.Document.Layers.empty(), "Stamp preset populates non-empty layer stack"))
            {
                return 1;
            }
        }
        StSess.LoadPresetByIndex(0u);
    }


    // 2b. M5 ToolDeck census + native directive execution + two-way shelf sync (Pattern 44 tools, Stamp 44 tools)
    {
        const std::filesystem::path ScratchRoot = std::filesystem::temp_directory_path() / "FrontierM5PatternStampCensus";
        std::error_code Ec {};
        std::filesystem::remove_all(ScratchRoot, Ec);
        std::filesystem::create_directories(ScratchRoot, Ec);

        auto RunCensus = [&](PatternStampWorkspaceHost& Host, ToolDeckHostSurface Surface, uint32_t ExpectedTools) -> bool
        {
            Host.ConfigureRepositoryRoot(ScratchRoot);
            auto& Sess = Host.AccessSession();
            const ToolDeckWorkspaceEntry* Ws = ToolDeckRepository::FindWorkspaceForHost(Surface);
            if (!VerifyCondition(Ws != nullptr, "ToolDeck workspace entry found"))
            {
                return false;
            }
            auto MakeDir = [&](std::string_view Gk, std::string_view Tk, bool On = true) -> ToolDeckDirective
            {
                ToolDeckDirective D {};
                D.Workspace = Ws;
                for (const auto& G : Ws->Groups)
                {
                    if (Gk == G.Key)
                    {
                        D.Group = &G;
                        for (const auto& T : G.Tools)
                        {
                            if (Tk == T.Key) { D.Tool = &T; break; }
                        }
                        break;
                    }
                }
                D.ToggleOn = On;
                return D;
            };

            uint32_t TotalTools = 0u;
            for (const auto& G : Ws->Groups)
            {
                for (const auto& T : G.Tools)
                {
                    ++TotalTools;
                    Sess.LoadPresetByIndex(0u);
                    Sess.SelectLayer(Sess.Document.Layers.back().Identity);
                    if (auto* Sel = Sess.InspectSelectedLayer()) { Sel->Locked = false; }
                    const auto D = MakeDir(G.Key, T.Key);
                    if (!VerifyCondition(D.Tool != nullptr, "Directive resolves tool pointer"))
                    {
                        return false;
                    }
                    const std::string_view Tk = D.Tool->Key;
                    if (Tk == "undo" || Tk == "redo")
                    {
                        if (!VerifyCondition(!Host.VerifyToolDeckSupport(D), "undo/redo gated on fresh preset"))
                        {
                            return false;
                        }
                        Sess.PushUndoSnapshot();
                        if (Tk == "redo") { (void)Sess.ApplyUndo(); }
                        if (!VerifyCondition(Host.VerifyToolDeckSupport(D), "undo/redo supported once history exists"))
                        {
                            return false;
                        }
                    }
                    else
                    {
                        Sess.AddLayer(PatternStampLayerCategory::Motif); // >=2 layers so delete/move-down are context-valid
                        if (Tk == "move-up") { Sess.SelectLayer(Sess.Document.Layers.front().Identity); }
                    }
                    if (Tk != "undo" && Tk != "redo" && !VerifyCondition(Host.VerifyToolDeckSupport(D), G.Key))
                    {
                        std::fprintf(stderr, "[PatternStampWorkspaceUIValidation] unsupported tool %s/%s\n", G.Key, T.Key);
                        return false;
                    }
                    Host.ExecuteToolDeckDirective(D);
                }
            }
            if (!VerifyCondition(TotalTools == ExpectedTools, "Expected ToolDeck tool count"))
            {
                std::fprintf(stderr, "[PatternStampWorkspaceUIValidation] expected %u tools, got %u\n", ExpectedTools, TotalTools);
                return false;
            }

            // Locked / folder gating
            Sess.LoadPresetByIndex(0u);
            Sess.AddLayer(PatternStampLayerCategory::Folder);
            if (!VerifyCondition(!Host.VerifyToolDeckSupport(MakeDir("modifiers", "grid-array")), "Folder layer rejects modifiers"))
            {
                return false;
            }
            Sess.SelectLayer(Sess.Document.Layers.front().Identity);
            if (auto* Sel = Sess.InspectSelectedLayer()) { Sel->Locked = true; }
            if (!VerifyCondition(!Host.VerifyToolDeckSupport(MakeDir("modifiers", "grid-array")), "Locked layer rejects modifiers") ||
                !VerifyCondition(!Host.VerifyToolDeckSupport(MakeDir("layers", "delete")), "Locked layer rejects delete"))
            {
                return false;
            }
            Sess.InspectSelectedLayer()->Locked = false;

            // Native colour ops: swap-colours restores after two invocations; mirror restores after two; randomise changes tints; undo restores
            const ColorRgba BeforeTintA = Sess.InspectSelectedLayer()->FillTint;
            if (Surface == ToolDeckHostSurface::Pattern)
            {
                Host.ExecuteToolDeckDirective(MakeDir("colour", "randomise"));
                if (!VerifyCondition(Sess.InspectSelectedLayer()->FillTint.Red != BeforeTintA.Red ||
                                     Sess.InspectSelectedLayer()->FillTint.Green != BeforeTintA.Green ||
                                     Sess.InspectSelectedLayer()->FillTint.Blue != BeforeTintA.Blue,
                                     "randomise changes selected layer fill tint"))
                {
                    return false;
                }
                const ColorRgba PreSwapA = Sess.InspectSelectedLayer()->FillTint;
                Host.ExecuteToolDeckDirective(MakeDir("colour", "swap-colours"));
                Host.ExecuteToolDeckDirective(MakeDir("colour", "swap-colours"));
                const ColorRgba RestoredA = Sess.InspectSelectedLayer()->FillTint;
                if (!VerifyCondition(RestoredA.Red == PreSwapA.Red && RestoredA.Green == PreSwapA.Green &&
                                     RestoredA.Blue == PreSwapA.Blue && RestoredA.Alpha == PreSwapA.Alpha,
                                     "swap-colours twice restores exact fill tint"))
                {
                    return false;
                }
                for (const auto& L : Sess.Document.Layers)
                {
                    if (L.Category == PatternStampLayerCategory::Motif) { Sess.SelectLayer(L.Identity); break; }
                }
                PatternStampWorkspaceSession::SeedMotifCubicSubpathsIfEmpty(*Sess.InspectSelectedLayer());
                if (!VerifyCondition(!Sess.InspectSelectedLayer()->CubicSubpaths.empty() &&
                                     !Sess.InspectSelectedLayer()->CubicSubpaths.front().Knots.empty(),
                                     "Motif layer seeds cubic knots"))
                {
                    return false;
                }
                const auto BeforeAnchorX = Sess.InspectSelectedLayer()->CubicSubpaths.front().Knots.front().AnchorX;
                Host.ExecuteToolDeckDirective(MakeDir("colour", "mirror-layer"));
                Host.ExecuteToolDeckDirective(MakeDir("colour", "mirror-layer"));
                if (!VerifyCondition(std::fabs(Sess.InspectSelectedLayer()->CubicSubpaths.front().Knots.front().AnchorX - BeforeAnchorX) < 1.0e-3f,
                                     "mirror-layer twice restores anchor X"))
                {
                    return false;
                }
            }

            // Debug option round-trip + out-of-set channel -> -1
            const uint32_t DebugCount = (Surface == ToolDeckHostSurface::Pattern) ? 7u : 6u;
            for (uint32_t Ord = 0u; Ord < DebugCount; ++Ord)
            {
                Host.AssignToolDeckDebugOption(Ord);
                if (!VerifyCondition(Host.QueryToolDeckDebugOptionIndex() == static_cast<int32_t>(Ord), "Debug ordinal round-trip"))
                {
                    return false;
                }
            }
            Sess.ViewChannel = PatternStampViewChannel::Metalness;
            if (!VerifyCondition(Host.QueryToolDeckDebugOptionIndex() == -1, "Non-pill channel reports -1 debug ordinal"))
            {
                return false;
            }
            Host.AssignToolDeckDebugOption(0u);

            // Two-way shelf sync: interactor/session -> shelf & shelf toggles -> session
            Sess.SelectExclusiveCanvasTool(PatternStampToolCategory::Pen);
            Host.ExecuteToolDeckDirective(MakeDir("modifiers", "domain-warp"));
            ToolShelf Shelf {};
            Shelf.ConfigureActiveHost(Surface);
            Host.SynchronizeToolDeckReading(Shelf);
            if (!VerifyCondition(Shelf.InspectReading().ActiveToolLabel == "Pen", "Session Pen tool reflected on shelf") ||
                !VerifyCondition(Shelf.InspectMemory(Ws->Key).ToggleMask != 0ull, "Modifier toggle bit reflected on shelf"))
            {
                return false;
            }

            // Exports produced real files under scratch root
            bool AnyExportedFile = false;
            for (const auto& DirEnt : std::filesystem::recursive_directory_iterator(ScratchRoot, Ec))
            {
                if (DirEnt.is_regular_file(Ec) && DirEnt.file_size(Ec) > 0u) { AnyExportedFile = true; break; }
            }
            if (!VerifyCondition(AnyExportedFile, "Export directives wrote non-empty artifacts"))
            {
                return false;
            }
            Host.ConfigureRepositoryRoot(RepoRoot);
            return true;
        };

        PatternWorkspaceHost CensusPattern {};
        StampWorkspaceHost   CensusStamp {};
        if (!RunCensus(CensusPattern, ToolDeckHostSurface::Pattern, 44u) ||
            !RunCensus(CensusStamp,   ToolDeckHostSurface::Stamp,   44u))
        {
            return 1;
        }
        std::filesystem::remove_all(ScratchRoot, Ec);
    }

    // Initialize Typography + ImGui runtime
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

    unsigned char* AtlasPixels = nullptr;
    int            AtlasW      = 0;
    int            AtlasH      = 0;
    Io.Fonts->GetTexDataAsRGBA32(&AtlasPixels, &AtlasW, &AtlasH);

    // Initialize Vulkan 1.3 + VectorCanvasRasterizer for real GPU VectorGraphics rendering inside Exhibits 05..08
    GeometricRaster::VulkanInterchange      VulkanDevice {};
    GeometricRaster::VectorCanvasRasterizer VectorRasterizer {};
    std::string                             VkDiag {};
    if (!VerifyCondition(VulkanDevice.InitializeInterchange(RepoRoot, &VkDiag), VkDiag.c_str()) ||
        !VerifyCondition(VectorRasterizer.InitializeRasterizer(&VulkanDevice, std::filesystem::path(FRONTIER_COMPILED_SHADER_DIR)), "Initialized VectorCanvasRasterizer (.slang GPU pipelines)"))
    {
        return 1;
    }

    // 3. Render Pattern Workspace (Main + OverlaySheets/Modifiers + Light Theme)
    {
        PatternWorkspaceHost PatternHost {};
        PatternHost.ConfigureRepositoryRoot(RepoRoot);
        PatternHost.AttachVulkanRasterizer(&VectorRasterizer);
        PatternHost.ConfigureLaunchPolicy(EngineConfiguration(EngineConfiguration::ConstructFeatureSetDefault()));

        Components::HeadlessWorkspaceDockContainer Dock {};
        const auto WinDesc = Windowing::WindowConfigurationDescriptor::ConstructApplicationWindow("Frontier Pattern Studio", 1600, 980);
        if (!VerifyCondition(Dock.Initialize(WinDesc), "Initialized HeadlessWorkspaceDockContainer for Pattern Studio"))
        {
            return 1;
        }
        PatternHost.RegisterDockPanes(Dock);

        ThemeRepository Theme {};
        Theme.ConfigureTheme(ThemePreset::Dark);
        Components::ConfigureImGuiWorkspaceTheme(Dock.ActiveTabMetrics(), Theme);

        ControlCentrePanel ControlCentre {};
        ControlCentre.AttachTypefaces(&Typefaces);
        ControlCentre.AccessDraftAppearance().Theme = ThemePreset::Dark;
        ControlCentre.ApplyDraftAppearanceImmediate();
        ControlCentre.AccessNotificationStream().ClearPending();

        // Exhibit 5: Pattern Workspace Main (matches 01-HTML-pattern.png)
        if (!CapturePatternStampWorkspacePng(Io, Dock, ControlCentre, ImageDir / "05-PatternWorkspaceMain.png"))
        {
            return 1;
        }

        // Verify exact 3-column dock layout: Layers left, Pattern center, Inspector right
        {
            ImGuiWindow* LayersWin    = nullptr;
            ImGuiWindow* PatternWin   = nullptr;
            ImGuiWindow* InspectorWin = nullptr;
            if (ImGuiContext* Ctx = ImGui::GetCurrentContext())
            {
                for (ImGuiWindow* Win : Ctx->Windows)
                {
                    if (Win != nullptr && Win->Active)
                    {
                        const std::string_view Name(Win->Name);
                        if (Name.starts_with("Layers##")) LayersWin = Win;
                        else if (Name.starts_with("Pattern##")) PatternWin = Win;
                        else if (Name.starts_with("Inspector##")) InspectorWin = Win;
                    }
                }
            }
            if (!VerifyCondition(LayersWin != nullptr && PatternWin != nullptr && InspectorWin != nullptr, "All 3 Pattern columns (Layers, Pattern, Inspector) mounted") ||
                !VerifyCondition(LayersWin->Pos.x + LayersWin->Size.x <= PatternWin->Pos.x + 2.0f && PatternWin->Pos.x + PatternWin->Size.x <= InspectorWin->Pos.x + 2.0f, "Left -> Center -> Right 3-column dock alignment verified"))
            {
                return 1;
            }
        }

        // Exhibit 6: Add Layer overlay sheet + More Tools overlay sheet + Inspector with Fill & Outline open vertically (rows-side-by-side.png parity)
        PatternHost.AccessLayerStackPane().AddLayerSheetOpen    = true;
        PatternHost.AccessToolHeaderPane().MoreToolsSheetOpen   = true;
        PatternHost.AccessInspectorPane().PropertyRowOpen[1]    = true;
        PatternHost.AccessInspectorPane().PropertyRowOpen[2]    = true;
        PatternHost.AccessInspectorPane().ScrollOffsetY         = 120.0f;
        if (!CapturePatternStampWorkspacePng(Io, Dock, ControlCentre, ImageDir / "06-PatternWorkspaceOverlaySheetsAndModifiers.png"))
        {
            return 1;
        }

        // Exhibit 21: Shapes Context Menu Studio (menu-shapes.png parity — 17 Motif Shapes 4-col grid + Fill + Outline)
        PatternHost.AccessLayerStackPane().AddLayerSheetOpen    = false;
        PatternHost.AccessToolHeaderPane().MoreToolsSheetOpen   = false;
        PatternHost.AccessSession().ActiveTool                  = PatternStampToolCategory::Circle;
        PatternHost.AccessToolHeaderPane().ToolStudioModalOpen  = true;
        PatternHost.AccessInspectorPane().PropertyRowOpen[1]    = true;
        PatternHost.AccessInspectorPane().PropertyRowOpen[2]    = true;
        PatternHost.AccessInspectorPane().ScrollOffsetY         = 110.0f;
        if (!CapturePatternStampWorkspacePng(Io, Dock, ControlCentre, ImageDir / "21-PatternShapesStudioMenu.png"))
        {
            return 1;
        }

        // Exhibit 22: Gradient Context Menu (.atm-menu) + Point Field Inspector (menu-gradient.png & fill-point-field.png parity)
        if (auto* Sel = PatternHost.AccessSession().InspectSelectedLayer())
        {
            Sel->FillSource = PatternStampFillSourceMode::PointField;
            PatternStampWorkspaceSession::InitializeDefaultPointFieldPins(*Sel);
        }
        PatternHost.AccessSession().ActiveTool                  = PatternStampToolCategory::PointGradient;
        PatternHost.AccessToolHeaderPane().ToolStudioModalOpen  = true;
        PatternHost.AccessInspectorPane().PropertyRowOpen[1]    = true;
        PatternHost.AccessInspectorPane().PropertyRowOpen[2]    = false;
        PatternHost.AccessInspectorPane().ScrollOffsetY         = 140.0f;
        if (!CapturePatternStampWorkspacePng(Io, Dock, ControlCentre, ImageDir / "22-PatternGradientStudioMenu.png"))
        {
            return 1;
        }

        // Exhibit 23: Viewport-Placed Linear Gradient Handles + Vertically Open Fill & Outline Rows (fill-linear-scene.png & rows-side-by-side.png parity)
        if (auto* Sel = PatternHost.AccessSession().InspectSelectedLayer())
        {
            Sel->FillSource = PatternStampFillSourceMode::LinearGradient;
        }
        PatternHost.AccessSession().ActiveTool                  = PatternStampToolCategory::Select;
        PatternHost.AccessToolHeaderPane().ToolStudioModalOpen  = false;
        PatternHost.AccessInspectorPane().PropertyRowOpen[1]    = true;
        PatternHost.AccessInspectorPane().PropertyRowOpen[2]    = true;
        PatternHost.AccessInspectorPane().ScrollOffsetY         = 140.0f;
        if (!CapturePatternStampWorkspacePng(Io, Dock, ControlCentre, ImageDir / "23-PatternLinearSceneFill.png"))
        {
            return 1;
        }

        // Exhibit 24: Path (Curve & Pen) Context Menu (.atm-menu pathView parity)
        if (auto* Sel = PatternHost.AccessSession().InspectSelectedLayer())
        {
            Sel->FillSource = PatternStampFillSourceMode::Solid;
        }
        PatternHost.AccessSession().ActiveTool                  = PatternStampToolCategory::Curve;
        PatternHost.AccessToolHeaderPane().ToolStudioModalOpen  = true;
        PatternHost.AccessInspectorPane().PropertyRowOpen[1]    = false;
        PatternHost.AccessInspectorPane().PropertyRowOpen[2]    = false;
        PatternHost.AccessInspectorPane().ScrollOffsetY         = 0.0f;
        if (!CapturePatternStampWorkspacePng(Io, Dock, ControlCentre, ImageDir / "24-PatternCurvePenStudioMenu.png"))
        {
            return 1;
        }

        // Exhibit 25: Text Context Menu (.atm-menu textView parity with 5 real TypographyRepository fonts)
        PatternHost.AccessSession().ActiveTool                  = PatternStampToolCategory::TextBlock;
        PatternHost.AccessToolHeaderPane().ToolStudioModalOpen  = true;
        if (!CapturePatternStampWorkspacePng(Io, Dock, ControlCentre, ImageDir / "25-PatternTextStudioMenu.png"))
        {
            return 1;
        }

        // Exhibit 8: ControlCentre Light Theme sync
        PatternHost.AccessLayerStackPane().AddLayerSheetOpen   = false;
        PatternHost.AccessToolHeaderPane().MoreToolsSheetOpen  = false;
        PatternHost.AccessToolHeaderPane().ToolStudioModalOpen = false;
        PatternHost.AccessInspectorPane().ScrollOffsetY        = 0.0f;
        Theme.ConfigureTheme(ThemePreset::Light);
        Components::ConfigureImGuiWorkspaceTheme(Dock.ActiveTabMetrics(), Theme);
        ControlCentre.AccessDraftAppearance().Theme = ThemePreset::Light;
        ControlCentre.ApplyDraftAppearanceImmediate();
        ControlCentre.AccessNotificationStream().ClearPending();
        if (!CapturePatternStampWorkspacePng(Io, Dock, ControlCentre, ImageDir / "08-PatternWorkspaceLightTheme.png"))
        {
            return 1;
        }

        // Exhibit 26/27: Shared 192px centre shell on Pattern (private Band 1 + Band 2 folded; rulers begin at Y+192)
        Theme.ConfigureTheme(ThemePreset::Dark);
        Components::ConfigureImGuiWorkspaceTheme(Dock.ActiveTabMetrics(), Theme);
        ControlCentre.AccessDraftAppearance().Theme = ThemePreset::Dark;
        ControlCentre.ApplyDraftAppearanceImmediate();
        ControlCentre.AccessNotificationStream().ClearPending();
        const float PrivateCanvasTopY = PatternHost.AccessToolHeaderPane().QueryLatestCanvasLogicalRect().Y;
        PatternHost.AccessSession().SelectExclusiveCanvasTool(PatternStampToolCategory::Select);
        if (!CapturePatternStampWorkspacePng(
                Io, Dock, ControlCentre, ImageDir / "26-PatternSharedShellMain.png", 1600u, 980u, &PatternHost))
        {
            return 1;
        }
        if (!VerifyCondition(PatternHost.AccessToolHeaderPane().QuerySharedChromeActive(), "Pattern pane entered shared chrome") ||
            !VerifyCondition(PatternHost.AccessToolHeaderPane().QueryLatestCanvasLogicalRect().Y < PrivateCanvasTopY - 60.0f,
                             "Folded private bands reclaim vertical canvas space under 192px shared shell"))
        {
            return 1;
        }
        PatternHost.AccessSession().SelectExclusiveCanvasTool(PatternStampToolCategory::Hexagon);
        PatternHost.AssignToolDeckDebugOption(1u); // Seamless 2x2
        if (!CapturePatternStampWorkspacePng(
                Io, Dock, ControlCentre, ImageDir / "27-PatternSharedShellSeamless2x2.png", 1600u, 980u, &PatternHost))
        {
            return 1;
        }
        PatternHost.EnableSharedChromeForViewports(false);

        Dock.Finalize();
    }

    // 4. Render Stamp Workspace Main (matches 01-HTML-stamp.png)
    {
        StampWorkspaceHost StampHost {};
        StampHost.ConfigureRepositoryRoot(RepoRoot);
        StampHost.AttachVulkanRasterizer(&VectorRasterizer);
        StampHost.ConfigureLaunchPolicy(EngineConfiguration(EngineConfiguration::ConstructFeatureSetDefault()));

        Components::HeadlessWorkspaceDockContainer Dock {};
        const auto WinDesc = Windowing::WindowConfigurationDescriptor::ConstructApplicationWindow("Frontier Stamp Studio", 1600, 980);
        if (!VerifyCondition(Dock.Initialize(WinDesc), "Initialized HeadlessWorkspaceDockContainer for Stamp Studio"))
        {
            return 1;
        }
        StampHost.RegisterDockPanes(Dock);

        ThemeRepository Theme {};
        Theme.ConfigureTheme(ThemePreset::Dark);
        Components::ConfigureImGuiWorkspaceTheme(Dock.ActiveTabMetrics(), Theme);

        ControlCentrePanel ControlCentre {};
        ControlCentre.AttachTypefaces(&Typefaces);
        ControlCentre.AccessDraftAppearance().Theme = ThemePreset::Dark;
        ControlCentre.ApplyDraftAppearanceImmediate();
        ControlCentre.AccessNotificationStream().ClearPending();

        if (!CapturePatternStampWorkspacePng(Io, Dock, ControlCentre, ImageDir / "07-StampWorkspaceMain.png"))
        {
            return 1;
        }

        // Exhibit 28/29: Shared 192px centre shell on Stamp (Finish directive + Height relief channel isolate)
        if (!CapturePatternStampWorkspacePng(
                Io, Dock, ControlCentre, ImageDir / "28-StampSharedShellMain.png", 1600u, 980u, &StampHost))
        {
            return 1;
        }
        StampHost.AssignToolDeckDebugOption(2u); // Height relief
        if (!CapturePatternStampWorkspacePng(
                Io, Dock, ControlCentre, ImageDir / "29-StampSharedShellHeightRelief.png", 1600u, 980u, &StampHost))
        {
            return 1;
        }
        StampHost.EnableSharedChromeForViewports(false);
        Dock.Finalize();
    }

    ImGui::DestroyContext(GuiCtx);
    TypographyRepository::AssignCurrent(nullptr);
    std::printf("[PatternStampWorkspaceUIValidation] ALL CHECKS PASSED\n");
    return 0;
}
