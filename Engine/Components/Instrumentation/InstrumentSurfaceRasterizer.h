/*============================================================================================================================================
                                                    INSTRUMENTSURFACERASTERIZER.H
============================================================================================================================================*/
// 🧩 Real-time multi-threaded C++20 resolver for InstrumentPrimitiveBuffer streams + 1:1 3D ControlVehicle Studio Showcase renderer

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Instrumentation/InstrumentPrimitiveBuffer.h"
#include "Engine/Components/Instrumentation/VehicleInstrumentReading.h"

#include <cstddef>
#include <cstdint>
#include <filesystem>
#include <memory>
#include <span>
#include <vector>

namespace Frontier::Components::Instrumentation
{

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

// RGBA8 texture bound to every AuxiliaryCameraRegion (InstrumentPrimitiveCategory 10) primitive of a surface.
// - Studio viewports (AppendStudioMeshViewport) sample (U, 1 - V) for bottom-up (OpenGL/Studio) rows, or (U, V) when
//   TopDownRows is set (e.g. a live Vulkan world-camera readback routed into the CameraTelemetry page).
// - Classic camera regions (AppendAuxiliaryCameraRegion) keep the mirrored backup-camera convention (1 - U, V).
struct AuxiliaryViewportTexture
{
    std::span<const uint8_t> Rgba8       {};      // [B]  - Tightly packed RGBA8 texels (WidthPx * HeightPx * 4)
    uint32_t                 WidthPx     = 0u;    // [px] - Texture width
    uint32_t                 HeightPx    = 0u;    // [px] - Texture height
    bool                     TopDownRows = false; // [-]  - Row 0 = top (Vulkan readback) instead of bottom (Studio)
};

//------------------------------------------------------------------------------------------------------------------------
//                                                        CLASSES
//------------------------------------------------------------------------------------------------------------------------

// Resolves an encoded instrument primitive stream into a top-down RGBA8 surface with the exact per-pixel math of
// InstrumentPrimitiveRasterization.slang (validated against the 1105643 reference evaluator), split into scanline
// bands across a persistent worker pool so 1280x720 tablet / 1280x480 cluster surfaces resolve in a few milliseconds.
class InstrumentSurfaceRasterizer
{
public:
    InstrumentSurfaceRasterizer();
    ~InstrumentSurfaceRasterizer();
    InstrumentSurfaceRasterizer(const InstrumentSurfaceRasterizer&)            = delete;
    InstrumentSurfaceRasterizer& operator=(const InstrumentSurfaceRasterizer&) = delete;

    // OutRgba8 must hold Buffer.QueryWidthPx() * Buffer.QueryHeightPx() * 4 bytes (row 0 = top, byte order R,G,B,A)
    void RasterizeSurface(
        const InstrumentPrimitiveBuffer& Buffer,
        const ProceduralTypefaceSheet&   Typeface,
        std::span<const uint8_t>         WaveformTexels,
        const RgbaColor&                 BackdropClear,
        uint8_t*                         OutRgba8,
        const AuxiliaryViewportTexture&  AuxiliaryViewport = {});

    void RasterizeSurface(
        const InstrumentPrimitiveBuffer& Buffer,
        const ProceduralTypefaceSheet&   Typeface,
        std::span<const uint8_t>         WaveformTexels,
        const RgbaColor&                 BackdropClear,
        std::vector<uint8_t>&            OutRgba8,
        const AuxiliaryViewportTexture&  AuxiliaryViewport = {});

    [[nodiscard]] static uint32_t QueryWorkerThreadCount() noexcept;

private:
    std::vector<std::vector<float>> WorkerAccumulators_ {};
};

// Full 1:1 C++20 port of the WebGL2 VehicleStudioShowcase used by the Android tablet HMI: loads the ControlVehicle
// .face B-rep meshes (body / rim / tyre) + procedural seats, cabin tub & pneumatic strut blocks, then renders the
// FloorMode 1..8 stages (Home alpha stage, Lighting, Air Suspension + struts, Surround, X-ray Cabin, HighwayOutrun,
// TougeDriftArena, ParktronicSlalom) with 2x2 SSAA in bottom-up row order, band-parallel across the worker pool.
class VehicleStudioShowcaseRenderer
{
public:
    VehicleStudioShowcaseRenderer();
    ~VehicleStudioShowcaseRenderer();
    VehicleStudioShowcaseRenderer(const VehicleStudioShowcaseRenderer&)            = delete;
    VehicleStudioShowcaseRenderer& operator=(const VehicleStudioShowcaseRenderer&) = delete;

    bool LoadAssets(const std::filesystem::path& RepositoryRoot);

    [[nodiscard]] bool        QueryAssetsLoaded() const noexcept;
    [[nodiscard]] std::size_t QueryTriangleCount() const noexcept;

    // True when the active HMI page composites a 3D studio viewport (Home stage, Car Settings, Climate X-ray, Arcade)
    [[nodiscard]] static bool RequiresStudioViewport(const HmiInteractiveConfiguration& Configuration) noexcept;

    // Renders OutW x OutH RGBA8 (premultiplied-friendly, alpha = stage coverage) in bottom-up row order
    void RenderStudio(
        const VehicleInstrumentReading&    Reading,
        const HmiInteractiveConfiguration& Configuration,
        uint32_t                           OutW,
        uint32_t                           OutH,
        std::vector<uint8_t>&              OutRgba8);

private:
    struct AssetStorage;
    std::unique_ptr<AssetStorage> Assets_      {};
    std::vector<float>            ColorSs_     {};
    std::vector<float>            DepthSs_     {};
    bool                          AssetsReady_ = false;
};

} // namespace Frontier::Components::Instrumentation
