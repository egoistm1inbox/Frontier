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
#include "Engine/Components/Controls/ToolDeckBar.h"
#include "Engine/Workspaces/Fracture/FractureViewportRenderer.h"
#include "Engine/Workspaces/Fracture/FractureWorkspaceSession.h"

#include <imgui.h>

#include <cstdint>

namespace Frontier::Workspaces::Fracture
{

//------------------------------------------------------------------------------------------------------------------------
//                                                  FUNCTION PROTOTYPES
//------------------------------------------------------------------------------------------------------------------------

class FractureViewportHost
{
public:
    FractureViewportHost();
    ~FractureViewportHost() noexcept;

    FractureViewportHost(const FractureViewportHost&)            = delete;
    FractureViewportHost& operator=(const FractureViewportHost&) = delete;

    void AttachRenderer(FractureViewportRenderer* TargetRenderer) noexcept;
    void InvalidateRenderCache() noexcept;
    [[nodiscard]] ToolDeckBar&       AccessToolDeck() noexcept { return ToolDeck; }
    [[nodiscard]] const ToolDeckBar& InspectToolDeck() const noexcept { return ToolDeck; }
    void AssignToolDeckEventCallback(ToolDeckBar::EventCallback Callback) noexcept { OnToolDeckEvent = std::move(Callback); }

    void Render(
        PixelSpace&               Surface,
        Rectangle2D               Bounds,
        FractureWorkspaceSession& Session,
        const ControlPointer&     Pointer,
        float                     WheelDeltaY   = 0.0f,
        double                    DeltaSeconds  = 1.0 / 60.0,
        bool                      DeferOverlays = false) noexcept;

    void RenderOverlays(
        PixelSpace& Surface,
        Rectangle2D Bounds,
        double      DeltaSeconds = 1.0 / 60.0) noexcept;

private:
    void HandleToolDeckEvent(const ToolDeckEvent& Event);
    void UploadRgbaTexture(const std::vector<uint8_t>& RgbaPixels, uint32_t WidthPx, uint32_t HeightPx);

    FractureViewportRenderer* Renderer          = nullptr;
    FractureViewportRenderer  FallbackRenderer  {};
    FractureWorkspaceSession* BoundSession      = nullptr;
    ImTextureData             ViewportTexture   {};
    uint64_t                  CachedSignature   = 0ull;
    uint32_t                  CachedWidthPx     = 0u;
    uint32_t                  CachedHeightPx    = 0u;
    bool                      OrbitDragging     = false;
    float                     LastDragX         = 0.0f;
    float                     LastDragY         = 0.0f;
    bool                      ExplodeSliderDrag = false;
    PaneInputReading          LastDeckInput     {};
    bool                      LastNonDeckSheet  = false;
    ToolDeckBar               ToolDeck          {};
    ToolDeckBar::EventCallback OnToolDeckEvent  {};
};

} // namespace Frontier::Workspaces::Fracture
