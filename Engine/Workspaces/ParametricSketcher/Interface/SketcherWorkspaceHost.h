/*============================================================================================================================================
                                                        SKETCHERWORKSPACEHOST.H
============================================================================================================================================*/
// 🧩 Top-level dockable host for Parametric Sketcher: Vulkan viewport rasterizer, ThorVG SVG icon atlas, Outliner/Viewport/DrawingSheet/Construct/Inspector panes

#pragma once

#include "Engine/Components/ContentBrowser/ContentBrowserPanel.h"
#include "Engine/Components/Docking/WorkspaceDockContainer.h"
#include "Engine/Components/Panes/ToolDeckViewportFrame.h"
#include "Engine/GeometricRaster/Rasterization/ImGuiOverlayRasterization.h"
#include "Engine/GeometricRaster/VulkanInterchange.h"
#include "Engine/Workspaces/ParametricSketcher/Interface/SketcherInterface.h"
#include "Engine/Workspaces/ParametricSketcher/Interface/SketcherOptions.h"
#include "Engine/Workspaces/ParametricSketcher/Viewport/SketcherRasterization.h"

#include <imgui.h>

#include <cstdint>
#include <filesystem>
#include <string>

namespace Frontier::Workspaces
{

class SketcherWorkspaceHost
{
public:
    SketcherWorkspaceHost();
    ~SketcherWorkspaceHost() noexcept;

    SketcherWorkspaceHost(const SketcherWorkspaceHost&)            = delete;
    SketcherWorkspaceHost& operator=(const SketcherWorkspaceHost&) = delete;

    bool Initialize(
        GeometricRaster::VulkanInterchange* Interchange,
        const std::filesystem::path&        CompiledShaderDir,
        const std::filesystem::path&        IconsRoot,
        const std::string&                  InitialDocumentPath = {},
        std::string*                        OutDiagnostic       = nullptr);

    void Finalize() noexcept;

    void AttachContentBrowserPanel(ContentBrowserPanel* TargetPanel) noexcept;
    void AttachImGuiPresenter(GeometricRaster::ImGuiOverlayRasterization* Presenter) noexcept;
    void SynchronizeHostScale(float ScaleFactor) noexcept;

    void RegisterDockPanes(Components::HeadlessWorkspaceDockContainer& DockContainer);

    void BeginFrame(double DeltaSeconds);
    void RenderFullscreenViewport(float WidthPx, float HeightPx, float TopInsetPx = 0.0f);
    void EndFrame(double DeltaSeconds, bool DrawFloatingOverlays = true, bool HostedOverlayMode = true);
    bool OpenDocumentPath(const std::string& DocumentPath, std::string* OutDiagnostic = nullptr);
    bool IntakeExternalFileDrop(const std::string& FilePath, std::string* OutDiagnostic = nullptr);

    [[nodiscard]] bool QueryViewportMaximized() const noexcept { return State.ViewportMaximizedEnabled; }
    [[nodiscard]] Sketcher::SketcherWorkspaceStatus&       AccessState() noexcept        { return State; }
    [[nodiscard]] const Sketcher::SketcherWorkspaceStatus& InspectState() const noexcept { return State; }
    [[nodiscard]] uint32_t QueryRegisteredTabCount() const noexcept { return RegisteredTabCount; }

    //--------------------------------------------------------------------------------------------------------------------
    // Shared ToolDeck wiring (M6)
    //--------------------------------------------------------------------------------------------------------------------
    [[nodiscard]] bool    VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept;
    void                  ExecuteToolDeckDirective(const ToolDeckDirective& Directive);
    void                  SynchronizeToolDeckReading(ToolShelf& Deck);
    [[nodiscard]] int32_t QueryToolDeckDebugOptionIndex() const noexcept;
    void                  AssignToolDeckDebugOption(uint32_t OptionIndex);

    void ConfigureToolDeckWorkspaceSwitchSink(ToolDeckViewportFrame::WorkspaceSwitchSink Sink);
    void ConfigureProjectReturnSink(ToolDeckViewportFrame::ProjectReturnSink Sink);
    [[nodiscard]] bool PresentSharedCentreShell(
        const Components::CentralViewportRegionReading& CentralRegion,
        float                                           HostUiScale,
        double                                          DeltaTimeSeconds,
        bool                                            ExternalBlocking);

    [[nodiscard]] ToolDeckViewportFrame&       AccessToolDeckFrame() noexcept       { return DeckFrame; }
    [[nodiscard]] const ToolDeckViewportFrame& InspectToolDeckFrame() const noexcept { return DeckFrame; }
    void EnableSharedChromeForViewports(bool Enable) noexcept;

private:
    enum class ChromeSheetKind : uint8_t
    {
        None     = 0u,
        Document = 1u,
        View     = 2u,
        Render   = 3u,
    };

    void OpenExclusiveChromeSheet(ChromeSheetKind Sheet) noexcept;
    void PopulateChromeContext(ViewportChromeContext& Context);
    void HandleChromeResult(const ViewportChromeResult& Result);
    void PresentRow1Accessories(PixelSpace& Surface, Rectangle2D RowBounds, const PaneInputReading& Input, std::vector<Rectangle2D>& OutShieldBounds);
    void PresentChromeOverlays(PixelSpace& OverlaySurface, Rectangle2D PaneBounds, const PaneInputReading& Input, std::vector<Rectangle2D>& OutShieldBounds);
    void RefreshPrimitiveLevelEntries();
    [[nodiscard]] bool QueryChromeBlockingActive() const;
    [[nodiscard]] bool QueryDocumentHasGeometry() const noexcept;

    ToolDeckViewportFrame DeckFrame              {};
    ChromeSheetKind       ActiveChromeSheet      = ChromeSheetKind::None;
    ViewportChromeResult  LastChromeResult       {};
    int32_t               LastSyncedDebugOrdinal = -2;
    std::string           LastPushedExclusiveTool {};
    uint32_t              LastChosenPrimitive    = 0u;
    bool                  PrimitiveEntriesBuilt  = false;

    void RenderViewportTarget();
    void UploadViewportPixels(const uint32_t* Pixels, uint32_t Width, uint32_t Height);
    [[nodiscard]] ImTextureRef QueryViewportTextureRef() noexcept;

    GeometricRaster::VulkanInterchange*            Device            = nullptr;
    GeometricRaster::ImGuiOverlayRasterization*    ImGuiPresenter    = nullptr;
    Sketcher::SketcherWorkspaceStatus              State             {};
    Sketcher::SketcherOptions                      Options           {};
    Sketcher::SketcherRasterization                Rasterizer        {};
    ImTextureData                                  ViewportTexture   {};
    uint64_t                                       DirectGpuTextureId = 0ull;
    uint64_t                                       UploadedMatcapGen  = 0u;
    uint64_t                                       LastViewportRenderSignature = 0ull;
    int                                            LastProbeX         = -1;
    int                                            LastProbeY         = -1;
    bool                                           Initialized        = false;
    bool                                           RasterReady        = false;
    ContentBrowserPanel*             BoundBrowser       = nullptr;
    float                            HostScaleFactor    = 1.0f;
    uint32_t                         RegisteredTabCount = 0u;
    double                           LastDeltaSeconds   = 1.0 / 60.0;
};

} // namespace Frontier::Workspaces
