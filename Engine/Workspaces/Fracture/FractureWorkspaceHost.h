/*============================================================================================================================================
                                                          FRACTUREWORKSPACEHOST.H
============================================================================================================================================*/
// 🧩 Top-level Port-8091 Project Zero 3-dock host: WorkspaceTabStrip docks (Outliner / Viewport / Inspector)

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/ContentBrowser/ContentBrowserPanel.h"
#include <functional>
#include "Engine/Components/Controls/ControlAppearance.h"
#include "Engine/Components/Docking/WorkspaceTabStrip.h"
#include "Engine/Components/PixelSpace.h"
#include "Engine/GeometricRaster/VulkanInterchange.h"
#include "Engine/Workspaces/Fracture/FractureInspectorPanel.h"
#include "Engine/Workspaces/Fracture/FractureOutlinerPanel.h"
#include "Engine/Workspaces/Fracture/FractureViewportHost.h"
#include "Engine/Workspaces/Fracture/FractureViewportRenderer.h"
#include "Engine/Workspaces/Fracture/FractureWorkspaceSession.h"

#include <filesystem>

namespace Frontier::Workspaces::Fracture
{

//------------------------------------------------------------------------------------------------------------------------
//                                                  FUNCTION PROTOTYPES
//------------------------------------------------------------------------------------------------------------------------

class FractureWorkspaceHost
{
public:
    FractureWorkspaceHost();

    void AttachVulkanDevice(
        GeometricRaster::VulkanInterchange& TargetDevice,
        const std::filesystem::path&        CompiledShaderDirectory) noexcept;

    void AttachContentBrowserPanel(ContentBrowserPanel* TargetPanel) noexcept;
    void ConfigureProjectReturnCallback(std::function<void()> Callback) { ProjectReturnSink = std::move(Callback); }

    void Tick(double DeltaSeconds);

    void RenderStudio(
        PixelSpace&                       Surface,
        Rectangle2D                       WindowBounds,
        const ContentBrowserPointerInput& PointerInput,
        double                            DeltaSeconds = 1.0 / 60.0,
        float                             HostUiScale  = 1.0f,
        bool                              InputShielded = false) noexcept;

    [[nodiscard]] bool QueryRequiresContinuousRefresh() const noexcept;

    [[nodiscard]] FractureWorkspaceSession&       AccessSession() noexcept       { return Session; }
    [[nodiscard]] const FractureWorkspaceSession& InspectSession() const noexcept { return Session; }
    [[nodiscard]] FractureOutlinerPanel&          AccessOutliner() noexcept      { return Outliner; }
    [[nodiscard]] FractureViewportHost&           AccessViewport() noexcept      { return Viewport; }
    [[nodiscard]] FractureInspectorPanel&         AccessInspector() noexcept     { return Inspector; }
    [[nodiscard]] FractureViewportRenderer&       AccessRenderer() noexcept      { return Renderer; }

private:
    void RenderDockTabBar(
        PixelSpace&           Surface,
        Rectangle2D           BarRect,
        const char*           TabTitle,
        bool                  ShowPlusButton,
        bool&                 PlusClicked,
        bool&                 CloseClicked,
        const ControlPointer& Pointer) const noexcept;

    FractureWorkspaceSession Session      {};
    FractureViewportRenderer Renderer     {};
    FractureOutlinerPanel    Outliner     {};
    FractureViewportHost     Viewport     {};
    FractureInspectorPanel   Inspector    {};
    ContentBrowserPanel*     BoundBrowser = nullptr;
    std::function<void()>    ProjectReturnSink {};
};

} // namespace Frontier::Workspaces::Fracture
