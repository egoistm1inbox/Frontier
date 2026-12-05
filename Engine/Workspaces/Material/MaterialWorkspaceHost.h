/*============================================================================================================================================
                                                           MATERIALWORKSPACEHOST.H
============================================================================================================================================*/
// 🧩 Native Frontier Material Workspace host: Material Viewport pane + ContentBrowser integration (Inspector & Layer Stack deferred)

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/ContentBrowser/ContentBrowserPanel.h"
#include "Engine/Components/Docking/WorkspaceDockContainer.h"
#include "Engine/Components/Panes/ToolDeckViewportFrame.h"
#include "Engine/Configuration/EngineConfiguration.h"
#include "Engine/GeometricRaster/VulkanInterchange.h"
#include "Engine/Workspaces/Material/MaterialInspectorPane.h"
#include "Engine/Workspaces/Material/MaterialOutlinerPane.h"
#include "Engine/Workspaces/Material/MaterialPreviewRenderer.h"
#include "Engine/Workspaces/Material/MaterialViewportHost.h"
#include "Engine/Workspaces/Material/MaterialWorkspaceSession.h"

#if FRONTIER_EDITOR_ENABLED
#include "Engine/Editor/Explorer/ContentBrowser.h"
#endif

#include <cstdint>
#include <filesystem>

namespace Frontier::Workspaces
{

//------------------------------------------------------------------------------------------------------------------------
//                                                          TYPES
//------------------------------------------------------------------------------------------------------------------------

class MaterialWorkspaceHost
{
public:
    MaterialWorkspaceHost();
    ~MaterialWorkspaceHost() noexcept = default;

    MaterialWorkspaceHost(const MaterialWorkspaceHost&)            = delete;
    MaterialWorkspaceHost& operator=(const MaterialWorkspaceHost&) = delete;

    void ConfigureLaunchPolicy(const Configuration::EngineConfiguration& Config) noexcept;
    bool AttachVulkanDevice(
        GeometricRaster::VulkanInterchange* ExternalDevice,
        const std::filesystem::path&        CompiledShaderPath = {});

    void AttachContentBrowserPanel(ContentBrowserPanel* TargetPanel);
#if FRONTIER_EDITOR_ENABLED
    void AttachContentBrowser(Editor::Explorer::ContentBrowser* TargetBrowser);
#endif

    void RegisterDockPanes(Components::HeadlessWorkspaceDockContainer& DockContainer);

    void SynchronizeContentBrowserOcclusion(float ViewportScaleFactor = 1.0f) noexcept;
    void PopulateDynamicMaterialThumbnails();

    [[nodiscard]] MaterialWorkspaceSession&       AccessSession() noexcept { return Session; }
    [[nodiscard]] const MaterialWorkspaceSession& InspectSession() const noexcept { return Session; }
    [[nodiscard]] MaterialPreviewRenderer&        AccessPreviewRenderer() noexcept { return PreviewRenderer; }
    [[nodiscard]] MaterialViewportHost&           AccessViewportHost() noexcept { return ViewportHost; }
    [[nodiscard]] MaterialOutlinerPane&           AccessOutlinerPane() noexcept { return OutlinerPane; }
    [[nodiscard]] MaterialInspectorPane&          AccessInspectorPane() noexcept { return InspectorPane; }
    [[nodiscard]] uint32_t                        QueryRegisteredTabCount() const noexcept { return RegisteredTabCount; }
    [[nodiscard]] std::size_t                     QueryPopulatedThumbnailCount() const noexcept { return PopulatedThumbnailCount; }

    //--------------------------------------------------------------------------------------------------------------------
    // Shared ToolDeck wiring (M6)
    //--------------------------------------------------------------------------------------------------------------------
    void ConfigureRepositoryRoot(const std::filesystem::path& RepoRoot) noexcept { RepositoryRootPath = RepoRoot; }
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
        Specimen = 2u,
        Channels = 3u,
    };

    void OpenExclusiveChromeSheet(ChromeSheetKind Sheet) noexcept;
    void PopulateChromeContext(ViewportChromeContext& Context);
    void HandleChromeResult(const ViewportChromeResult& Result);
    void PresentRow1Accessories(PixelSpace& Surface, Rectangle2D RowBounds, const PaneInputReading& Input, std::vector<Rectangle2D>& OutShieldBounds);
    void PresentChromeOverlays(PixelSpace& OverlaySurface, Rectangle2D PaneBounds, const PaneInputReading& Input, std::vector<Rectangle2D>& OutShieldBounds);
    void RefreshPresetLevelEntries();
    [[nodiscard]] std::filesystem::path ResolveMaterialRecipeDirectory() const;
    [[nodiscard]] bool QueryChromeBlockingActive() const;
    bool ApplyContentBrowserEntry(const ContentRepositoryEntry& Entry);

    Configuration::EngineConfiguration ActiveEngineConfig      {};
    MaterialWorkspaceSession           Session                 {};
    MaterialPreviewRenderer            PreviewRenderer         {};
    MaterialViewportHost               ViewportHost            {};
    MaterialOutlinerPane               OutlinerPane            {};
    MaterialInspectorPane              InspectorPane           {};
    ContentBrowserPanel*               BoundBrowserPanel       = nullptr;
#if FRONTIER_EDITOR_ENABLED
    Editor::Explorer::ContentBrowser*  BoundBrowser            = nullptr;
#endif
    uint32_t                           RegisteredTabCount      = 0u;
    std::size_t                        PopulatedThumbnailCount = 0u;
    std::filesystem::path              RepositoryRootPath      {};
    std::filesystem::path              LastSavedRecipePath     {};
    ToolDeckViewportFrame              DeckFrame               {};
    ChromeSheetKind                    ActiveChromeSheet       = ChromeSheetKind::None;
    ViewportChromeResult               LastChromeResult        {};
    int32_t                            LastSyncedDebugOrdinal  = -2;
    std::string                        LastPushedExclusiveTool {};
    std::size_t                        CachedPresetCount       = 0u;
    std::size_t                        CachedActiveTabIndex    = static_cast<std::size_t>(-1);
    std::string                        CachedActiveRecipeId    {};
};

} // namespace Frontier::Workspaces
