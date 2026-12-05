/*============================================================================================================================================
                                                         COMPONENTWORKSPACEHOST.H
============================================================================================================================================*/
// 🧩 Top-level 3-dock Component Editor host: WorkspaceTabStrip (128x128 icons, dirty dot, Frontier · Component Editor), Left/Center/Right docks

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Controls/CapsuleButton.h"
#include "Engine/Components/Docking/WorkspaceTabStrip.h"
#include "Engine/Components/Panes/ToolDeckViewportFrame.h"
#include "Engine/Components/PixelSpace.h"
#include "Engine/GeometricRaster/ComponentEditor/ComponentViewportRenderer.h"
#include "Engine/GeometricRaster/VulkanInterchange.h"
#include "Engine/Workspaces/ComponentEditor/ComponentContentTray.h"
#include "Engine/Workspaces/ComponentEditor/ComponentDetailsPanel.h"
#include "Engine/Workspaces/ComponentEditor/ComponentDrawerPanel.h"
#include "Engine/Workspaces/ComponentEditor/ComponentTreePanel.h"
#include "Engine/Workspaces/ComponentEditor/ComponentViewportHost.h"
#include "Engine/Workspaces/ComponentEditor/ComponentWorkspaceSession.h"

#include <filesystem>

namespace Frontier::Workspaces::ComponentEditor
{

//------------------------------------------------------------------------------------------------------------------------
//                                                  FUNCTION PROTOTYPES
//------------------------------------------------------------------------------------------------------------------------

class ComponentWorkspaceHost
{
public:
    ComponentWorkspaceHost();

    void AttachVulkanDevice(
        GeometricRaster::VulkanInterchange& TargetDevice,
        const std::filesystem::path&        CompiledShaderDirectory,
        const std::filesystem::path&        RepositoryRoot);

    void RenderWorkspace(
        PixelSpace&                       Surface,
        Rectangle2D                       WindowBounds,
        const PaneInputReading&           Input,
        double                            DeltaSeconds = 1.0 / 60.0) noexcept;

    [[nodiscard]] ComponentWorkspaceSession&       AccessSession() noexcept       { return Session; }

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
    void ConfigureTopCenterReservedBounds(Rectangle2D PhysicalBounds) noexcept { ReservedTopCenterPhysical = PhysicalBounds; }
    void ConfigureExternalBlocking(bool Blocking) noexcept { ExternalBlocking = Blocking; }
    void RequestSharedCentreShell(bool Enable) noexcept { SharedShellRequested = Enable; if (!Enable) EnableSharedChromeForViewports(false); }
    [[nodiscard]] ToolDeckViewportFrame&       AccessToolDeckFrame() noexcept       { return DeckFrame; }
    [[nodiscard]] const ToolDeckViewportFrame& InspectToolDeckFrame() const noexcept { return DeckFrame; }
    [[nodiscard]] ComponentViewportHost&       AccessViewportHost() noexcept        { return ViewportHost; }
    void EnableSharedChromeForViewports(bool Enable) noexcept;
    [[nodiscard]] bool QuerySharedChromeActive() const noexcept { return SharedChromeActive; }
    [[nodiscard]] const ComponentWorkspaceSession& InspectSession() const noexcept { return Session; }

private:
    ComponentWorkspaceSession                                    Session {};
    GeometricRaster::ComponentEditor::ComponentViewportRenderer  Renderer {};
    ComponentTreePanel                                           TreePanel {};
    ComponentContentTray                                         ContentTray {};
    ComponentViewportHost                                        ViewportHost {};
    ComponentDrawerPanel                                         DrawerPanel {};
    ComponentDetailsPanel                                        DetailsPanel {};
    enum class ChromeSheetKind : uint8_t
    {
        None   = 0u,
        Class  = 1u,
        View   = 2u,
        Render = 3u,
    };

    void OpenExclusiveChromeSheet(ChromeSheetKind Sheet) noexcept;
    void PopulateChromeContext(ViewportChromeContext& Context);
    void HandleChromeResult(const ViewportChromeResult& Result);
    void PresentRow1Accessories(PixelSpace& Surface, Rectangle2D RowBounds, const PaneInputReading& Input, std::vector<Rectangle2D>& OutShieldBounds);
    void PresentChromeOverlays(PixelSpace& OverlaySurface, Rectangle2D PaneBounds, const PaneInputReading& Input, std::vector<Rectangle2D>& OutShieldBounds);
    void RefreshClassLevelEntries();
    [[nodiscard]] bool QueryChromeBlockingActive() const;

    ToolDeckViewportFrame DeckFrame               {};
    ChromeSheetKind       ActiveChromeSheet       = ChromeSheetKind::None;
    ViewportChromeResult  LastChromeResult        {};
    Rectangle2D           ReservedTopCenterPhysical {};
    bool                  SharedShellRequested    = false;
    bool                  SharedChromeActive      = false;
    bool                  PanToolSelected         = false;
    int32_t               LastSyncedDebugOrdinal  = -2;
    std::size_t           CachedClassDocCount     = static_cast<std::size_t>(-1);
    std::size_t           CachedActiveDocIndex    = static_cast<std::size_t>(-1);
    Rectangle2D           LastAddTabLogicalRect   {};
    std::size_t           FirstVisibleClassTab    = 0u;
    bool                  ExternalBlocking        = false;
};

} // namespace Frontier::Workspaces::ComponentEditor
