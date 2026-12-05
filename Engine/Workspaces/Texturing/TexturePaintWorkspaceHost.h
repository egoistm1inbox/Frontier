#pragma once
/*==========================================================================================================================================
                                                   TEXTUREPAINTWORKSPACEHOST.H
==========================================================================================================================================*/
// 🏛️ TexturePaintWorkspaceHost — 3-column studio dock (Outliner | 3D & UV Paint Viewport | Layer Inspector) + floating Brush Studio modal.

#include "Engine/Components/ContentBrowser/ContentBrowserPanel.h"
#include "Engine/Components/Docking/WorkspaceDockContainer.h"
#include "Engine/Components/Panes/ToolDeckViewportFrame.h"
#include "Engine/Configuration/BuildConfiguration.h"
#include "Engine/Configuration/EngineConfiguration.h"
#include "Engine/Workspaces/Texturing/TexturePaintInspectorPane.h"
#include "Engine/Workspaces/Texturing/TexturePaintLayerStackPane.h"
#include "Engine/Workspaces/Texturing/TexturePaintSession.h"
#include "Engine/Workspaces/Texturing/TexturePaintViewportPane.h"

#if FRONTIER_EDITOR_ENABLED
#include "Engine/Editor/Explorer/ContentBrowser.h"
#endif

#include <cstdint>
#include <filesystem>
#include <string>

namespace Frontier::Workspaces
{

class TexturePaintWorkspaceHost
{
public:
    TexturePaintWorkspaceHost();
    ~TexturePaintWorkspaceHost() noexcept = default;

    TexturePaintWorkspaceHost(const TexturePaintWorkspaceHost&)            = delete;
    TexturePaintWorkspaceHost& operator=(const TexturePaintWorkspaceHost&) = delete;

    void Initialize(const Configuration::EngineConfiguration* Config = nullptr) noexcept;
    void Shutdown() noexcept;
    void PresentDockedLayout(double DeltaSeconds, float TopInsetPx = 0.0f);

    void ConfigureLaunchPolicy(const Configuration::EngineConfiguration& Config) noexcept;
    void AttachContentBrowserPanel(ContentBrowserPanel* TargetPanel);

#if FRONTIER_EDITOR_ENABLED
    void AttachContentBrowser(Editor::Explorer::ContentBrowser* TargetBrowser);
#endif

    void RegisterDockPanes(Components::HeadlessWorkspaceDockContainer& DockContainer);

    void OpenBrushStudioModal(float AnchorX = -1.0f, float AnchorY = -1.0f) noexcept;
    void CloseBrushStudioModal() noexcept { ViewportPane.ConfigureBrushInspectorOpen(false); }
    [[nodiscard]] bool IsBrushStudioModalOpen() const noexcept { return ViewportPane.QueryBrushInspectorOpen(); }

    [[nodiscard]] TexturePaintSession&        AccessSession() noexcept { return Session; }
    [[nodiscard]] const TexturePaintSession&  AccessSession() const noexcept { return Session; }
    [[nodiscard]] const TexturePaintSession&  InspectSession() const noexcept { return Session; }

    [[nodiscard]] TexturePaintLayerStackPane& AccessLayerStackPane() noexcept { return LayerStackPane; }
    [[nodiscard]] TexturePaintViewportPane&   AccessViewportPane() noexcept { return ViewportPane; }
    [[nodiscard]] TexturePaintInspectorPane&  AccessInspectorPane() noexcept { return InspectorPane; }

    [[nodiscard]] uint32_t QueryRegisteredTabCount() const noexcept { return RegisteredTabCount; }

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
        None       = 0u,
        Document   = 1u,
        Layout     = 2u,
        Channels   = 3u,
    };

    void OpenExclusiveChromeSheet(ChromeSheetKind Sheet) noexcept;
    void PopulateChromeContext(ViewportChromeContext& Context);
    void HandleChromeResult(const ViewportChromeResult& Result);
    void PresentChromeOverlays(PixelSpace& OverlaySurface, Rectangle2D PaneBounds, const PaneInputReading& Input, std::vector<Rectangle2D>& OutShieldBounds);
    void PresentRow1Accessories(PixelSpace& Surface, Rectangle2D RowBounds, const PaneInputReading& Input, std::vector<Rectangle2D>& OutShieldBounds);
    void RefreshPaintStudyEntries();

    ToolDeckViewportFrame              DeckFrame            {};
    ChromeSheetKind                    ActiveChromeSheet    = ChromeSheetKind::None;
    ViewportChromeResult               LastChromeResult     {};
    std::string                        LastPushedExclusiveTool {};
    int32_t                            LastSyncedDebugOrdinal = -1;
    PaintStudyAsset                    CachedStudyEntryKey  = PaintStudyAsset::Count;
    TexturePaintSession               Session            {};
    TexturePaintLayerStackPane        LayerStackPane     {};
    TexturePaintViewportPane          ViewportPane       {};
    TexturePaintInspectorPane         InspectorPane      {};

    ContentBrowserPanel*              BoundBrowserPanel  = nullptr;
#if FRONTIER_EDITOR_ENABLED
    Editor::Explorer::ContentBrowser* BoundBrowser       = nullptr;
#endif

    Configuration::EngineConfiguration ActiveEngineConfig {};
    uint32_t                           RegisteredTabCount = 0u;
    bool                               DockSpaceConfigured = false;
};

} // namespace Frontier::Workspaces
