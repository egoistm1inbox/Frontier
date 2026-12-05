/*============================================================================================================================================
                                                              LEVELSELECTOR.CPP
============================================================================================================================================*/
// 🧩 Implementation of LevelSelector matching Preview.jsx LevelSwitcher + .pv-level / .pv-levels metrics.

#include "Engine/Components/Overlays/LevelSelector.h"

#include <algorithm>
#include <utility>

namespace Frontier
{

void LevelSelector::ConfigureEntries(std::vector<LevelSelectorEntry> InEntries, uint32_t InActiveIndex)
{
    Entries     = std::move(InEntries);
    ActiveIndex = Entries.empty() ? 0u : std::min(InActiveIndex, static_cast<uint32_t>(Entries.size() - 1u));
    if (!SheetOpen)
    {
        CursorIndex = static_cast<int32_t>(ActiveIndex);
    }
}

void LevelSelector::ConfigureHeaderSummary(std::string Summary)
{
    HeaderSummary = std::move(Summary);
}

void LevelSelector::ConfigureChosenCallback(LevelChosenCallback Callback)
{
    ChosenCallback = std::move(Callback);
}

void LevelSelector::Dismiss() noexcept
{
    SheetOpen = false;
}

Rectangle2D LevelSelector::QuerySheetBounds(Rectangle2D PaneBounds) const noexcept
{
    // .pv-levels: left 8, top 48, width 270, 6px pad + 21px h4 + 38px per row + 5px New level top border.
    const uint32_t NormalRows  = static_cast<uint32_t>(std::count_if(Entries.begin(), Entries.end(), [](const LevelSelectorEntry& E) { return !E.Disabled; }));
    const uint32_t FooterRows  = static_cast<uint32_t>(Entries.size()) - NormalRows;
    const float    ContentH    = 12.0f + 21.0f + static_cast<float>(NormalRows) * 38.0f +
                                 (FooterRows > 0u ? (5.0f + static_cast<float>(FooterRows) * 38.0f) : 0.0f);
    const float    Width       = std::min(270.0f, std::max(180.0f, PaneBounds.Width - 16.0f));
    const float    Height      = std::min(ContentH, std::max(120.0f, PaneBounds.Bottom() - 48.0f - 8.0f));
    const float    Left        = std::clamp(ButtonBounds.X + 5.0f - 4.0f, PaneBounds.X + 8.0f, std::max(PaneBounds.X + 8.0f, PaneBounds.Right() - Width - 8.0f));
    return { Left, PaneBounds.Y + 48.0f, Width, Height };
}

std::string LevelSelector::QueryActiveTitle() const
{
    if (ActiveIndex < Entries.size())
    {
        return Entries[ActiveIndex].Title;
    }
    return "Untitled Level";
}

float LevelSelector::ConstructHeader(
    PixelSpace&             Surface,
    Rectangle2D             RowBounds,
    float                   MaxRightX,
    const PaneInputReading& Input,
    bool                    ExternalOverlayBlocking) noexcept
{
    // .pv-level: height 40px, margin-left -5px (inside 12px row padding -> x = Row.X + 7), padding 0 10px 0 5px, gap 10px, r=12.
    const std::string Title   = QueryActiveTitle();
    const std::string Summary = HeaderSummary.empty() ? std::string("0 constructed - 0 visible") : HeaderSummary;

    const float TitleW   = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 13.0f, Title);
    const float SummaryW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 9.0f, Summary);
    const float TextW    = std::max(TitleW, SummaryW);
    const float DesiredW = 5.0f + 30.0f + 10.0f + TextW + 10.0f + 12.0f + 10.0f;
    const float MaxW     = std::max(96.0f, MaxRightX - (RowBounds.X + 7.0f));
    const float Width    = std::clamp(DesiredW, 56.0f, MaxW);

    ButtonBounds = { RowBounds.X + 7.0f, RowBounds.Y + (RowBounds.Height - 40.0f) * 0.5f, Width, 40.0f };
    const ControlPointer Pointer = ExternalOverlayBlocking
        ? ControlPointer{ -1.0e9f, -1.0e9f, false, false, false, false }
        : Input.PrimaryPointer;
    const bool Hovered = Pointer.Enabled && ButtonBounds.Contains({ Pointer.X, Pointer.Y });

    if (Hovered || SheetOpen)
    {
        Surface.FillRectangle(ButtonBounds, ToolDeckColors::WorkspaceFill, 12.0f);
    }

    // 30x30 cube tile (.pv-scene-symbol: r=9, #1b1b1b, #c9c9c9).
    const Rectangle2D Tile { ButtonBounds.X + 5.0f, ButtonBounds.Y + 5.0f, 30.0f, 30.0f };
    Surface.FillRectangle(Tile, ColorRgba{ 27u, 27u, 27u, 255u }, 9.0f);
    ToolDeckRepository::ConstructSymbol(
        Surface, "Box", { Tile.X + 7.0f, Tile.Y + 7.0f }, 16.0f, ColorRgba{ 201u, 201u, 201u, 255u }, 1.6f);

    const float TextX  = Tile.Right() + 10.0f;
    const float TextMaxW = std::max(0.0f, ButtonBounds.Right() - 22.0f - TextX);
    if (TextMaxW > 24.0f)
    {
        WorkspaceAppearance::ConstructTruncatedText(
            Surface, FontWeightClass::Regular, { TextX, ButtonBounds.Y + 7.5f }, TextMaxW, 13.0f,
            ColorRgba{ 236u, 236u, 236u, 255u }, Title);
        WorkspaceAppearance::ConstructTruncatedText(
            Surface, FontWeightClass::Regular, { TextX, ButtonBounds.Y + 23.0f }, TextMaxW, 9.0f,
            ToolDeckColors::FaintInk, Summary);
    }

    ToolDeckRepository::ConstructSymbol(
        Surface, SheetOpen ? "ChevronUp" : "ChevronDown",
        { ButtonBounds.Right() - 20.0f, ButtonBounds.Y + 14.0f }, 12.0f,
        SheetOpen ? ToolDeckColors::Accent : ColorRgba{ 102u, 102u, 102u, 255u }, 1.7f);

    if (Hovered && Pointer.Pressed)
    {
        SheetOpen = !SheetOpen;
        if (SheetOpen)
        {
            CursorIndex = static_cast<int32_t>(ActiveIndex);
        }
    }
    return ButtonBounds.Right();
}

void LevelSelector::ChooseIndex(uint32_t Index)
{
    if (Index >= Entries.size() || Entries[Index].Disabled)
    {
        return;
    }
    ActiveIndex = Index;
    SheetOpen   = false;
    if (ChosenCallback)
    {
        ChosenCallback(Entries[Index]);
    }
}

void LevelSelector::ConstructOverlay(
    PixelSpace&             OverlaySurface,
    Rectangle2D             PaneBounds,
    const PaneInputReading& Input) noexcept
{
    if (!SheetOpen)
    {
        return;
    }
    if (Input.EscapePressed)
    {
        SheetOpen = false;
        return;
    }

    const int32_t Count = static_cast<int32_t>(Entries.size());
    if (Count > 0)
    {
        if (Input.ArrowDownPressed)
        {
            CursorIndex = (CursorIndex + 1) % Count;
        }
        else if (Input.ArrowUpPressed)
        {
            CursorIndex = (CursorIndex + Count - 1) % Count;
        }
        if (Input.EnterPressed && CursorIndex >= 0 && CursorIndex < Count)
        {
            ChooseIndex(static_cast<uint32_t>(CursorIndex));
            return;
        }
    }

    const Rectangle2D Sheet = QuerySheetBounds(PaneBounds);
    const Point2D     Cursor { Input.PrimaryPointer.X, Input.PrimaryPointer.Y };
    // Header toggle already consumed presses on ButtonBounds earlier this step.
    if (Input.PrimaryPointer.Pressed && !Sheet.Contains(Cursor) && !ButtonBounds.Contains(Cursor))
    {
        SheetOpen = false;
        return;
    }

    OverlaySurface.FillRectangle(Sheet, ColorRgba{ 23u, 23u, 23u, 247u }, 14.0f);
    OverlaySurface.StrokeRectangle(Sheet, ToolDeckColors::SubtleStroke, 14.0f, 1.0f);

    OverlaySurface.PushClip(Sheet);
    ToolCluster::ConstructTrackedCaption(
        OverlaySurface, { Sheet.X + 16.0f, Sheet.Y + 11.0f, Sheet.Width - 32.0f, 10.0f },
        "Levels", false, false, 8.0f, 1.4f);

    float Y = Sheet.Y + 27.0f;
    bool  SeparatorDrawn = false;
    for (uint32_t Idx = 0u; Idx < Entries.size(); ++Idx)
    {
        const LevelSelectorEntry& Entry = Entries[Idx];
        if (Entry.Disabled && !SeparatorDrawn)
        {
            Y += 4.0f;
            OverlaySurface.StrokeLine({ Sheet.X + 6.0f, Y }, { Sheet.Right() - 6.0f, Y }, ToolDeckColors::CapsuleStroke, 1.0f);
            Y += 1.0f;
            SeparatorDrawn = true;
        }

        const Rectangle2D Row { Sheet.X + 6.0f, Y, Sheet.Width - 12.0f, 36.0f };
        const bool  AtCursor  = (static_cast<int32_t>(Idx) == CursorIndex);
        const bool  Current   = (Idx == ActiveIndex) && !Entry.Disabled;
        const bool  Hovered   = Input.PrimaryPointer.Enabled && !Entry.Disabled && Row.Contains(Cursor);
        const float Opacity   = Entry.Disabled ? 0.45f : 1.0f;

        if (Hovered && AtCursor == false)
        {
            CursorIndex = static_cast<int32_t>(Idx);
        }
        if (!Entry.Disabled && (Hovered || AtCursor))
        {
            OverlaySurface.FillRectangle(Row, ToolDeckColors::RowHover, 9.0f);
        }

        const ColorRgba LeadInk = Current ? ToolDeckColors::Accent : ColorRgba{ 136u, 136u, 136u, 255u };
        ToolDeckRepository::ConstructSymbol(
            OverlaySurface, Entry.Symbol, { Row.X + 10.0f, Row.Y + 11.0f }, 14.0f,
            ToolDeckColors::ScaleAlpha(LeadInk, Opacity), 1.6f);

        const float TextX   = Row.X + 34.0f;
        const float TextMax = std::max(20.0f, Row.Right() - (Current ? 32.0f : 12.0f) - TextX);
        WorkspaceAppearance::ConstructTruncatedText(
            OverlaySurface, FontWeightClass::Regular, { TextX, Row.Y + 4.0f }, TextMax, 12.0f,
            ToolDeckColors::ScaleAlpha(Current || Hovered ? ColorRgba{ 255u, 255u, 255u, 255u } : ColorRgba{ 207u, 207u, 207u, 255u }, Opacity),
            Entry.Title);
        WorkspaceAppearance::ConstructTruncatedText(
            OverlaySurface, FontWeightClass::Regular, { TextX, Row.Y + 19.5f }, TextMax, 9.5f,
            ToolDeckColors::ScaleAlpha(ToolDeckColors::FaintInk, Opacity), Entry.Summary);

        if (Current)
        {
            ToolDeckRepository::ConstructSymbol(
                OverlaySurface, "Check", { Row.Right() - 23.0f, Row.Y + 11.5f }, 13.0f, ToolDeckColors::Accent, 1.8f);
        }

        if (Hovered && Input.PrimaryPointer.Pressed)
        {
            ChooseIndex(Idx);
            OverlaySurface.PopClip();
            return;
        }
        Y += 38.0f;
    }
    OverlaySurface.PopClip();
}

} // namespace Frontier
