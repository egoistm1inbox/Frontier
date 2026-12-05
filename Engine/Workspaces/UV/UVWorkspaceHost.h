/*============================================================================================================================================
                                                              UVWORKSPACEHOST.H
============================================================================================================================================*/
// 🧩 Dual-deployment UV Workspace host mounting StandaloneWorkspace (FrontierUV) or FeatureSet docked panes + ContentBrowser integration

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/ContentBrowser/ContentBrowserPanel.h"
#include "Engine/Components/Docking/WorkspaceDockContainer.h"
#include "Engine/Components/Panes/ToolDeckViewportFrame.h"
#include "Engine/Configuration/BuildConfiguration.h"
#include "Engine/Configuration/EngineConfiguration.h"
#include "Engine/Workspaces/UV/UVInspectorPanel.h"
#include "Engine/Workspaces/UV/UVOutlinerPanel.h"
#include "Engine/Workspaces/UV/UVViewportHost.h"
#include "Engine/Workspaces/UV/UVWorkspaceSession.h"

#if FRONTIER_EDITOR_ENABLED
#include "Engine/Editor/Explorer/ContentBrowser.h"
#endif

#include <filesystem>
#include <string>

namespace Frontier::Workspaces
{

class UVWorkspaceHost
{
public:
    UVWorkspaceHost();

    void ConfigureLaunchPolicy(const Configuration::EngineConfiguration& Config) noexcept;
    [[nodiscard]] bool AttachVulkanRasterizer(GeometricRaster::UVWorkspaceRasterizer* BoundRasterizer);

    void AttachContentBrowserPanel(ContentBrowserPanel* TargetPanel);
#if FRONTIER_EDITOR_ENABLED
    void AttachContentBrowser(Editor::Explorer::ContentBrowser* TargetBrowser);
#endif

    [[nodiscard]] bool IntakeExternalFileDrop(
        const std::filesystem::path& DroppedPath,
        std::string&                 OutDiagnostic);

    void RegisterDockPanes(Components::HeadlessWorkspaceDockContainer& DockContainer);

    [[nodiscard]] UVWorkspaceSession&       AccessSession() noexcept       { return Session; }
    [[nodiscard]] const UVWorkspaceSession& InspectSession() const noexcept { return Session; }
    [[nodiscard]] UVOutlinerPanel&          AccessOutliner() noexcept      { return Outliner; }
    [[nodiscard]] UVViewportHost&           AccessViewportHost() noexcept  { return ViewportHost2D; }
    [[nodiscard]] UVViewportHost&           Access2DViewportHost() noexcept { return ViewportHost2D; }
    [[nodiscard]] UVViewportHost&           Access3DViewportHost() noexcept { return ViewportHost3D; }
    [[nodiscard]] UVInspectorPanel&         AccessInspector() noexcept     { return Inspector; }
    [[nodiscard]] uint32_t                  QueryRegisteredTabCount() const noexcept { return RegisteredTabCount; }

    //--------------------------------------------------------------------------------------------------------------------
    // Shared ToolDeck bridge (used by standalone centre shell AND headless directive validation)
    //--------------------------------------------------------------------------------------------------------------------
    [[nodiscard]] bool VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept;
    void               ExecuteToolDeckDirective(const ToolDeckDirective& Directive);
    void               SynchronizeToolDeckReading(ToolShelf& Deck);
    void               AssignToolDeckDebugOption(uint32_t OptionIndex);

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
        None        = 0u,
        Construct   = 1u,
        Projection  = 2u,
        Diagnostics = 3u,
        Surface     = 4u,
    };

    void OpenExclusiveChromeSheet(ChromeSheetKind Sheet) noexcept;
    void PopulateChromeContext(ViewportChromeContext& Context);
    void HandleChromeResult(const ViewportChromeResult& Result);
    void PresentChromeOverlays(PixelSpace& OverlaySurface, Rectangle2D PaneBounds, const PaneInputReading& Input, std::vector<Rectangle2D>& OutShieldBounds);
    void PresentRow1Accessories(PixelSpace& Surface, Rectangle2D RowBounds, const PaneInputReading& Input, std::vector<Rectangle2D>& OutShieldBounds);
    void RefreshUDIMLevelEntries();

    Configuration::EngineConfiguration ActiveEngineConfig {};
    ToolDeckViewportFrame              DeckFrame          {};
    ChromeSheetKind                    ActiveChromeSheet  = ChromeSheetKind::None;
    ViewportChromeResult               LastChromeResult   {};

    std::string                        LastPushedExclusiveTool {};
    int32_t                            LastSyncedDebugOrdinal  = -1;
    std::vector<uint32_t>              CachedLevelUDIMTiles    {};
    uint32_t                           CachedActiveUDIMTile    = 0u;
    uint32_t                           CachedLevelTileResPx    = 0u;
    uint64_t                           CachedChromeUVRevision  = UINT64_MAX;
    uint32_t                           CachedChromeChartCount  = 0u;
    UVWorkspaceSession                 Session            {};
    UVOutlinerPanel                    Outliner           {};
    UVViewportHost                     ViewportHost2D     {};
    UVViewportHost                     ViewportHost3D     {};
    UVInspectorPanel                   Inspector          {};
    uint32_t                           RegisteredTabCount = 0u;
    ContentBrowserPanel*               BoundBrowserPanel  = nullptr;
#if FRONTIER_EDITOR_ENABLED
    Editor::Explorer::ContentBrowser*  BoundBrowser       = nullptr;
#endif
};

} // namespace Frontier::Workspaces
