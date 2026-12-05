/*============================================================================================================================================
                                                             TOOLDECKREPOSITORY.H                                                             
============================================================================================================================================*/
// 🧩 Compile-time ToolDeck workspace, group, tool and Lucide 24x24 symbol repository (zero runtime file I/O).

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES                                                        
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/PixelSpace.h"

#include <cstdint>
#include <span>
#include <string_view>

namespace Frontier
{

//------------------------------------------------------------------------------------------------------------------------
//                                                      ENUMERATIONS                                                      
//------------------------------------------------------------------------------------------------------------------------

enum class ToolDeckHostSurface : uint8_t
{
    None            = 0u,  // [-] - Visible in picker at 0.40 opacity with UnavailableReason
    ProjectBrowser  = 1u,  // [-] - Project Browser surface
    WorldEditor     = 2u,  // [-] - Scene world editor surface
    Uv              = 3u,  // [-] - UV workspace surface
    Pattern         = 4u,  // [-] - Pattern vector surface
    Stamp           = 5u,  // [-] - Stamp vector surface
    Baking          = 6u,  // [-] - Texture baking surface
    Material        = 7u,  // [-] - Material preview surface
    Fracture        = 8u,  // [-] - Fracture destruction surface
    Sketcher        = 9u,  // [-] - Parametric Sketcher surface
    ComponentEditor = 10u, // [-] - Component Editor surface
    TexturePaint    = 11u, // [-] - Texture Paint surface
};

enum class ToolDeckToolMode : uint8_t
{
    Tool    = 0u, // [-] - Exclusive cursor / manipulation mode
    Toggle  = 1u, // [-] - Sticky switch with corner dot
    Command = 2u, // [-] - Single-shot directive with ring pulse
};

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES                                                       
//------------------------------------------------------------------------------------------------------------------------

struct ToolDeckShelfEntry
{
    const char* Key   = ""; // [-] - Stable shelf identifier
    const char* Label = ""; // [-] - Uppercase picker section caption
};

struct ToolDeckToolEntry
{
    const char*      Key        = "";                  // [-] - Canonical slug identifier
    const char*      Label      = "";                  // [-] - Human-readable tool title
    const char*      Hint       = "";                  // [-] - One-line hover description
    const char*      Shortcut   = "";                  // [-] - Keycap caption (empty when unbound)
    const char*      Symbol     = "";                  // [-] - Lucide symbol name in repository
    ToolDeckToolMode Mode       = ToolDeckToolMode::Tool; // [-] - Exclusive tool, sticky toggle, or command
    bool             DefaultOn  = false;               // [-] - Initial toggle reading for Toggle tools
};

struct ToolDeckGroupEntry
{
    const char*                        Key   = "";    // [-] - Group identifier within workspace
    const char*                        Label = "";    // [-] - Caption beneath capsule
    int32_t                            Rank  = 1;     // [-] - Fold priority (higher folds first)
    std::span<const ToolDeckToolEntry> Tools {};      // [-] - Ordered tools inside capsule
};

struct ToolDeckWorkspaceEntry
{
    const char*                         Key               = "";                       // [-] - Stable workspace key
    const char*                         Label             = "";                       // [-] - Capsule and picker title
    const char*                         Note              = "";                       // [-] - Picker subtitle
    const char*                         Shelf             = "";                       // [-] - Owning shelf key
    const char*                         Symbol            = "";                       // [-] - Leading Lucide symbol
    ToolDeckHostSurface                 HostSurface       = ToolDeckHostSurface::None;// [-] - Bound native host surface
    bool                                Plugin            = false;                    // [-] - Registered plugin workspace
    const char*                         UnavailableReason = "";                       // [-] - Honest reason when HostSurface == None
    std::span<const ToolDeckGroupEntry> Groups            {};                         // [-] - Captioned tool groups
    std::span<const char* const>        DebugViews        {};                         // [-] - Workspace debug selector options
};

//------------------------------------------------------------------------------------------------------------------------
//                                                  FUNCTION PROTOTYPES                                                   
//------------------------------------------------------------------------------------------------------------------------

namespace ToolDeckRepository
{

[[nodiscard]] std::span<const ToolDeckShelfEntry>     QueryShelves() noexcept;
[[nodiscard]] std::span<const ToolDeckWorkspaceEntry> QueryWorkspaces() noexcept;
[[nodiscard]] const ToolDeckWorkspaceEntry*           FindWorkspace(std::string_view Key) noexcept;
[[nodiscard]] const ToolDeckWorkspaceEntry*           FindWorkspaceForHost(ToolDeckHostSurface Surface) noexcept;
// Returns true only when SymbolName resolves to an exact registered Lucide icon (never QuestionMark fallback).
[[nodiscard]] bool                                      QuerySymbolRegistered(std::string_view SymbolName) noexcept;
[[nodiscard]] uint32_t                                QueryWorkspaceOrdinal(const ToolDeckWorkspaceEntry& Workspace) noexcept;

// 🧩 Strokes one 24x24 Lucide symbol scaled into SizePx at TopLeft with ViewBox-space StrokeWidth (1.7 tools, 1.6 picker rows).
void ConstructSymbol(
    PixelSpace&      Surface,
    std::string_view SymbolName,
    Point2D          TopLeft,
    float            SizePx,
    ColorRgba        Ink,
    float            StrokeWidth = 1.7f) noexcept;

} // namespace ToolDeckRepository

} // namespace Frontier
