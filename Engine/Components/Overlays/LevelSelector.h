/*============================================================================================================================================
                                                               LEVELSELECTOR.H
============================================================================================================================================*/
// 🧩 Viewport Row-1 level / scene switcher (1:1 native port of Preview.jsx LevelSwitcher + .pv-level / .pv-levels CSS):
//    30px cube tile, level title + live summary subtitle, rotating chevron, 270px LEVELS sheet with active check, keyboard steering,
//    and disabled New level footer row.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Overlays/ToolCluster.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"

#include <cstdint>
#include <filesystem>
#include <functional>
#include <string>
#include <vector>

namespace Frontier
{

//------------------------------------------------------------------------------------------------------------------------
//                                                      ENUMERATIONS
//------------------------------------------------------------------------------------------------------------------------

enum class LevelSelectorKind : uint8_t
{
    ProjectVariant  = 0u, // [-] - Scene variant inside the active .projectspace (VariantIndex selects lobby/world)
    BuiltinShowcase = 1u, // [-] - Built-in Vehicle Clear Sky showcase gallery session
    BuiltinBlank    = 2u, // [-] - Built-in Blank Plane Sky session
    BuiltinCity     = 3u, // [-] - Built-in Apocalyptic City racing session
    DisabledEntry   = 4u, // [-] - Non-interactive footer row (New level)
};

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct LevelSelectorEntry
{
    std::string           Title            {};                          // [-]   - Primary 12px row title
    std::string           Summary          {};                          // [-]   - Secondary 9.5px summary line
    LevelSelectorKind     Kind             = LevelSelectorKind::BuiltinShowcase; // [-] - Level source category
    uint32_t              VariantIndex     = 0u;                        // [idx] - Project scene variant ordinal
    std::filesystem::path ProjectSpacePath {};                          // [-]   - Owning .projectspace file for ProjectVariant entries
    const char*           Symbol           = "Box";                     // [-]   - Leading Lucide symbol (static storage)
    bool                  Disabled         = false;                     // [-]   - Rendered at 0.45 opacity, non-interactive
};

//------------------------------------------------------------------------------------------------------------------------
//                                                  CLASS DECLARATION
//------------------------------------------------------------------------------------------------------------------------

class LevelSelector
{
public:
    using LevelChosenCallback = std::function<void(const LevelSelectorEntry& Entry)>;

    void ConfigureEntries(std::vector<LevelSelectorEntry> Entries, uint32_t ActiveIndex);
    void ConfigureHeaderSummary(std::string Summary);
    void ConfigureChosenCallback(LevelChosenCallback Callback);
    void Dismiss() noexcept;

    [[nodiscard]] bool        QueryOpen() const noexcept { return SheetOpen; }
    [[nodiscard]] Rectangle2D QueryButtonBounds() const noexcept { return ButtonBounds; }
    [[nodiscard]] Rectangle2D QuerySheetBounds(Rectangle2D PaneBounds) const noexcept;
    [[nodiscard]] uint32_t    QueryActiveIndex() const noexcept { return ActiveIndex; }
    [[nodiscard]] std::string QueryActiveTitle() const;
    [[nodiscard]] int32_t     QueryKeyboardCursor() const noexcept { return CursorIndex; }
    [[nodiscard]] std::size_t QueryEntryCount() const noexcept { return Entries.size(); }

    // 🧩 Constructs the 40px switcher button inside the 50px scene row. Returns the right edge of the button.
    [[nodiscard]] float ConstructHeader(
        PixelSpace&             Surface,
        Rectangle2D             RowBounds,
        float                   MaxRightX,
        const PaneInputReading& Input,
        bool                    ExternalOverlayBlocking) noexcept;

    // 🧩 Constructs the 270px LEVELS sheet on the foreground overlay surface.
    void ConstructOverlay(
        PixelSpace&             OverlaySurface,
        Rectangle2D             PaneBounds,
        const PaneInputReading& Input) noexcept;

private:
    void ChooseIndex(uint32_t Index);

    std::vector<LevelSelectorEntry> Entries         {};
    std::string                     HeaderSummary   {};
    uint32_t                        ActiveIndex     = 0u;
    int32_t                         CursorIndex     = 0;
    bool                            SheetOpen       = false;
    Rectangle2D                     ButtonBounds    {};
    LevelChosenCallback             ChosenCallback  {};
};

} // namespace Frontier
