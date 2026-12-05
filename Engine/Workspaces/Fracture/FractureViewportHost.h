/*============================================================================================================================================
                                                          FRACTUREVIEWPORTHOST.H
============================================================================================================================================*/
// 🧩 Port-8091 Viewport Host: 2-row vp-bar, 3D OpenPBR/Energy/Cells/Normals well, leader callout, Diagnostics, Primitive Library & Timeline

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/PixelSpace.h"
#include "Engine/Components/Controls/ControlAppearance.h"
#include "Engine/Components/Overlays/ToolShelf.h"
#include "Engine/Components/Panes/ViewportChromeHost.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"
#include "Engine/Workspaces/Fracture/FractureViewportRenderer.h"
#include "Engine/Workspaces/Fracture/FractureWorkspaceSession.h"

#include <imgui.h>

#include <cstdint>
#include <functional>

namespace Frontier::Workspaces::Fracture
{

//------------------------------------------------------------------------------------------------------------------------
//                                                  FUNCTION PROTOTYPES
//------------------------------------------------------------------------------------------------------------------------

class FractureViewportHost
{
public:
    using WorkspaceSwitchCallback = std::function<void(uint32_t WorkspaceIndex)>;
    using ToolDeckWorkspaceRequestCallback = std::function<void(ToolDeckHostSurface Surface, const ToolDeckWorkspaceEntry& Workspace)>;

    FractureViewportHost();
    ~FractureViewportHost() noexcept;

    FractureViewportHost(const FractureViewportHost&)            = delete;
    FractureViewportHost& operator=(const FractureViewportHost&) = delete;

    void AttachRenderer(FractureViewportRenderer* TargetRenderer) noexcept;
    void ConfigureWorkspaceSwitchCallback(WorkspaceSwitchCallback Callback);
    void ConfigureToolDeckWorkspaceRequestCallback(ToolDeckWorkspaceRequestCallback Callback);
    void InvalidateRenderCache() noexcept;
    [[nodiscard]] bool QueryDragCaptureActive() const noexcept
    {
        return OrbitDragging || ExplodeSliderDrag || Deck.QueryOverlayOpen() || Chrome.QueryAnyOverlayOpen() ||
               ConstructSheetOpen || ProjectionSheetOpen || PreviewSheetOpen;
    }
    [[nodiscard]] ToolShelf& AccessToolShelf() noexcept { return Deck; }
    [[nodiscard]] const ToolShelf& InspectToolShelf() const noexcept { return Deck; }
    [[nodiscard]] LevelSelector& AccessLevelSelector() noexcept { return Chrome.AccessLevelSelector(); }
    [[nodiscard]] const LevelSelector& InspectLevelSelector() const noexcept { return Chrome.InspectLevelSelector(); }
    void DismissOverlays() noexcept;
    [[nodiscard]] bool QueryAnyOverlayOpen() const noexcept;
    [[nodiscard]] float QueryLastWellTopY() const noexcept { return LastWellTopY; }
    [[nodiscard]] bool VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept;
    void ExecuteToolDeckDirective(const ToolDeckDirective& Directive);

    void Render(
        PixelSpace&               Surface,
        Rectangle2D               Bounds,
        FractureWorkspaceSession& Session,
        const ControlPointer&     PointerInput,
        float                     WheelDeltaY    = 0.0f,
        const PaneInputReading*   FullInput      = nullptr,
        double                    DeltaSeconds   = 1.0 / 60.0,
        PixelSpace*               OverlaySurface = nullptr) noexcept;

private:
    void UploadRgbaTexture(const std::vector<uint8_t>& RgbaPixels, uint32_t WidthPx, uint32_t HeightPx);

    FractureViewportRenderer* Renderer          = nullptr;
    FractureViewportRenderer  FallbackRenderer  {};
    ImTextureData             ViewportTexture   {};
    uint64_t                  CachedSignature   = 0ull;
    uint32_t                  CachedWidthPx     = 0u;
    uint32_t                  CachedHeightPx    = 0u;
    bool                      OrbitDragging     = false;
    WorkspaceSwitchCallback   WorkspaceSelectionCallback {};
    float                     LastDragX         = 0.0f;
    float                     LastDragY         = 0.0f;
    bool                      ExplodeSliderDrag = false;
    ViewportChromeHost        Chrome                     {};
    ToolShelf                 Deck                       {};
    bool                      ConstructSheetOpen         = false;
    bool                      ProjectionSheetOpen        = false;
    bool                      PreviewSheetOpen           = false;
    ToolDeckWorkspaceRequestCallback ToolDeckWorkspaceCallback {};
    FractureWorkspaceSession* BoundSession               = nullptr;
    float                     SavedExplodeFactor         = 0.35f;
    float                     LastWellTopY               = 0.0f;
    FractureMethodMode        LastSyncedMethodMode       = FractureMethodMode::Baked;
    bool                      MethodSyncSeeded           = false;
    bool                      LastSyncedAimingImpact     = false;
    bool                      AimingSyncSeeded           = false;
};

} // namespace Frontier::Workspaces::Fracture
