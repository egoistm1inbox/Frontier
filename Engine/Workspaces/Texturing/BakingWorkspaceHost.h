/*============================================================================================================================================
                                                            BAKINGWORKSPACEHOST.H
============================================================================================================================================*/
// 🧩 3-column dock host for Frontier Baking Studio: Targets (left) | Viewport (center) | Inspector (right).

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/ContentBrowser/ContentBrowserPanel.h"
#include "Engine/Components/Docking/WorkspaceDockContainer.h"
#include "Engine/Components/Panes/ToolDeckViewportFrame.h"
#include "Engine/Configuration/BuildConfiguration.h"
#include "Engine/Configuration/EngineConfiguration.h"
#include "Engine/Workspaces/Texturing/BakingInspectorPane.h"
#include "Engine/Workspaces/Texturing/BakingTargetsPane.h"
#include "Engine/Workspaces/Texturing/BakingViewportPane.h"
#include "Engine/Workspaces/Texturing/BakingWorkspaceSession.h"

#if FRONTIER_EDITOR_ENABLED
#include "Engine/Editor/Explorer/ContentBrowser.h"
#endif

#include <filesystem>
#include <string>

namespace Frontier::Workspaces
{

class BakingWorkspaceHost
{
public:
    BakingWorkspaceHost();
    ~BakingWorkspaceHost() noexcept = default;

    void ConfigureLaunchPolicy(const Configuration::EngineConfiguration& Config) noexcept;
    void AttachVulkanDevice(
        GeometricRaster::VulkanInterchange* ExternalDevice,
        const std::filesystem::path&        ShaderDirectory = {});
    void AttachContentBrowserPanel(ContentBrowserPanel* TargetPanel);
#if FRONTIER_EDITOR_ENABLED
    void AttachContentBrowser(Editor::Explorer::ContentBrowser* TargetBrowser);
#endif
    void RegisterDockPanes(Components::HeadlessWorkspaceDockContainer& DockContainer);

    [[nodiscard]] bool IntakeExternalFileDrop(
        const std::string& DropFilePath,
        bool               ImportAsHighPoly,
        std::string&       OutDiagnostic);

    [[nodiscard]] BakingWorkspaceSession&       AccessSession() noexcept { return Session; }
    [[nodiscard]] const BakingWorkspaceSession& InspectSession() const noexcept { return Session; }

    [[nodiscard]] BakingTargetsPane&            AccessTargetsPane() noexcept { return TargetsPane; }
    [[nodiscard]] BakingViewportPane&           AccessViewportPane() noexcept { return ViewportPane; }
    [[nodiscard]] BakingInspectorPane&          AccessInspectorPane() noexcept { return InspectorPane; }

    [[nodiscard]] std::size_t QueryRegisteredTabCount() const noexcept { return RegisteredTabCount; }

    //--------------------------------------------------------------------------------------------------------------------
    // Shared ToolDeck bridge (M4)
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
        None    = 0u,
        Presets = 1u,
        Layout  = 2u,
        Output  = 3u,
    };

    void OpenExclusiveChromeSheet(ChromeSheetKind Sheet) noexcept;
    void PopulateChromeContext(ViewportChromeContext& Context);
    void HandleChromeResult(const ViewportChromeResult& Result);
    void PresentChromeOverlays(PixelSpace& OverlaySurface, Rectangle2D PaneBounds, const PaneInputReading& Input, std::vector<Rectangle2D>& OutShieldBounds);
    void PresentRow1Accessories(PixelSpace& Surface, Rectangle2D RowBounds, const PaneInputReading& Input, std::vector<Rectangle2D>& OutShieldBounds);
    void RefreshBakeStudyEntries();

    ToolDeckViewportFrame              DeckFrame            {};
    ChromeSheetKind                    ActiveChromeSheet    = ChromeSheetKind::None;
    ViewportChromeResult               LastChromeResult     {};
    int32_t                            LastSyncedDebugOrdinal = -1;
    BakerStudyShape                    CachedStudyEntryKey  = BakerStudyShape::Count;
    std::string                        CachedLowLabelKey    {};
    BakingWorkspaceSession             Session            {};
    BakingTargetsPane                  TargetsPane        {};
    BakingViewportPane                 ViewportPane       {};
    BakingInspectorPane                InspectorPane      {};
    Configuration::EngineConfiguration ActiveEngineConfig {};
    ContentBrowserPanel*               BoundBrowserPanel  = nullptr;
#if FRONTIER_EDITOR_ENABLED
    Editor::Explorer::ContentBrowser*  BoundBrowser       = nullptr;
#endif
    std::size_t                        RegisteredTabCount = 0u;
};

} // namespace Frontier::Workspaces
