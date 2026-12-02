/*============================================================================================================================================
                                                               TOOLDECKBAR.CPP
============================================================================================================================================*/
// 🧩 Implementation of ToolDeckBar: 52 px workspace toolbar, PlanFolds responsive stack layout, 17 built-in + plugin workspace decks,
//    175 cached Lucide vector icons, WorkspacePicker with search & pinning, stack/overflow Flyout menus, Debug view selector, and hints.

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Controls/ToolDeckBar.h"

#include "Engine/Components/VectorIcons/VectorIconRepository.h"
#include "Engine/Constants/MathConstants.h"

#include <imgui.h>

#include <algorithm>
#include <array>
#include <cctype>
#include <cmath>
#include <cstdio>
#include <numeric>

namespace Frontier
{

namespace
{

//------------------------------------------------------------------------------------------------------------------------
//                                                   PALETTE & HELPERS
//------------------------------------------------------------------------------------------------------------------------

constexpr ColorRgba kAccentBlue       { 59u,  130u, 246u, 255u }; // #3b82f6
constexpr ColorRgba kAccentLitBorder  { 118u, 168u, 249u, 255u }; // color-mix(#3b82f6 70%, #fff)
constexpr ColorRgba kAccentTint       { 59u,  130u, 246u, 41u  }; // color-mix(#3b82f6 16%, transparent)
constexpr ColorRgba kAccentEdge       { 59u,  130u, 246u, 115u }; // color-mix(#3b82f6 45%, transparent)

struct ToolDeckThemePalette
{
    bool      Light            = false;
    ColorRgba WorkspaceBg      { 26u,  26u,  26u,  255u };
    ColorRgba WorkspaceHoverBg { 32u,  32u,  32u,  255u };
    ColorRgba CapsuleBg        { 22u,  22u,  22u,  255u };
    ColorRgba ToolHoverBg      { 36u,  36u,  36u,  255u };
    ColorRgba ToolIdleInk      { 169u, 169u, 169u, 255u };
    ColorRgba ToolHoverInk     { 240u, 240u, 240u, 255u };
    ColorRgba PrimaryInk       { 242u, 242u, 242u, 255u };
    ColorRgba SecondaryInk     { 207u, 207u, 207u, 255u };
    ColorRgba MutedInk         { 119u, 119u, 119u, 255u };
    ColorRgba CaptionIdleInk   { 87u,  87u,  87u,  255u };
    ColorRgba CaptionHoldsInk  { 214u, 214u, 214u, 255u };
    ColorRgba BorderHairline   { 255u, 255u, 255u, 14u  };
    ColorRgba BorderHover      { 255u, 255u, 255u, 38u  };
    ColorRgba OverlayFlyoutBg  { 23u,  23u,  23u,  245u };
    ColorRgba OverlayPickerBg  { 21u,  21u,  21u,  248u };
    ColorRgba OverlayHintBg    { 26u,  26u,  26u,  244u };
    ColorRgba OverlayRowHover  { 35u,  35u,  35u,  255u };
    ColorRgba KeycapBg         { 34u,  34u,  34u,  255u };
};

[[nodiscard]] ToolDeckThemePalette ResolveToolDeckPalette() noexcept
{
    ToolDeckThemePalette Pal {};
    if (ImGui::GetCurrentContext() != nullptr)
    {
        const ImVec4& Bg = ImGui::GetStyle().Colors[ImGuiCol_WindowBg];
        if ((Bg.x * 0.299f + Bg.y * 0.587f + Bg.z * 0.114f) > 0.55f)
        {
            Pal.Light            = true;
            Pal.WorkspaceBg      = { 241u, 244u, 249u, 255u };
            Pal.WorkspaceHoverBg = { 232u, 237u, 244u, 255u };
            Pal.CapsuleBg        = { 243u, 245u, 249u, 255u };
            Pal.ToolHoverBg      = { 226u, 232u, 240u, 255u };
            Pal.ToolIdleInk      = { 71u,  85u,  105u, 255u };
            Pal.ToolHoverInk     = { 15u,  23u,  42u,  255u };
            Pal.PrimaryInk       = { 24u,  30u,  42u,  255u };
            Pal.SecondaryInk     = { 51u,  65u,  85u,  255u };
            Pal.MutedInk         = { 100u, 116u, 139u, 255u };
            Pal.CaptionIdleInk   = { 120u, 131u, 149u, 255u };
            Pal.CaptionHoldsInk  = { 30u,  41u,  59u,  255u };
            Pal.BorderHairline   = { 15u,  23u,  42u,  24u  };
            Pal.BorderHover      = { 15u,  23u,  42u,  54u  };
            Pal.OverlayFlyoutBg  = { 252u, 253u, 255u, 250u };
            Pal.OverlayPickerBg  = { 252u, 253u, 255u, 252u };
            Pal.OverlayHintBg    = { 248u, 250u, 252u, 248u };
            Pal.OverlayRowHover  = { 234u, 239u, 247u, 255u };
            Pal.KeycapBg         = { 232u, 236u, 242u, 255u };
        }
    }
    return Pal;
}

[[nodiscard]] std::string MakeToolDeckSlug(std::string_view Label)
{
    std::string Out;
    Out.reserve(Label.size());
    bool LastDash = true;
    for (char Ch : Label)
    {
        const unsigned char U = static_cast<unsigned char>(Ch);
        if (std::isalnum(U))
        {
            Out.push_back(static_cast<char>(std::tolower(U)));
            LastDash = false;
        }
        else if (!LastDash)
        {
            Out.push_back('-');
            LastDash = true;
        }
    }
    while (!Out.empty() && Out.back() == '-')
    {
        Out.pop_back();
    }
    return Out;
}

[[nodiscard]] std::string MakeFullToolId(std::string_view GroupKey, std::string_view ToolKey)
{
    std::string Id;
    Id.reserve(GroupKey.size() + 1u + ToolKey.size());
    Id.append(GroupKey);
    Id.push_back('/');
    Id.append(ToolKey);
    return Id;
}

[[nodiscard]] std::string ToLowerAscii(std::string_view Input)
{
    std::string Out(Input);
    for (char& Ch : Out)
    {
        Ch = static_cast<char>(std::tolower(static_cast<unsigned char>(Ch)));
    }
    return Out;
}

[[nodiscard]] std::string ToUpperAscii(std::string_view Input)
{
    std::string Out;
    Out.reserve(Input.size());
    for (std::size_t I = 0u; I < Input.size(); ++I)
    {
        const unsigned char U = static_cast<unsigned char>(Input[I]);
        if (U < 128u)
        {
            Out.push_back(static_cast<char>(std::toupper(U)));
        }
        else
        {
            Out.push_back(Input[I]);
        }
    }
    return Out;
}

[[nodiscard]] bool EqualsIgnoreCaseAscii(std::string_view A, std::string_view B) noexcept
{
    if (A.size() != B.size())
    {
        return false;
    }
    for (std::size_t I = 0u; I < A.size(); ++I)
    {
        if (std::tolower(static_cast<unsigned char>(A[I])) != std::tolower(static_cast<unsigned char>(B[I])))
        {
            return false;
        }
    }
    return true;
}

[[nodiscard]] float MeasureTrackedCaptionWidth(
    PixelSpace&      Surface,
    float            FontSize,
    float            TrackingPx,
    std::string_view UpperText) noexcept
{
    if (UpperText.empty())
    {
        return 0.0f;
    }
    float    Total      = 0.0f;
    char     Buf[8]     {};
    uint32_t GlyphCount = 0u;
    for (std::size_t I = 0u; I < UpperText.size();)
    {
        const unsigned char Lead = static_cast<unsigned char>(UpperText[I]);
        std::size_t Step = 1u;
        if ((Lead & 0xE0u) == 0xC0u) Step = 2u;
        else if ((Lead & 0xF0u) == 0xE0u) Step = 3u;
        else if ((Lead & 0xF8u) == 0xF0u) Step = 4u;
        Step = std::min(Step, UpperText.size() - I);
        for (std::size_t K = 0u; K < Step && K < 7u; ++K) Buf[K] = UpperText[I + K];
        Buf[Step] = '\0';
        Total += WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, FontSize, Buf);
        ++GlyphCount;
        I += Step;
    }
    if (GlyphCount > 1u)
    {
        Total += static_cast<float>(GlyphCount - 1u) * TrackingPx;
    }
    return Total;
}

void ConstructTrackedCaption(
    PixelSpace&      Surface,
    Rectangle2D      Box,
    ColorRgba        Ink,
    std::string_view RawLabel,
    bool             AlignLeft = false) noexcept
{
    if (Box.Width <= 4.0f || RawLabel.empty())
    {
        return;
    }
    constexpr float FontSize   = 7.5f;
    constexpr float TrackingPx = 0.95f;
    std::string Upper = ToUpperAscii(RawLabel);

    float Width = MeasureTrackedCaptionWidth(Surface, FontSize, TrackingPx, Upper);
    if (Width > Box.Width && Upper.size() > 3u)
    {
        while (Upper.size() > 1u)
        {
            Upper.pop_back();
            const std::string Candidate = Upper + "..";
            Width = MeasureTrackedCaptionWidth(Surface, FontSize, TrackingPx, Candidate);
            if (Width <= Box.Width)
            {
                Upper = Candidate;
                break;
            }
        }
    }

    float       PenX = AlignLeft ? Box.X : (Box.X + std::max(0.0f, (Box.Width - Width) * 0.5f));
    const float PenY = Box.Y + 0.5f;

    Surface.PushClip(Box);
    char Buf[8]{};
    for (std::size_t I = 0u; I < Upper.size();)
    {
        const unsigned char Lead = static_cast<unsigned char>(Upper[I]);
        std::size_t Step = 1u;
        if ((Lead & 0xE0u) == 0xC0u) Step = 2u;
        else if ((Lead & 0xF0u) == 0xE0u) Step = 3u;
        else if ((Lead & 0xF8u) == 0xF0u) Step = 4u;
        Step = std::min(Step, Upper.size() - I);
        for (std::size_t K = 0u; K < Step && K < 7u; ++K) Buf[K] = Upper[I + K];
        Buf[Step] = '\0';
        WorkspaceAppearance::ConstructWeightedText(Surface, FontWeightClass::Regular, { PenX, PenY }, FontSize, Ink, Buf);
        PenX += WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, FontSize, Buf) + TrackingPx;
        I += Step;
    }
    Surface.PopClip();
}

[[nodiscard]] float MeasureKeycapWidth(PixelSpace& Surface, std::string_view KeyText) noexcept
{
    if (KeyText.empty())
    {
        return 0.0f;
    }
    return WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 9.0f, KeyText) + 10.0f;
}

float ConstructKeycap(PixelSpace& Surface, Point2D Origin, std::string_view KeyText) noexcept
{
    if (KeyText.empty())
    {
        return 0.0f;
    }
    const ToolDeckThemePalette Pal = ResolveToolDeckPalette();
    const float       CapW = MeasureKeycapWidth(Surface, KeyText);
    const Rectangle2D CapRect{ Origin.X, Origin.Y, CapW, 15.0f };
    Surface.FillRectangle(CapRect, Pal.KeycapBg, 5.0f);
    Surface.StrokeRectangle(CapRect, Pal.BorderHairline, 5.0f, 1.0f);
    WorkspaceAppearance::ConstructWeightedText(
        Surface,
        FontWeightClass::Regular,
        { CapRect.X + 5.0f, CapRect.Y + 2.5f },
        9.0f,
        Pal.ToolIdleInk,
        KeyText);
    return CapW;
}

void ConstructToggleSwitchPill(PixelSpace& Surface, Point2D TopLeft, bool Enabled) noexcept
{
    const ToolDeckThemePalette Pal = ResolveToolDeckPalette();
    const Rectangle2D Track{ TopLeft.X, TopLeft.Y, 24.0f, 14.0f };
    Surface.FillRectangle(Track, Enabled ? kAccentBlue : (Pal.Light ? ColorRgba{ 203u, 213u, 225u, 255u } : ColorRgba{ 51u, 51u, 51u, 255u }), 7.0f);
    const float KnobCenterX = Enabled ? (Track.X + 17.0f) : (Track.X + 7.0f);
    Surface.FillCircle(
        { KnobCenterX, Track.Y + 7.0f },
        5.0f,
        Enabled ? ColorRgba{ 255u, 255u, 255u, 255u } : (Pal.Light ? ColorRgba{ 255u, 255u, 255u, 255u } : ColorRgba{ 221u, 221u, 221u, 255u }));
}

void ConstructCornerFoldNotch(PixelSpace& Surface, Rectangle2D ToolBtn, ColorRgba TriangleInk) noexcept
{
    const Point2D Tri[3] = {
        { ToolBtn.Right() - 8.0f, ToolBtn.Bottom() - 3.0f },
        { ToolBtn.Right() - 3.0f, ToolBtn.Bottom() - 8.0f },
        { ToolBtn.Right() - 3.0f, ToolBtn.Bottom() - 3.0f },
    };
    Surface.FillPolygon(Tri, TriangleInk);
}

//------------------------------------------------------------------------------------------------------------------------
//                                        ICON SVG REPOSITORY & BUILT-IN DECKS
//------------------------------------------------------------------------------------------------------------------------

constexpr std::array<std::string_view, static_cast<std::size_t>(ToolDeckSymbol::Count)> kSymbolSvgPaths = {{
    "M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2", // Activity
    "M6 5H8A2 2 0 0 1 10 7V17A2 2 0 0 1 8 19H6A2 2 0 0 1 4 17V7A2 2 0 0 1 6 5ZM16 7H18A2 2 0 0 1 20 9V15A2 2 0 0 1 18 17H16A2 2 0 0 1 14 15V9A2 2 0 0 1 16 7ZM17 22v-5M17 7V2M7 22v-3M7 5V2", // AlignHorizontalDistributeCenter
    "M5 5H7A2 2 0 0 1 9 7V17A2 2 0 0 1 7 19H5A2 2 0 0 1 3 17V7A2 2 0 0 1 5 5ZM17 7H19A2 2 0 0 1 21 9V15A2 2 0 0 1 19 17H17A2 2 0 0 1 15 15V9A2 2 0 0 1 17 7ZM3 2v20M21 2v20", // AlignHorizontalSpaceBetween
    "M7 16H17A2 2 0 0 1 19 18V20A2 2 0 0 1 17 22H7A2 2 0 0 1 5 20V18A2 2 0 0 1 7 16ZM9 2H15A2 2 0 0 1 17 4V6A2 2 0 0 1 15 8H9A2 2 0 0 1 7 6V4A2 2 0 0 1 9 2ZM2 12h20", // AlignVerticalJustifyCenter
    "M12 22V8M5 12H2a10 10 0 0 0 20 0h-3M9 5A3 3 0 1 0 15 5A3 3 0 1 0 9 5Z", // Anchor
    "M12 5v14M19 12l-7 7-7-7", // ArrowDown
    "M12 17V3M6 11l6 6 6-6M19 21H5", // ArrowDownToLine
    "M3 16l4 4 4-4M7 20V4M21 8l-4-4-4 4M17 4v16", // ArrowDownUp
    "M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4", // ArrowLeftRight
    "M5 12h14M12 5l7 7-7 7", // ArrowRight
    "M5 12l7-7 7 7M12 19V5", // ArrowUp
    "M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3", // AudioLines
    "M2 13a2 2 0 0 0 2-2V7a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0V4a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0v-4a2 2 0 0 1 2-2", // AudioWaveform
    "M4 4v16h16M4 20l7-7", // Axis3d
    "M2 9A7 7 0 1 0 16 9A7 7 0 1 0 2 9ZM8 15A7 7 0 1 0 22 15A7 7 0 1 0 8 15Z", // Blend
    "M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z", // Bookmark
    "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16ZM3.3 7l8.7 5 8.7-5M12 22V12", // Box
    "M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3-4.03 2.42ZM7 16.5l-4.74-2.85M7 16.5l5-3M7 16.5v5.17M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5l-5 3ZM17 16.5l-5-3M17 16.5l4.74-2.85M17 16.5v5.17M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0l-3 1.8ZM12 8 7.26 5.15M12 8l4.74-2.85M12 13.5V8", // Boxes
    "M5 3H19A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3ZM12 9v6M16 15v6M16 3v6M3 15h18M3 9h18M8 15v6M8 3v6", // BrickWall
    "M9.06 11.9l8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z", // Brush
    "M17 21v-2a1 1 0 0 1-1-1v-1a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1M19 15V6.5a1 1 0 0 0-7 0v11a1 1 0 0 1-7 0V9M21 21v-2h-4M3 5h4V3M7 5a1 1 0 0 1 1 1v1a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1V3", // Cable
    "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3zM9 13A3 3 0 1 0 15 13A3 3 0 1 0 9 13Z", // Camera
    "M3 3v16a2 2 0 0 0 2 2h16M18 17V9M13 17V5M8 17v-3", // ChartColumn
    "M6 9l6 6 6-6", // ChevronDown
    "M18 15l-6-6-6 6", // ChevronUp
    "M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12Z", // Circle
    "M10.1 2.182a10 10 0 0 1 3.8 0M13.9 21.818a10 10 0 0 1-3.8 0M17.609 3.721a10 10 0 0 1 2.69 2.7M2.182 13.9a10 10 0 0 1 0-3.8M20.279 17.609a10 10 0 0 1-2.7 2.69M21.818 10.1a10 10 0 0 1 0 3.8M3.721 6.391a10 10 0 0 1 2.7-2.69M6.391 20.279a10 10 0 0 1-2.69-2.7", // CircleDashed
    "M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12ZM11 12A1 1 0 1 0 13 12A1 1 0 1 0 11 12Z", // CircleDot
    "M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12ZM8 12h8", // CircleMinus
    "M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12ZM8 12h8M12 8v8", // CirclePlus
    "M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z", // Cloud
    "M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242M16 17H7M17 21H9", // CloudFog
    "M18 16l4-4-4-4M6 8l-4 4 4 4M14.5 4l-5 16", // Code2
    "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM12 2v2M12 22v-2M17 20.66l-1-1.73M11 10.27 7 3.34M20.66 17l-1.73-1M3.34 7l1.73 1M14 12h8M2 12h2M20.66 7l-1.73 1M3.34 17l1.73-1M17 3.34l-1 1.73M11 13.73l-4 6.93", // Cog
    "M5 3H19A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3ZM12 3v18", // Columns2
    "M16.24 7.76l-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265zM2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12Z", // Compass
    "M20.9 18.55l-8-15.98a1 1 0 0 0-1.8 0l-8 15.98M3 19A9 3 0 1 0 21 19A9 3 0 1 0 3 19Z", // Cone
    "M22 7.7c0-.6-.4-1.2-.8-1.5l-6.3-3.9a1.72 1.72 0 0 0-1.7 0l-10.3 6c-.5.2-.9.8-.9 1.4v6.6c0 .5.4 1.2.8 1.5l6.3 3.9a1.72 1.72 0 0 0 1.7 0l10.3-6c.5-.3.9-1 .9-1.5ZM10 21.9V14L2.1 9.1M10 14l11.9-6.9M14 19.8v-8.1M18 17.5V9.4", // Container
    "M10 8H20A2 2 0 0 1 22 10V20A2 2 0 0 1 20 22H10A2 2 0 0 1 8 20V10A2 2 0 0 1 10 8ZM4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2", // Copy
    "M15 12L15 18M12 15L18 15M10 8H20A2 2 0 0 1 22 10V20A2 2 0 0 1 20 22H10A2 2 0 0 1 8 20V10A2 2 0 0 1 10 8ZM4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2", // CopyPlus
    "M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12ZM22 12L18 12M6 12L2 12M12 6L12 2M12 22L12 18", // Crosshair
    "M3 5A9 3 0 1 0 21 5A9 3 0 1 0 3 5ZM3 5v14a9 3 0 0 0 18 0V5", // Cylinder
    "M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41l-7.59-7.59a2.41 2.41 0 0 0-3.41 0Z", // Diamond
    "M4 10H12A2 2 0 0 1 14 12V20A2 2 0 0 1 12 22H4A2 2 0 0 1 2 20V12A2 2 0 0 1 4 10ZM17.92 14l3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6M6 18h.01M10 14h.01M15 6h.01M18 9h.01", // Dices
    "M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12ZM10 12A2 2 0 1 0 14 12A2 2 0 1 0 10 12Z", // Disc
    "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10L12 15L17 10M12 15L12 3", // Download
    "M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z", // Droplet
    "M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05zM12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97", // Droplets
    "M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4", // Ear
    "M21.54 15H17a2 2 0 0 0-2 2v4.54M7 3.34V5a3 3 0 0 0 3 3a2 2 0 0 1 2 2c0 1.1.9 2 2 2a2 2 0 0 0 2-2c0-1.1.9-2 2-2h3.17M11 21.95V18a2 2 0 0 0-2-2a2 2 0 0 1-2-2v-1a2 2 0 0 0-2-2H2.05M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12Z", // Earth
    "M11 12A1 1 0 1 0 13 12A1 1 0 1 0 11 12ZM18 12A1 1 0 1 0 20 12A1 1 0 1 0 18 12ZM4 12A1 1 0 1 0 6 12A1 1 0 1 0 4 12Z", // Ellipsis
    "M5 9L19 9M5 15L19 15", // Equal
    "M7 21l-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21M22 21H7M5 11l9 9", // Eraser
    "M21 21l-6-6m6 6v-4.8m0 4.8h-4.8M3 16.2V21m0 0h4.8M3 21l6-6M21 7.8V3m0 0h-4.8M21 3l-6 6M3 7.8V3m0 0h4.8M3 3l6 6", // Expand
    "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0M9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12Z", // Eye
    "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49M14.084 14.158a3 3 0 0 1-4.242-4.242M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143M2 2l20 20", // EyeOff
    "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4M8 12A2 2 0 1 0 12 12A2 2 0 1 0 8 12ZM20 17l-1.296-1.296a2.41 2.41 0 0 0-3.408 0L9 22", // FileImage
    "M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4M14 13.12c0 2.38 0 6.38-1 8.88M17.29 21.02c.12-.6.43-2.3.5-3.02M2 12a10 10 0 0 1 18-6M2 16h.01M21.8 16c.2-2 .131-5.354 0-6M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2M8.65 22c.21-.66.45-1.32.57-2M9 6.8a6 6 0 0 1 9 5.2v2", // Fingerprint
    "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z", // Flame
    "M8 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h3M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3M12 20v2M12 14v2M12 8v2M12 2v2", // FlipHorizontal
    "M3 7l5 5-5 5V7M21 7l-5 5 5 5V7M12 20v2M12 14v2M12 8v2M12 2v2", // FlipHorizontal2
    "M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1M10 8A2 2 0 1 0 14 8A2 2 0 1 0 10 8ZM12 10v12M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5ZM12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5Z", // Flower2
    "M9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12ZM3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2", // Focus
    "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z", // Folder
    "M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0ZM20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0ZM16 17h4M4 13h4", // Footprints
    "M12 14l4-4M3.34 19a10 10 0 1 1 17.32 0", // Gauge
    "M6 3h12l4 6-10 13L2 9ZM11 3 8 9l4 13 4-13-3-6M2 9h20", // Gem
    "M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12ZM12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20", // Globe
    "M12 3v18M3 12h18M5 3H19A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3Z", // Grid2x2
    "M11 5A1 1 0 1 0 13 5A1 1 0 1 0 11 5ZM18 5A1 1 0 1 0 20 5A1 1 0 1 0 18 5ZM4 5A1 1 0 1 0 6 5A1 1 0 1 0 4 5ZM11 12A1 1 0 1 0 13 12A1 1 0 1 0 11 12ZM18 12A1 1 0 1 0 20 12A1 1 0 1 0 18 12ZM4 12A1 1 0 1 0 6 12A1 1 0 1 0 4 12ZM11 19A1 1 0 1 0 13 19A1 1 0 1 0 11 19ZM18 19A1 1 0 1 0 20 19A1 1 0 1 0 18 19ZM4 19A1 1 0 1 0 6 19A1 1 0 1 0 4 19Z", // Grip
    "M3 7V5c0-1.1.9-2 2-2h2M17 3h2c1.1 0 2 .9 2 2v2M21 17v2c0 1.1-.9 2-2 2h-2M7 21H5c-1.1 0-2-.9-2-2v-2M8 7H13A1 1 0 0 1 14 8V11A1 1 0 0 1 13 12H8A1 1 0 0 1 7 11V8A1 1 0 0 1 8 7ZM11 12H16A1 1 0 0 1 17 13V16A1 1 0 0 1 16 17H11A1 1 0 0 1 10 16V13A1 1 0 0 1 11 12Z", // Group
    "M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15", // Hand
    "M22 12L2 12M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11zM6 16L6.01 16M10 16L10.01 16", // HardDrive
    "M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3", // Headphones
    "M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z", // Hexagon
    "M5 3H19A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3ZM7 9A2 2 0 1 0 11 9A2 2 0 1 0 7 9ZM21 15l-3.086-3.086a2 2 0 0 0-2.828 0L6 21", // Image
    "M12 12c-2-2.67-4-4-6-4a4 4 0 1 0 0 8c2 0 4-1.33 6-4Zm0 0c2 2.67 4 4 6 4a4 4 0 0 0 0-8c-2 0-4 1.33-6 4Z", // InfinityLoop
    "M4 10c0-4.4 3.6-8 8-8s8 3.6 8 8-3.6 8-8 8H4M8 22L4 18L8 14", // IterationCw
    "M7 22a5 5 0 0 1-2-4M3.3 14A6.8 6.8 0 0 1 2 10c0-4.4 4.5-8 10-8s10 3.6 10 8-4.5 8-10 8a12 12 0 0 1-5-1M5 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", // Lasso
    "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83zM2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17", // Layers
    "M4 3H9A1 1 0 0 1 10 4V9A1 1 0 0 1 9 10H4A1 1 0 0 1 3 9V4A1 1 0 0 1 4 3ZM15 3H20A1 1 0 0 1 21 4V9A1 1 0 0 1 20 10H15A1 1 0 0 1 14 9V4A1 1 0 0 1 15 3ZM15 14H20A1 1 0 0 1 21 15V20A1 1 0 0 1 20 21H15A1 1 0 0 1 14 20V15A1 1 0 0 1 15 14ZM4 14H9A1 1 0 0 1 10 15V20A1 1 0 0 1 9 21H4A1 1 0 0 1 3 20V15A1 1 0 0 1 4 14Z", // LayoutGrid
    "M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10ZM2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12", // Leaf
    "M16 6l4 14M12 6v14M8 8v12M4 4v16", // Library
    "M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4", // Lightbulb
    "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71", // Link
    "M10 12h11M10 18h11M10 6h11M4 10h2M4 6h1v4M6 18H4c0-1 2-2 2-3s-1-1.5-2-1", // ListOrdered
    "M5 11H19A2 2 0 0 1 21 13V20A2 2 0 0 1 19 22H5A2 2 0 0 1 3 20V13A2 2 0 0 1 5 11ZM7 11V7a5 5 0 0 1 10 0v4", // Lock
    "M6 15l-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15M5 8l4 4M12 15l4 4", // Magnet
    "M15 3L21 3L21 9M9 21L3 21L3 15M21 3L14 10M3 21L10 14", // Maximize2
    "M8 6l4-4 4 4M12 2v10.3a4 4 0 0 1-1.172 2.872L4 22M20 22l-5-5", // Merge
    "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z", // MessageSquare
    "M5 12h14", // Minus
    "M8 3l4 8 5-5 5 15H2L8 3z", // Mountain
    "M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z", // MousePointer2
    "M14 4.1 12 6M5.1 8l-2.9-.8M6 12l-1.9 2M7.2 2.2 8 5.1M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z", // MousePointerClick
    "M12 2v20M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M5 9l-3 3 3 3M9 5l3-3 3 3", // Move
    "M5 3v16h16M5 19l6-6M2 6l3-3 3 3M18 16l3 3-3 3", // Move3d
    "M11 19H5v-6M13 5h6v6M19 5 5 19", // MoveDiagonal
    "M18 8l4 4-4 4M2 12h20M6 8l-4 4 4 4", // MoveHorizontal
    "M13 5H19V11M19 5L5 19", // MoveUpRight
    "M3 11L22 2L13 21L11 13L3 11Z", // Navigation
    "M17 16H21A1 1 0 0 1 22 17V21A1 1 0 0 1 21 22H17A1 1 0 0 1 16 21V17A1 1 0 0 1 17 16ZM3 16H7A1 1 0 0 1 8 17V21A1 1 0 0 1 7 22H3A1 1 0 0 1 2 21V17A1 1 0 0 1 3 16ZM10 2H14A1 1 0 0 1 15 3V7A1 1 0 0 1 14 8H10A1 1 0 0 1 9 7V3A1 1 0 0 1 10 2ZM5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M12 12V8", // Network
    "M15 9l-6 6M2.586 16.726A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2h6.624a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586zM9 9l6 6", // OctagonX
    "M9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12ZM17 5A2 2 0 1 0 21 5A2 2 0 1 0 17 5ZM3 19A2 2 0 1 0 7 19A2 2 0 1 0 3 19ZM10.4 21.9a10 10 0 0 0 9.941-15.416M13.5 2.1a10 10 0 0 0-9.841 15.416", // Orbit
    "M19 11l-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11ZM5 2l5 5M2 13h15M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z", // PaintBucket
    "M14.622 17.897l-10.68-2.913M18.376 2.622a1 1 0 1 1 3.002 3.002L17.36 9.643a.5.5 0 0 0 0 .707l.944.944a2.41 2.41 0 0 1 0 3.408l-.944.944a.5.5 0 0 1-.707 0L8.354 7.348a.5.5 0 0 1 0-.707l.944-.944a2.41 2.41 0 0 1 3.408 0l.944.944a.5.5 0 0 0 .707 0zM9 8c-1.804 2.71-3.97 3.46-6.583 3.948a.507.507 0 0 0-.302.819l7.32 8.883a1 1 0 0 0 1.185.204C12.735 20.405 16 16.792 16 15", // Paintbrush
    "M12 20h9M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z", // PenLine
    "M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414zM18 13l-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18M2.3 2.3l7.286 7.286M9 11A2 2 0 1 0 13 11A2 2 0 1 0 9 11Z", // PenTool
    "M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z", // Pin
    "M12 17v5M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89M2 2l20 20M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11", // PinOff
    "M2 22l1-1h3l9-9M3 21v-3l9-9M15 6l3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z", // Pipette
    "M6 3L20 12L6 21L6 3Z", // Play
    "M5 12h14M12 5v14", // Plus
    "M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z", // Puzzle
    "M19.07 4.93A10 10 0 0 0 6.99 3.34M4 6h.01M2.29 9.62A10 10 0 1 0 21.31 8.35M16.24 7.76A6 6 0 1 0 8.23 16.67M12 18h.01M17.99 11.66A6 6 0 0 1 15.77 16.67M10 12A2 2 0 1 0 14 12A2 2 0 1 0 10 12ZM13.41 10.59l5.66-5.66", // Radar
    "M4.9 19.1C1 15.2 1 8.8 4.9 4.9M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5M10 12A2 2 0 1 0 14 12A2 2 0 1 0 10 12ZM16.2 7.8c2.3 2.3 2.3 6.1 0 8.5M19.1 4.9C23 8.8 23 15.1 19.1 19", // Radio
    "M4 6H20A2 2 0 0 1 22 8V16A2 2 0 0 1 20 18H4A2 2 0 0 1 2 16V8A2 2 0 0 1 4 6Z", // RectangleHorizontal
    "M8 2H16A2 2 0 0 1 18 4V20A2 2 0 0 1 16 22H8A2 2 0 0 1 6 20V4A2 2 0 0 1 8 2Z", // RectangleVertical
    "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5", // RefreshCw
    "M17 2l4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3", // Repeat
    "M16.466 7.5C15.643 4.237 13.952 2 12 2 9.239 2 7 6.477 7 12s2.239 10 5 10c.342 0 .677-.069 1-.2M15.194 13.707l3.814 1.86-1.86 3.814M19 15.57c-1.804.885-4.274 1.43-7 1.43-5.523 0-10-2.239-10-5s4.477-5 10-5c4.838 0 8.873 1.718 9.8 4", // Rotate3d
    "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5", // RotateCcw
    "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5", // RotateCw
    "M12 5H6a2 2 0 0 0-2 2v3M9 8l3-3-3-3M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2", // RotateCwSquare
    "M3 19A3 3 0 1 0 9 19A3 3 0 1 0 3 19ZM9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15M15 5A3 3 0 1 0 21 5A3 3 0 1 0 15 5Z", // Route
    "M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0ZM14.5 12.5l2-2M11.5 9.5l2-2M8.5 6.5l2-2M17.5 15.5l2-2", // Ruler
    "M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7M7 3v4a1 1 0 0 0 1 1h7", // Save
    "M5 7v11a1 1 0 0 0 1 1h11M5.293 18.707 11 13M17 19A2 2 0 1 0 21 19A2 2 0 1 0 17 19ZM3 5A2 2 0 1 0 7 5A2 2 0 1 0 3 5Z", // Scale3d
    "M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M14 15H9v-5M16 3h5v5M21 3 9 15", // Scaling
    "M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2", // Scan
    "M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10", // ScanLine
    "M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12ZM16 16l-1.9-1.9", // ScanSearch
    "M3 6A3 3 0 1 0 9 6A3 3 0 1 0 3 6ZM8.12 8.12 12 12M20 4 8.12 15.88M3 18A3 3 0 1 0 9 18A3 3 0 1 0 3 18ZM14.8 14.8 20 20", // Scissors
    "M3 11A8 8 0 1 0 19 11A8 8 0 1 0 3 11ZM21 21l-4.3-4.3", // Search
    "M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1ZM4 14H9A1 1 0 0 1 10 15V20A1 1 0 0 1 9 21H4A1 1 0 0 1 3 20V15A1 1 0 0 1 4 14ZM14 17.5A3.5 3.5 0 1 0 21 17.5A3.5 3.5 0 1 0 14 17.5Z", // Shapes
    "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z", // Shield
    "M12 22v-7l-2-2M17 8v.8A6 6 0 0 1 13.8 20H10A6.5 6.5 0 0 1 7 8a5 5 0 0 1 10 0ZM14 14l-2 2", // Shrub
    "M22 2 2 22", // Slash
    "M21 4L14 4M10 4L3 4M21 12L12 12M8 12L3 12M21 20L16 20M12 20L3 20M14 2L14 6M8 10L8 14M16 18L16 22", // SlidersHorizontal
    "M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0zM20 3v4M22 5h-4M4 17v2M5 18H3", // Sparkles
    "M6 2H18A2 2 0 0 1 20 4V20A2 2 0 0 1 18 22H6A2 2 0 0 1 4 20V4A2 2 0 0 1 6 2ZM12 6h.01M8 14A4 4 0 1 0 16 14A4 4 0 1 0 8 14ZM12 14h.01", // Speaker
    "M17 5A2 2 0 1 0 21 5A2 2 0 1 0 17 5ZM3 19A2 2 0 1 0 7 19A2 2 0 1 0 3 19ZM5 17A12 12 0 0 1 17 5", // Spline
    "M16 3h5v5M8 3H3v5M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3M15 9l6-6", // Split
    "M3 3h.01M7 5h.01M11 7h.01M3 7h.01M7 9h.01M3 11h.01M15 5H19V9H15ZM19 9l2 2v10c0 .6-.4 1-1 1h-6c-.6 0-1-.4-1-1V11l2-2M13 14l8-2M13 19l8-2", // SprayCan
    "M7 20h10M10 20c5.5-2.5.8-6.4 3-10M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8zM14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z", // Sprout
    "M5 3H19A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3Z", // Square
    "M5 3a2 2 0 0 0-2 2M19 3a2 2 0 0 1 2 2M21 19a2 2 0 0 1-2 2M5 21a2 2 0 0 1-2-2M9 3h1M9 21h1M14 3h1M14 21h1M3 9v1M21 9v1M3 14v1M21 14v1", // SquareDashed
    "M12.034 12.681a.498.498 0 0 1 .647-.647l9 3.5a.5.5 0 0 1-.033.943l-3.444 1.068a1 1 0 0 0-.66.66l-1.067 3.443a.5.5 0 0 1-.943.033zM5 3a2 2 0 0 0-2 2M19 3a2 2 0 0 1 2 2M5 21a2 2 0 0 1-2-2M9 3h1M9 21h2M14 3h1M3 9v1M21 9v2M3 14v1", // SquareDashedMousePointer
    "M5 3H19A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3ZM8 12h8", // SquareMinus
    "M5 3H19A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3ZM8 12h8M12 8v8", // SquarePlus
    "M5 22h14M19.27 13.73A2.5 2.5 0 0 0 17.5 13h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1.5c0-.66-.26-1.3-.73-1.77ZM14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-3-3c-1.66 0-3 1-3 3s1 2 1 3.5V13", // Stamp
    "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z", // Star
    "M6 4L6 20M10 4L20 12L10 20Z", // StepForward
    "M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3ZM14 3v4a2 2 0 0 0 2 2h4M8 13h.01M16 13h.01M10 16s.8 1 2 1c1.3 0 2-1 2-1", // Sticker
    "M8 12A4 4 0 1 0 16 12A4 4 0 1 0 8 12ZM12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41", // Sun
    "M12 2v8M4.93 10.93l1.41 1.41M2 18h2M20 18h2M19.07 10.93l-1.41 1.41M22 22H2M8 6l4-4 4 4M16 18a4 4 0 0 0-8 0", // Sunrise
    "M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12ZM6 12A6 6 0 1 0 18 12A6 6 0 1 0 6 12ZM10 12A2 2 0 1 0 14 12A2 2 0 1 0 10 12Z", // Target
    "M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z", // Thermometer
    "M21 4H3M18 8H6M19 12H9M16 16h-6M11 20H9", // Tornado
    "M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2M10 11L10 17M14 11L14 17", // Trash2
    "M22 17L13.5 8.5L8.5 13.5L2 7M16 17L22 17L22 11", // TrendingDown
    "M22 7L13.5 15.5L8.5 10.5L2 17M16 7L22 7L22 13", // TrendingUp
    "M13.73 4a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z", // Triangle
    "M22 18a2 2 0 0 1-2 2H3c-1.1 0-1.3-.6-.4-1.3L20.4 4.3c.9-.7 1.6-.4 1.6.7Z", // TriangleRight
    "M4 7L4 4L20 4L20 7M9 20L15 20M12 4L12 20", // Type
    "M22 12a10.06 10.06 1 0 0-20 0ZM12 12v8a2 2 0 0 0 4 0M12 2v1", // Umbrella
    "M18.84 12.25l1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71M5.17 11.75l-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71M8 2L8 5M2 8L5 8M16 19L16 22M19 16L22 16", // Unlink
    "M16 13l5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5M4 6H14A2 2 0 0 1 16 8V16A2 2 0 0 1 14 18H4A2 2 0 0 1 2 16V8A2 2 0 0 1 4 6Z", // Video
    "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298zM22 9L16 15M16 9L22 15", // VolumeX
    "M21.64 3.64l-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72M14 7l3 3M5 6v4M19 14v4M10 2v2M7 8H3M21 16h-4M11 3H9", // WandSparkles
    "M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1", // Waves
    "M9.5 4.5A2.5 2.5 0 1 0 14.5 4.5A2.5 2.5 0 1 0 9.5 4.5ZM10.2 6.3l-3.9 3.9M2 12A2.5 2.5 0 1 0 7 12A2.5 2.5 0 1 0 2 12ZM7 12h10M17 12A2.5 2.5 0 1 0 22 12A2.5 2.5 0 1 0 17 12ZM13.8 17.7l3.9-3.9M9.5 19.5A2.5 2.5 0 1 0 14.5 19.5A2.5 2.5 0 1 0 9.5 19.5Z", // Waypoints
    "M9 5A3 3 0 1 0 15 5A3 3 0 1 0 9 5ZM6.5 8a2 2 0 0 0-1.905 1.46L2.1 18.5A2 2 0 0 0 4 21h16a2 2 0 0 0 1.925-2.54L19.4 9.5A2 2 0 0 0 17.48 8Z", // Weight
    "M12.8 19.6A2 2 0 1 0 14 16H2M17.5 8a2.5 2.5 0 1 1 2 4H2M9.8 4.4A2 2 0 1 1 11 8H2", // Wind
    "M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z", // Zap
}};

void PopulateBuiltInToolDeck(std::vector<ToolDeckShelfSpec>& OutShelves, std::vector<ToolDeckWorkspaceSpec>& OutWorkspaces)
{
    OutShelves = {
        { "Essentials", "Essentials" },
        { "Surface", "Surface" },
        { "Simulation", "Simulation" },
        { "World", "World" },
        { "Optimise", "Optimise" },
        { "Plugins", "Plugins" },
    };

    auto MkTool = [](const char* Label, ToolDeckSymbol Sym, const char* Hint, const char* Shortcut, ToolDeckItemMode Mode, bool DefaultOn) -> ToolDeckToolSpec
    {
        return ToolDeckToolSpec{ MakeToolDeckSlug(Label), Label, Sym, Hint, Shortcut, Mode, DefaultOn };
    };

    OutWorkspaces.clear();
    OutWorkspaces.reserve(17u);

    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Scene";
        Ws.Label      = "Scene";
        Ws.Symbol     = ToolDeckSymbol::Box;
        Ws.Shelf      = "Essentials";
        Ws.Note       = "Place, move and arrange the level";
        Ws.Plugin     = false;
        Ws.DebugViews = { "Lit", "Unlit", "Wireframe", "Normals", "Lighting only", "Light complexity", "Overdraw" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "select", "Select", 1, {
                MkTool("Select", ToolDeckSymbol::MousePointer2, "Click to select", "Q", ToolDeckItemMode::Tool, false),
                MkTool("Box select", ToolDeckSymbol::SquareDashedMousePointer, "Drag a box around objects", "", ToolDeckItemMode::Tool, false),
                MkTool("Lasso", ToolDeckSymbol::Lasso, "Drag a free loop around objects", "", ToolDeckItemMode::Tool, false),
                MkTool("Paint select", ToolDeckSymbol::Paintbrush, "Brush over objects to add them", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "transform", "Transform", 1, {
                MkTool("Move", ToolDeckSymbol::Move, "Drag the arrows to move", "W", ToolDeckItemMode::Tool, false),
                MkTool("Rotate", ToolDeckSymbol::Rotate3d, "Drag the rings to rotate", "E", ToolDeckItemMode::Tool, false),
                MkTool("Scale", ToolDeckSymbol::Scale3d, "Drag the handles to scale", "R", ToolDeckItemMode::Tool, false),
                MkTool("Universal", ToolDeckSymbol::Move3d, "Move, rotate and scale in one gizmo", "T", ToolDeckItemMode::Tool, false),
                MkTool("Pivot", ToolDeckSymbol::Crosshair, "Drag the pivot without moving the selection", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "snap", "Snap", 2, {
                MkTool("Grid snap", ToolDeckSymbol::Magnet, "Snap to the grid while moving", "", ToolDeckItemMode::Toggle, true),
                MkTool("Surface snap", ToolDeckSymbol::ArrowDownToLine, "Drop objects onto the surface below", "", ToolDeckItemMode::Toggle, false),
                MkTool("Align", ToolDeckSymbol::AlignHorizontalDistributeCenter, "Line the selection up", "", ToolDeckItemMode::Command, false),
                MkTool("World space", ToolDeckSymbol::Globe, "Gizmo follows world axes instead of local", "", ToolDeckItemMode::Toggle, false),
            } },
            ToolDeckGroupSpec{ "create", "Create", 3, {
                MkTool("Primitive", ToolDeckSymbol::Box, "Click to place a cube, sphere or cylinder", "", ToolDeckItemMode::Tool, false),
                MkTool("Light", ToolDeckSymbol::Lightbulb, "Click to place a light", "", ToolDeckItemMode::Tool, false),
                MkTool("Camera", ToolDeckSymbol::Video, "Place a camera at the current view", "", ToolDeckItemMode::Tool, false),
                MkTool("Decal", ToolDeckSymbol::Sticker, "Project a decal onto a surface", "", ToolDeckItemMode::Tool, false),
                MkTool("Volume", ToolDeckSymbol::Container, "Drag out a trigger or fog volume", "", ToolDeckItemMode::Tool, false),
                MkTool("Instance", ToolDeckSymbol::Copy, "Place copies that share one source", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "measure", "Measure", 4, {
                MkTool("Ruler", ToolDeckSymbol::Ruler, "Click two points to measure a distance", "", ToolDeckItemMode::Tool, false),
                MkTool("Angle", ToolDeckSymbol::TriangleRight, "Click three points to measure an angle", "", ToolDeckItemMode::Tool, false),
                MkTool("Area", ToolDeckSymbol::SquareDashed, "Click around a region to measure its area", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "edit", "Edit", 3, {
                MkTool("Duplicate", ToolDeckSymbol::CopyPlus, "Duplicate the selection", "Ctrl+D", ToolDeckItemMode::Command, false),
                MkTool("Group", ToolDeckSymbol::Group, "Group the selection", "Ctrl+G", ToolDeckItemMode::Command, false),
                MkTool("Isolate", ToolDeckSymbol::Focus, "Show only the selection", "", ToolDeckItemMode::Toggle, false),
                MkTool("Hide", ToolDeckSymbol::EyeOff, "Hide the selection", "H", ToolDeckItemMode::Command, false),
                MkTool("Delete", ToolDeckSymbol::Trash2, "Delete the selection", "Del", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "navigate", "Navigate", 5, {
                MkTool("Focus selection", ToolDeckSymbol::ScanSearch, "Fit the view to the selection", "F", ToolDeckItemMode::Command, false),
                MkTool("Orbit", ToolDeckSymbol::Orbit, "Drag to orbit the view", "", ToolDeckItemMode::Tool, false),
                MkTool("Pan", ToolDeckSymbol::Hand, "Drag to pan the view", "", ToolDeckItemMode::Tool, false),
                MkTool("Fly", ToolDeckSymbol::Navigation, "Fly with WASD while holding the right button", "", ToolDeckItemMode::Tool, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "UV";
        Ws.Label      = "UV editor";
        Ws.Symbol     = ToolDeckSymbol::LayoutGrid;
        Ws.Shelf      = "Essentials";
        Ws.Note       = "Unwrap, cut seams, pack islands";
        Ws.Plugin     = false;
        Ws.DebugViews = { "Checker", "Islands", "Stretch · angle", "Stretch · area", "Texel density", "Overlaps" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "select", "Select", 1, {
                MkTool("Island", ToolDeckSymbol::MousePointer2, "Select whole islands", "Q", ToolDeckItemMode::Tool, false),
                MkTool("Face", ToolDeckSymbol::Square, "Select faces", "3", ToolDeckItemMode::Tool, false),
                MkTool("Edge", ToolDeckSymbol::Slash, "Select edges", "2", ToolDeckItemMode::Tool, false),
                MkTool("Vertex", ToolDeckSymbol::CircleDot, "Select vertices", "1", ToolDeckItemMode::Tool, false),
                MkTool("Loop", ToolDeckSymbol::IterationCw, "Select an edge loop", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "transform", "Transform", 1, {
                MkTool("Move", ToolDeckSymbol::Move, "Move islands", "W", ToolDeckItemMode::Tool, false),
                MkTool("Rotate", ToolDeckSymbol::RotateCw, "Rotate islands", "E", ToolDeckItemMode::Tool, false),
                MkTool("Scale", ToolDeckSymbol::Scale3d, "Scale islands", "R", ToolDeckItemMode::Tool, false),
                MkTool("Flip", ToolDeckSymbol::FlipHorizontal2, "Mirror the selected islands", "", ToolDeckItemMode::Command, false),
                MkTool("Turn 90°", ToolDeckSymbol::RotateCwSquare, "Quarter turn", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "unwrap", "Unwrap", 1, {
                MkTool("Auto unwrap", ToolDeckSymbol::WandSparkles, "Cut and unfold by angle", "U", ToolDeckItemMode::Command, false),
                MkTool("Planar", ToolDeckSymbol::RectangleHorizontal, "Project from one direction", "", ToolDeckItemMode::Command, false),
                MkTool("Box", ToolDeckSymbol::Box, "Project from six sides", "", ToolDeckItemMode::Command, false),
                MkTool("Cylinder", ToolDeckSymbol::Cylinder, "Wrap around an axis", "", ToolDeckItemMode::Command, false),
                MkTool("Sphere", ToolDeckSymbol::Earth, "Wrap around a centre", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "seams", "Seams", 2, {
                MkTool("Mark seam", ToolDeckSymbol::Scissors, "Click edges to cut there", "", ToolDeckItemMode::Tool, false),
                MkTool("Clear seam", ToolDeckSymbol::Eraser, "Click seams to remove them", "", ToolDeckItemMode::Tool, false),
                MkTool("Seams from islands", ToolDeckSymbol::Waypoints, "Turn island borders into seams", "", ToolDeckItemMode::Command, false),
                MkTool("Weld", ToolDeckSymbol::Merge, "Join two islands along an edge", "", ToolDeckItemMode::Command, false),
                MkTool("Split", ToolDeckSymbol::Split, "Split islands at the selection", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "layout", "Layout", 2, {
                MkTool("Pack", ToolDeckSymbol::LayoutGrid, "Pack all islands into the square", "P", ToolDeckItemMode::Command, false),
                MkTool("Align", ToolDeckSymbol::AlignVerticalJustifyCenter, "Line islands up", "", ToolDeckItemMode::Command, false),
                MkTool("Distribute", ToolDeckSymbol::AlignHorizontalSpaceBetween, "Space islands evenly", "", ToolDeckItemMode::Command, false),
                MkTool("Straighten", ToolDeckSymbol::MoveHorizontal, "Straighten an edge strip", "", ToolDeckItemMode::Command, false),
                MkTool("Stack similar", ToolDeckSymbol::Layers, "Lay identical islands on top of each other", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "texel", "Texel density", 3, {
                MkTool("Texel density", ToolDeckSymbol::Gauge, "Read pixels per metre on hover", "", ToolDeckItemMode::Tool, false),
                MkTool("Match density", ToolDeckSymbol::Equal, "Give the selection the same density", "", ToolDeckItemMode::Command, false),
                MkTool("Checker", ToolDeckSymbol::Grid2x2, "Show the checker on the surface", "", ToolDeckItemMode::Toggle, true),
                MkTool("Stretch", ToolDeckSymbol::Activity, "Tint stretched faces", "", ToolDeckItemMode::Toggle, false),
            } },
            ToolDeckGroupSpec{ "pin", "Pin & relax", 3, {
                MkTool("Pin", ToolDeckSymbol::Pin, "Pin vertices so relax keeps them", "", ToolDeckItemMode::Tool, false),
                MkTool("Unpin", ToolDeckSymbol::PinOff, "Release pinned vertices", "", ToolDeckItemMode::Tool, false),
                MkTool("Relax", ToolDeckSymbol::Waves, "Even out stretch around the pins", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "view", "View", 2, {
                MkTool("Split view", ToolDeckSymbol::Columns2, "Show 3D surface and 2D UV sheet side by side", "", ToolDeckItemMode::Command, false),
                MkTool("2D sheet", ToolDeckSymbol::LayoutGrid, "Expand the 2D UV tile sheet", "", ToolDeckItemMode::Command, false),
                MkTool("3D surface", ToolDeckSymbol::Box, "Expand the 3D surface viewport", "", ToolDeckItemMode::Command, false),
                MkTool("Show seams", ToolDeckSymbol::Scissors, "Show seam borders on the UV sheet", "", ToolDeckItemMode::Toggle, true),
                MkTool("Wireframe", ToolDeckSymbol::Hexagon, "Overlay 3D surface wireframe", "", ToolDeckItemMode::Toggle, false),
                MkTool("Undo", ToolDeckSymbol::RotateCcw, "Undo last UV operation", "Ctrl+Z", ToolDeckItemMode::Command, false),
                MkTool("Redo", ToolDeckSymbol::RotateCw, "Redo UV operation", "Ctrl+Y", ToolDeckItemMode::Command, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Material";
        Ws.Label      = "Material";
        Ws.Symbol     = ToolDeckSymbol::Droplet;
        Ws.Shelf      = "Essentials";
        Ws.Note       = "Assign materials and edit them";
        Ws.Plugin     = false;
        Ws.DebugViews = { "Final", "Albedo", "Roughness", "Metallic", "Normals", "Glow", "UV checker" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "assign", "Assign", 1, {
                MkTool("Assign", ToolDeckSymbol::MousePointerClick, "Click objects to give them the material", "A", ToolDeckItemMode::Tool, false),
                MkTool("Pick", ToolDeckSymbol::Pipette, "Pick a material from the scene", "I", ToolDeckItemMode::Tool, false),
                MkTool("Assign to faces", ToolDeckSymbol::Square, "Give selected faces their own material", "", ToolDeckItemMode::Tool, false),
                MkTool("Swap", ToolDeckSymbol::ArrowLeftRight, "Replace one material everywhere", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "channels", "Channels", 1, {
                MkTool("Albedo", ToolDeckSymbol::Droplet, "Edit the albedo", "", ToolDeckItemMode::Tool, false),
                MkTool("Roughness", ToolDeckSymbol::CircleDashed, "Edit roughness", "", ToolDeckItemMode::Tool, false),
                MkTool("Metallic", ToolDeckSymbol::Gem, "Edit metallic", "", ToolDeckItemMode::Tool, false),
                MkTool("Normals", ToolDeckSymbol::Waves, "Edit the normal detail", "", ToolDeckItemMode::Tool, false),
                MkTool("Glow", ToolDeckSymbol::Sun, "Edit the glow", "", ToolDeckItemMode::Tool, false),
                MkTool("Opacity", ToolDeckSymbol::Blend, "Edit opacity", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "layers", "Layers", 2, {
                MkTool("Add layer", ToolDeckSymbol::Layers, "Stack a new material layer", "", ToolDeckItemMode::Command, false),
                MkTool("Mask layer", ToolDeckSymbol::SquareDashed, "Mask the active layer", "", ToolDeckItemMode::Command, false),
                MkTool("Blend", ToolDeckSymbol::Blend, "Pick how the layer blends", "", ToolDeckItemMode::Tool, false),
                MkTool("Group layers", ToolDeckSymbol::Folder, "Group the selected layers", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "wiring", "Wiring", 3, {
                MkTool("Wiring view", ToolDeckSymbol::Network, "Show the material as wired blocks", "", ToolDeckItemMode::Toggle, false),
                MkTool("Add block", ToolDeckSymbol::SquarePlus, "Add a block", "Tab", ToolDeckItemMode::Command, false),
                MkTool("Reroute", ToolDeckSymbol::Spline, "Click a wire to add a bend", "", ToolDeckItemMode::Tool, false),
                MkTool("Comment", ToolDeckSymbol::MessageSquare, "Drag a comment box around nodes", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "preview", "Preview", 2, {
                MkTool("Assigned", ToolDeckSymbol::Shapes, "Preview directly on the assigned scene surface", "", ToolDeckItemMode::Tool, false),
                MkTool("Sphere", ToolDeckSymbol::Circle, "Preview on a shaderball sphere", "", ToolDeckItemMode::Tool, false),
                MkTool("Cube", ToolDeckSymbol::Box, "Preview on a rounded cube", "", ToolDeckItemMode::Tool, false),
                MkTool("Cloth", ToolDeckSymbol::Waves, "Preview on draped fabric", "", ToolDeckItemMode::Tool, false),
                MkTool("Plane", ToolDeckSymbol::Square, "Preview on a turntable plane", "", ToolDeckItemMode::Tool, false),
                MkTool("Sky light", ToolDeckSymbol::Sunrise, "Light the preview with the sky", "", ToolDeckItemMode::Toggle, true),
                MkTool("Play clock", ToolDeckSymbol::Play, "Advance procedural and transition drivers", "", ToolDeckItemMode::Toggle, true),
                MkTool("Impact pulse", ToolDeckSymbol::Zap, "Fire a live 3D geodesic shockwave pulse", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "library", "Library", 3, {
                MkTool("Browse", ToolDeckSymbol::Library, "Open the material library", "", ToolDeckItemMode::Command, false),
                MkTool("Save preset", ToolDeckSymbol::Save, "Save the material as a preset", "", ToolDeckItemMode::Command, false),
                MkTool("Duplicate", ToolDeckSymbol::Copy, "Duplicate the material", "", ToolDeckItemMode::Command, false),
                MkTool("Instance", ToolDeckSymbol::Link, "Variant that follows the source material", "", ToolDeckItemMode::Command, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Paint";
        Ws.Label      = "Texture paint";
        Ws.Symbol     = ToolDeckSymbol::Brush;
        Ws.Shelf      = "Surface";
        Ws.Note       = "Paint channels straight onto the surface";
        Ws.Plugin     = false;
        Ws.DebugViews = { "Final", "Albedo", "Roughness", "Metallic", "Height", "Mask", "Wireframe" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "paint", "Paint", 1, {
                MkTool("Brush", ToolDeckSymbol::Brush, "Paint the active channels", "B", ToolDeckItemMode::Tool, false),
                MkTool("Eraser", ToolDeckSymbol::Eraser, "Erase back to the layer below", "E", ToolDeckItemMode::Tool, false),
                MkTool("Soften", ToolDeckSymbol::Droplet, "Soften edges", "S", ToolDeckItemMode::Tool, false),
                MkTool("Fill", ToolDeckSymbol::PaintBucket, "Fill an island or the whole layer", "F", ToolDeckItemMode::Tool, false),
                MkTool("Gradient", ToolDeckSymbol::Blend, "Drag a 3D or planar colour gradient", "G", ToolDeckItemMode::Tool, false),
                MkTool("Picker", ToolDeckSymbol::Pipette, "Pick colour and amounts", "I", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "retouch", "Retouch", 2, {
                MkTool("Smudge", ToolDeckSymbol::Fingerprint, "Push paint along the stroke", "", ToolDeckItemMode::Tool, false),
                MkTool("Clone", ToolDeckSymbol::Stamp, "Copy paint from one place to another", "", ToolDeckItemMode::Tool, false),
                MkTool("Blur", ToolDeckSymbol::Droplets, "Blur under the brush", "", ToolDeckItemMode::Tool, false),
                MkTool("Sharpen", ToolDeckSymbol::Diamond, "Sharpen under the brush", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "tip", "Tip", 2, {
                MkTool("Round", ToolDeckSymbol::Circle, "Soft round tip", "", ToolDeckItemMode::Tool, false),
                MkTool("Chisel", ToolDeckSymbol::RectangleHorizontal, "Flat chisel tip", "", ToolDeckItemMode::Tool, false),
                MkTool("Chalk", ToolDeckSymbol::Brush, "Grainy chalk tip", "", ToolDeckItemMode::Tool, false),
                MkTool("Splatter", ToolDeckSymbol::SprayCan, "Splatter tip", "", ToolDeckItemMode::Tool, false),
                MkTool("Sponge", ToolDeckSymbol::Cloud, "Sponge tip", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "channels", "Channels", 1, {
                MkTool("Colour", ToolDeckSymbol::Droplet, "Paint into albedo", "", ToolDeckItemMode::Toggle, true),
                MkTool("Roughness", ToolDeckSymbol::CircleDashed, "Paint into roughness", "", ToolDeckItemMode::Toggle, true),
                MkTool("Metallic", ToolDeckSymbol::Gem, "Paint into metallic", "", ToolDeckItemMode::Toggle, false),
                MkTool("Height", ToolDeckSymbol::Mountain, "Paint into height", "", ToolDeckItemMode::Toggle, false),
            } },
            ToolDeckGroupSpec{ "project", "Projection", 3, {
                MkTool("Stencil", ToolDeckSymbol::Image, "Paint through an image stencil", "", ToolDeckItemMode::Tool, false),
                MkTool("Decal", ToolDeckSymbol::Sticker, "Stamp an image onto the surface", "", ToolDeckItemMode::Tool, false),
                MkTool("Mirror", ToolDeckSymbol::FlipHorizontal, "Mirror brush strokes across the UV horizontal axis", "", ToolDeckItemMode::Toggle, false),
                MkTool("Line", ToolDeckSymbol::PenLine, "Click two points for a straight stroke", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "masks", "Smart masks", 3, {
                MkTool("Curvature mask", ToolDeckSymbol::Activity, "Mask from curvature", "", ToolDeckItemMode::Command, false),
                MkTool("Occlusion mask", ToolDeckSymbol::Cloud, "Mask from occlusion", "", ToolDeckItemMode::Command, false),
                MkTool("Edge wear", ToolDeckSymbol::Sparkles, "Mask worn edges", "", ToolDeckItemMode::Command, false),
                MkTool("Dirt", ToolDeckSymbol::Droplets, "Mask dirt in crevices", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "layers", "Layers", 2, {
                MkTool("New layer", ToolDeckSymbol::Layers, "Add a paint layer", "", ToolDeckItemMode::Command, false),
                MkTool("Fill layer", ToolDeckSymbol::PaintBucket, "Add a fill layer", "", ToolDeckItemMode::Command, false),
                MkTool("Group", ToolDeckSymbol::Folder, "Group layers", "", ToolDeckItemMode::Command, false),
                MkTool("Merge down", ToolDeckSymbol::Merge, "Merge into the layer below", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "output", "View & output", 2, {
                MkTool("Study mesh", ToolDeckSymbol::Library, "Choose a study mesh or toggle wireframe", "", ToolDeckItemMode::Command, false),
                MkTool("Split view", ToolDeckSymbol::Columns2, "Show 3D scene and 2D UV map side by side", "", ToolDeckItemMode::Toggle, false),
                MkTool("2D UV", ToolDeckSymbol::LayoutGrid, "Show 2D UV paint canvas", "", ToolDeckItemMode::Toggle, false),
                MkTool("Resolution", ToolDeckSymbol::Scan, "Cycle paint map resolution", "", ToolDeckItemMode::Command, false),
                MkTool("Undo", ToolDeckSymbol::RotateCcw, "Undo paint action", "Ctrl+Z", ToolDeckItemMode::Command, false),
                MkTool("Redo", ToolDeckSymbol::RotateCw, "Redo paint action", "Ctrl+Y", ToolDeckItemMode::Command, false),
                MkTool("Save", ToolDeckSymbol::Save, "Save paint stack", "", ToolDeckItemMode::Command, false),
                MkTool("Export PNG", ToolDeckSymbol::Download, "Export painted channels to PNG", "", ToolDeckItemMode::Command, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Pattern";
        Ws.Label      = "Pattern";
        Ws.Symbol     = ToolDeckSymbol::Shapes;
        Ws.Shelf      = "Surface";
        Ws.Note       = "Seamless vector repeats, weaves and surface motifs";
        Ws.Plugin     = false;
        Ws.DebugViews = { "Design", "Repeat 3×3", "Weave relief", "Albedo", "Roughness", "Height", "Tile bounds" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "select", "Select", 1, {
                MkTool("Move", ToolDeckSymbol::MousePointer2, "Select and move motif shapes", "V", ToolDeckItemMode::Tool, false),
                MkTool("Points", ToolDeckSymbol::CircleDot, "Select and drag path anchors", "A", ToolDeckItemMode::Tool, false),
                MkTool("Measure", ToolDeckSymbol::Ruler, "Measure spacing across the tile", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "shapes", "Shapes", 1, {
                MkTool("Rectangle", ToolDeckSymbol::Square, "Drag a rectangle or stripe", "R", ToolDeckItemMode::Tool, false),
                MkTool("Ellipse", ToolDeckSymbol::Circle, "Drag a circle or ellipse", "O", ToolDeckItemMode::Tool, false),
                MkTool("Polygon", ToolDeckSymbol::Hexagon, "Regular n-sided polygon", "", ToolDeckItemMode::Tool, false),
                MkTool("Star", ToolDeckSymbol::Star, "Multi-point geometric star", "", ToolDeckItemMode::Tool, false),
                MkTool("Diamond", ToolDeckSymbol::Diamond, "Rotated diamond motif", "", ToolDeckItemMode::Tool, false),
                MkTool("Arc", ToolDeckSymbol::Spline, "Circular or elliptical arc", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "paths", "Paths", 1, {
                MkTool("Pen", ToolDeckSymbol::PenTool, "Click anchors, drag Bézier tangents", "P", ToolDeckItemMode::Tool, false),
                MkTool("Curve", ToolDeckSymbol::Waves, "Smooth spline through points", "U", ToolDeckItemMode::Tool, false),
                MkTool("Freehand", ToolDeckSymbol::PenLine, "Sketch a path directly", "B", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "marks", "Marks", 2, {
                MkTool("Text", ToolDeckSymbol::Type, "Place lettering on the tile", "T", ToolDeckItemMode::Tool, false),
                MkTool("Eyedropper", ToolDeckSymbol::Pipette, "Pick fill and stroke from any motif", "I", ToolDeckItemMode::Tool, false),
                MkTool("Pan", ToolDeckSymbol::Hand, "Pan across the repeating sheet", "H", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "construct", "Construct", 2, {
                MkTool("Symmetry", ToolDeckSymbol::FlipHorizontal2, "Mirror or dihedral symmetry axes", "", ToolDeckItemMode::Tool, false),
                MkTool("Radial repeat", ToolDeckSymbol::Orbit, "Distribute copies around a centre", "", ToolDeckItemMode::Tool, false),
                MkTool("Union", ToolDeckSymbol::Merge, "Weld overlapping closed shapes", "", ToolDeckItemMode::Command, false),
                MkTool("Subtract", ToolDeckSymbol::Scissors, "Cut front shape from back", "", ToolDeckItemMode::Command, false),
                MkTool("Outline stroke", ToolDeckSymbol::Expand, "Convert stroke width to filled path", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "textile", "Textile", 3, {
                MkTool("Weave", ToolDeckSymbol::Grid2x2, "Author warp and weft relief", "", ToolDeckItemMode::Tool, false),
                MkTool("Stitch", ToolDeckSymbol::Slash, "Lay seam or embroidery stitches", "", ToolDeckItemMode::Tool, false),
                MkTool("Grid", ToolDeckSymbol::LayoutGrid, "Show tile subdivisions", "", ToolDeckItemMode::Toggle, true),
                MkTool("Snap", ToolDeckSymbol::Magnet, "Snap to tile divisions and centres", "", ToolDeckItemMode::Toggle, true),
                MkTool("Repeat view", ToolDeckSymbol::Repeat, "Tile seamlessly in 3×3", "", ToolDeckItemMode::Toggle, true),
            } },
            ToolDeckGroupSpec{ "output", "Output", 2, {
                MkTool("Apply to material", ToolDeckSymbol::Paintbrush, "Write channels into the selected material", "", ToolDeckItemMode::Command, false),
                MkTool("Use in Paint", ToolDeckSymbol::Brush, "Send pattern into Texture Paint", "", ToolDeckItemMode::Command, false),
                MkTool("Presets", ToolDeckSymbol::Library, "Open the starter pattern library", "", ToolDeckItemMode::Command, false),
                MkTool("Resolution", ToolDeckSymbol::Scan, "Choose pattern raster resolution", "", ToolDeckItemMode::Command, false),
                MkTool("Undo", ToolDeckSymbol::RotateCcw, "Undo pattern edit", "Ctrl+Z", ToolDeckItemMode::Command, false),
                MkTool("Redo", ToolDeckSymbol::RotateCw, "Redo pattern edit", "Ctrl+Y", ToolDeckItemMode::Command, false),
                MkTool("Save preset", ToolDeckSymbol::Save, "Store motif in the pattern library", "", ToolDeckItemMode::Command, false),
                MkTool("Export SVG", ToolDeckSymbol::Download, "Write seamless vector tile", "", ToolDeckItemMode::Command, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Stamp";
        Ws.Label      = "Stamp";
        Ws.Symbol     = ToolDeckSymbol::Stamp;
        Ws.Shelf      = "Surface";
        Ws.Note       = "Vector, text and image decals pressed onto surfaces";
        Ws.Plugin     = false;
        Ws.DebugViews = { "Stack", "Vector outline", "Mask", "Alpha", "Emboss height", "Surface placement", "UV checker" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "transform", "Transform", 1, {
                MkTool("Move", ToolDeckSymbol::Move, "Position component or decal on the sheet", "G", ToolDeckItemMode::Tool, false),
                MkTool("Rotate", ToolDeckSymbol::RotateCw, "Turn component or projection", "R", ToolDeckItemMode::Tool, false),
                MkTool("Scale", ToolDeckSymbol::Scaling, "Scale uniformly or along an axis", "S", ToolDeckItemMode::Tool, false),
                MkTool("Place on surface", ToolDeckSymbol::Target, "Project the stamp onto the 3D piece", "P", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "author", "Author", 1, {
                MkTool("Text", ToolDeckSymbol::Type, "Add rich lettering or numbering", "T", ToolDeckItemMode::Tool, false),
                MkTool("Vector pen", ToolDeckSymbol::PenTool, "Draw crisp vector contours", "V", ToolDeckItemMode::Tool, false),
                MkTool("SVG source", ToolDeckSymbol::Code2, "Paste or edit inline SVG markup", "", ToolDeckItemMode::Tool, false),
                MkTool("Picture", ToolDeckSymbol::Image, "Import a stencil or badge image", "", ToolDeckItemMode::Tool, false),
                MkTool("Freehand", ToolDeckSymbol::Brush, "Brush into the stamp or its mask", "B", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "shapes", "Shapes", 2, {
                MkTool("Rectangle", ToolDeckSymbol::RectangleHorizontal, "Plate, stripe or border", "", ToolDeckItemMode::Tool, false),
                MkTool("Circle", ToolDeckSymbol::Circle, "Roundel or ring", "", ToolDeckItemMode::Tool, false),
                MkTool("Triangle", ToolDeckSymbol::Triangle, "Warning triangle or chevron", "", ToolDeckItemMode::Tool, false),
                MkTool("Hexagon", ToolDeckSymbol::Hexagon, "Crest or bolt badge", "", ToolDeckItemMode::Tool, false),
                MkTool("Star", ToolDeckSymbol::Star, "Insignia star", "", ToolDeckItemMode::Tool, false),
                MkTool("Line", ToolDeckSymbol::Minus, "Rule or leader line", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "arrange", "Arrange", 2, {
                MkTool("Linear array", ToolDeckSymbol::AlignHorizontalSpaceBetween, "Repeat along a row or column", "", ToolDeckItemMode::Tool, false),
                MkTool("Radial array", ToolDeckSymbol::Orbit, "Repeat around a dial or rim", "", ToolDeckItemMode::Tool, false),
                MkTool("Mirror", ToolDeckSymbol::FlipHorizontal2, "Mirror across the stamp axis", "", ToolDeckItemMode::Toggle, false),
                MkTool("Mask", ToolDeckSymbol::CircleDashed, "Edit component coverage mask", "", ToolDeckItemMode::Toggle, false),
                MkTool("Union", ToolDeckSymbol::Merge, "Combine vector contours", "", ToolDeckItemMode::Command, false),
                MkTool("Subtract", ToolDeckSymbol::Scissors, "Punch front contour through back", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "channels", "Channels", 1, {
                MkTool("Colour", ToolDeckSymbol::Droplet, "Stamp into base colour", "", ToolDeckItemMode::Toggle, true),
                MkTool("Roughness", ToolDeckSymbol::CircleDashed, "Stamp into roughness", "", ToolDeckItemMode::Toggle, true),
                MkTool("Metallic", ToolDeckSymbol::Gem, "Stamp into metallic", "", ToolDeckItemMode::Toggle, false),
                MkTool("Height", ToolDeckSymbol::Mountain, "Emboss or deboss height", "", ToolDeckItemMode::Toggle, true),
                MkTool("Glow", ToolDeckSymbol::Sun, "Stamp into emissive", "", ToolDeckItemMode::Toggle, false),
            } },
            ToolDeckGroupSpec{ "output", "Output", 2, {
                MkTool("Press onto material", ToolDeckSymbol::Stamp, "Bake stamp into targeted channels", "Enter", ToolDeckItemMode::Command, false),
                MkTool("Use in Paint", ToolDeckSymbol::Brush, "Send stamp into Texture Paint", "", ToolDeckItemMode::Command, false),
                MkTool("Presets", ToolDeckSymbol::Library, "Open the starter stamp library", "", ToolDeckItemMode::Command, false),
                MkTool("Resolution", ToolDeckSymbol::Scan, "Choose stamp raster resolution", "", ToolDeckItemMode::Command, false),
                MkTool("Undo", ToolDeckSymbol::RotateCcw, "Undo stamp edit", "Ctrl+Z", ToolDeckItemMode::Command, false),
                MkTool("Redo", ToolDeckSymbol::RotateCw, "Redo stamp edit", "Ctrl+Y", ToolDeckItemMode::Command, false),
                MkTool("Save preset", ToolDeckSymbol::Save, "Save stamp to library", "", ToolDeckItemMode::Command, false),
                MkTool("Export PNG", ToolDeckSymbol::Download, "Export 512×512 RGBA stamp", "", ToolDeckItemMode::Command, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Bake";
        Ws.Label      = "Texture baking";
        Ws.Symbol     = ToolDeckSymbol::Flame;
        Ws.Shelf      = "Surface";
        Ws.Note       = "Bake masks and detail into textures";
        Ws.Plugin     = false;
        Ws.DebugViews = { "Result", "Low", "High", "Cage", "Ray hits", "Errors" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "source", "Source", 1, {
                MkTool("High to low", ToolDeckSymbol::ArrowDownUp, "Pick the high and low versions", "", ToolDeckItemMode::Tool, false),
                MkTool("Study preset", ToolDeckSymbol::Library, "Cycle built-in High/Low baking study", "", ToolDeckItemMode::Command, false),
                MkTool("Import low", ToolDeckSymbol::ArrowUp, "Load custom low-poly target mesh", "", ToolDeckItemMode::Command, false),
                MkTool("Import high", ToolDeckSymbol::Boxes, "Load custom high-poly source mesh", "", ToolDeckItemMode::Command, false),
                MkTool("Cage", ToolDeckSymbol::Shield, "Show or adjust the projection cage", "", ToolDeckItemMode::Toggle, false),
                MkTool("Ray distance", ToolDeckSymbol::Ruler, "Drag to choose how far rays search", "", ToolDeckItemMode::Tool, false),
                MkTool("Explode", ToolDeckSymbol::Expand, "Pull parts apart while baking", "", ToolDeckItemMode::Toggle, false),
            } },
            ToolDeckGroupSpec{ "masks", "Masks", 1, {
                MkTool("Occlusion", ToolDeckSymbol::Cloud, "Ambient occlusion", "", ToolDeckItemMode::Toggle, true),
                MkTool("Curvature", ToolDeckSymbol::Activity, "Convex and concave edges", "", ToolDeckItemMode::Toggle, true),
                MkTool("Cavity", ToolDeckSymbol::CircleDashed, "Small crevices", "", ToolDeckItemMode::Toggle, false),
                MkTool("Convexity", ToolDeckSymbol::Circle, "Raised areas", "", ToolDeckItemMode::Toggle, false),
                MkTool("Edge wear", ToolDeckSymbol::Sparkles, "Worn edges", "", ToolDeckItemMode::Toggle, false),
                MkTool("Dirt", ToolDeckSymbol::Droplets, "Dirt in low areas", "", ToolDeckItemMode::Toggle, false),
                MkTool("Dust", ToolDeckSymbol::Cloud, "Dust on upward faces", "", ToolDeckItemMode::Toggle, false),
                MkTool("Thickness", ToolDeckSymbol::Layers, "Wall thickness", "", ToolDeckItemMode::Toggle, false),
                MkTool("Bevel mask", ToolDeckSymbol::Diamond, "Bevelled edges", "", ToolDeckItemMode::Toggle, false),
            } },
            ToolDeckGroupSpec{ "geometry", "Geometry", 2, {
                MkTool("World normal", ToolDeckSymbol::Waves, "Normals in world space", "", ToolDeckItemMode::Toggle, true),
                MkTool("Position", ToolDeckSymbol::Crosshair, "Position in the level", "", ToolDeckItemMode::Toggle, false),
                MkTool("UV island", ToolDeckSymbol::LayoutGrid, "One colour per island", "", ToolDeckItemMode::Toggle, false),
                MkTool("Wireframe", ToolDeckSymbol::Hexagon, "Edges on the texture", "", ToolDeckItemMode::Toggle, false),
            } },
            ToolDeckGroupSpec{ "output", "Output", 2, {
                MkTool("Resolution", ToolDeckSymbol::Scan, "Pick the texture size", "", ToolDeckItemMode::Command, false),
                MkTool("Padding", ToolDeckSymbol::SquareDashed, "Bleed pixels past island edges", "", ToolDeckItemMode::Command, false),
                MkTool("Format", ToolDeckSymbol::FileImage, "PNG, EXR or TGA", "", ToolDeckItemMode::Command, false),
                MkTool("Send to Paint", ToolDeckSymbol::Paintbrush, "Bridge baked maps into Texture Paint", "", ToolDeckItemMode::Command, false),
                MkTool("Export", ToolDeckSymbol::Download, "Write the textures to disk", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "run", "Bake", 1, {
                MkTool("Bake all", ToolDeckSymbol::Flame, "Bake every enabled channel", "Ctrl+B", ToolDeckItemMode::Command, false),
                MkTool("Bake selected", ToolDeckSymbol::Zap, "Bake only the selected channel", "", ToolDeckItemMode::Command, false),
                MkTool("Stop", ToolDeckSymbol::OctagonX, "Stop the running bake", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "inspect", "Inspect", 3, {
                MkTool("Compare", ToolDeckSymbol::Columns2, "Split view: 3D surface and 2D baked map", "", ToolDeckItemMode::Toggle, true),
                MkTool("Solo channel", ToolDeckSymbol::Eye, "Show 2D baked map alone", "", ToolDeckItemMode::Toggle, false),
                MkTool("Histogram", ToolDeckSymbol::ChartColumn, "Open quick bake & histogram overlay", "", ToolDeckItemMode::Toggle, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Physics";
        Ws.Label      = "Physics";
        Ws.Symbol     = ToolDeckSymbol::Anchor;
        Ws.Shelf      = "Simulation";
        Ws.Note       = "Bodies, colliders, fracture and constraints";
        Ws.Plugin     = false;
        Ws.DebugViews = { "Lit", "Colliders", "Constraints", "Contacts", "Sleeping", "Mass" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "fracture", "Fracture", 1, {
                MkTool("Impact tool", ToolDeckSymbol::Zap, "Aim and fire impact impulse", "", ToolDeckItemMode::Toggle, false),
                MkTool("Voronoi", ToolDeckSymbol::Hexagon, "Clustered Voronoi fracture solver", "", ToolDeckItemMode::Command, false),
                MkTool("Cluster", ToolDeckSymbol::Boxes, "Dendritic spall hull solver", "", ToolDeckItemMode::Command, false),
                MkTool("Stress cut", ToolDeckSymbol::Scissors, "Griffith stress-budget fracture", "", ToolDeckItemMode::Command, false),
                MkTool("Explode view", ToolDeckSymbol::Expand, "Toggle fragment explode preview", "", ToolDeckItemMode::Toggle, false),
                MkTool("Wavefronts", ToolDeckSymbol::Waves, "Show fracture seeds and wavefronts", "", ToolDeckItemMode::Toggle, false),
                MkTool("Ground grid", ToolDeckSymbol::LayoutGrid, "Toggle ground reference grid", "", ToolDeckItemMode::Toggle, true),
                MkTool("Diagnostics", ToolDeckSymbol::Activity, "Show fracture & kinetic telemetry", "", ToolDeckItemMode::Toggle, false),
            } },
            ToolDeckGroupSpec{ "bodies", "Bodies", 1, {
                MkTool("Static", ToolDeckSymbol::Anchor, "Selection never moves", "", ToolDeckItemMode::Tool, false),
                MkTool("Dynamic", ToolDeckSymbol::Box, "Selection simulates", "", ToolDeckItemMode::Tool, false),
                MkTool("Kinematic", ToolDeckSymbol::Move, "Animated, pushes others", "", ToolDeckItemMode::Tool, false),
                MkTool("Trigger", ToolDeckSymbol::ScanLine, "Detects overlap, no collision", "", ToolDeckItemMode::Tool, false),
                MkTool("Remove body", ToolDeckSymbol::CircleMinus, "Remove physics from the selection", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "colliders", "Colliders", 1, {
                MkTool("Box collider", ToolDeckSymbol::Square, "Fit a box", "", ToolDeckItemMode::Tool, false),
                MkTool("Sphere collider", ToolDeckSymbol::Circle, "Fit a sphere", "", ToolDeckItemMode::Tool, false),
                MkTool("Capsule collider", ToolDeckSymbol::Cylinder, "Fit a capsule", "", ToolDeckItemMode::Tool, false),
                MkTool("Convex hull", ToolDeckSymbol::Hexagon, "Wrap a convex hull", "", ToolDeckItemMode::Tool, false),
                MkTool("Auto fit", ToolDeckSymbol::Scan, "Pick the tightest proxy", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "constraints", "Add constraint", 1, {
                MkTool("Hinge", ToolDeckSymbol::RotateCcw, "Rotate about one axis", "J", ToolDeckItemMode::Tool, false),
                MkTool("Ball", ToolDeckSymbol::CircleDot, "Rotate freely about a point", "", ToolDeckItemMode::Tool, false),
                MkTool("Slider", ToolDeckSymbol::MoveHorizontal, "Slide along one axis", "", ToolDeckItemMode::Tool, false),
                MkTool("Fixed", ToolDeckSymbol::Lock, "Weld two bodies", "", ToolDeckItemMode::Tool, false),
                MkTool("Spring", ToolDeckSymbol::Waves, "Spring between two bodies", "", ToolDeckItemMode::Tool, false),
                MkTool("Rope", ToolDeckSymbol::Cable, "Distance limit, slack allowed", "", ToolDeckItemMode::Tool, false),
                MkTool("Motor", ToolDeckSymbol::Cog, "Drive a hinge or slider", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "edit", "Edit constraint", 2, {
                MkTool("Link bodies", ToolDeckSymbol::Link, "Click two bodies to connect them", "", ToolDeckItemMode::Tool, false),
                MkTool("Remove constraint", ToolDeckSymbol::Unlink, "Remove the selected constraint", "Del", ToolDeckItemMode::Command, false),
                MkTool("Limits", ToolDeckSymbol::Gauge, "Drag the angle or distance limits", "", ToolDeckItemMode::Tool, false),
                MkTool("Axis", ToolDeckSymbol::Axis3d, "Drag the constraint axis", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "mass", "Mass", 3, {
                MkTool("Mass", ToolDeckSymbol::Weight, "Mass or density", "", ToolDeckItemMode::Tool, false),
                MkTool("Centre of mass", ToolDeckSymbol::Crosshair, "Drag the centre of mass", "", ToolDeckItemMode::Tool, false),
                MkTool("Friction", ToolDeckSymbol::Grip, "Friction and bounce", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "simulate", "Simulate", 1, {
                MkTool("Step", ToolDeckSymbol::StepForward, "Advance one step", "", ToolDeckItemMode::Command, false),
                MkTool("Simulate", ToolDeckSymbol::Play, "Run the simulation in the viewport", "Space", ToolDeckItemMode::Toggle, false),
                MkTool("Reset", ToolDeckSymbol::RotateCcw, "Back to the start pose", "", ToolDeckItemMode::Command, false),
                MkTool("Capture run", ToolDeckSymbol::Disc, "Keep the result for playback", "", ToolDeckItemMode::Toggle, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Audio";
        Ws.Label      = "Audio";
        Ws.Symbol     = ToolDeckSymbol::AudioLines;
        Ws.Shelf      = "Simulation";
        Ws.Note       = "Sound sources, zones and mixing";
        Ws.Plugin     = false;
        Ws.Deferred   = true;
        Ws.DebugViews = { "Lit", "Attenuation", "Occlusion", "Reverb", "Sound rays", "Loudness" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "sources", "Sources", 1, {
                MkTool("Point source", ToolDeckSymbol::Speaker, "Click to place a sound source", "", ToolDeckItemMode::Tool, false),
                MkTool("Ambient zone", ToolDeckSymbol::Radio, "Drag out an ambient zone", "", ToolDeckItemMode::Tool, false),
                MkTool("Spline source", ToolDeckSymbol::Spline, "Sound along a path (river, road)", "", ToolDeckItemMode::Tool, false),
                MkTool("Remove source", ToolDeckSymbol::VolumeX, "Remove the selected source", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "receiver", "Receiver", 2, {
                MkTool("Receiver", ToolDeckSymbol::Ear, "Place where the scene is heard from", "", ToolDeckItemMode::Tool, false),
                MkTool("Follow camera", ToolDeckSymbol::Video, "Receiver follows the camera", "", ToolDeckItemMode::Toggle, true),
            } },
            ToolDeckGroupSpec{ "shape", "Shape", 1, {
                MkTool("Attenuation", ToolDeckSymbol::CircleDashed, "Drag the fall-off radius", "", ToolDeckItemMode::Tool, false),
                MkTool("Cone", ToolDeckSymbol::Cone, "Drag the cone angle", "", ToolDeckItemMode::Tool, false),
                MkTool("Occluder", ToolDeckSymbol::BrickWall, "Mark walls that block sound", "", ToolDeckItemMode::Tool, false),
                MkTool("Reverb zone", ToolDeckSymbol::Waves, "Drag out a reverb zone", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "mix", "Mix", 2, {
                MkTool("Bus", ToolDeckSymbol::SlidersHorizontal, "Route the source to a bus", "", ToolDeckItemMode::Tool, false),
                MkTool("Mute", ToolDeckSymbol::VolumeX, "Mute the selection", "", ToolDeckItemMode::Toggle, false),
                MkTool("Solo", ToolDeckSymbol::Headphones, "Hear only the selection", "", ToolDeckItemMode::Toggle, false),
                MkTool("Duck", ToolDeckSymbol::TrendingDown, "Lower others while this plays", "", ToolDeckItemMode::Toggle, false),
            } },
            ToolDeckGroupSpec{ "listen", "Listen", 1, {
                MkTool("Play", ToolDeckSymbol::Play, "Play the scene audio", "Space", ToolDeckItemMode::Toggle, false),
                MkTool("Loop", ToolDeckSymbol::Repeat, "Loop playback", "", ToolDeckItemMode::Toggle, false),
                MkTool("Scrub", ToolDeckSymbol::AudioLines, "Drag to scrub", "", ToolDeckItemMode::Tool, false),
                MkTool("Marker", ToolDeckSymbol::Bookmark, "Drop a marker", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "analyse", "Analyse", 3, {
                MkTool("Meter", ToolDeckSymbol::Gauge, "Loudness meter", "", ToolDeckItemMode::Toggle, false),
                MkTool("Spectrum", ToolDeckSymbol::AudioWaveform, "Frequency spectrum", "", ToolDeckItemMode::Toggle, false),
                MkTool("Sound rays", ToolDeckSymbol::Radar, "Show traced sound paths", "", ToolDeckItemMode::Toggle, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Forces";
        Ws.Label      = "Forces";
        Ws.Symbol     = ToolDeckSymbol::Wind;
        Ws.Shelf      = "Simulation";
        Ws.Note       = "Wind and bounded force fields";
        Ws.Plugin     = false;
        Ws.Deferred   = true;
        Ws.DebugViews = { "Lit", "Vectors", "Streamlines", "Magnitude", "Divergence" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "fields", "Fields", 1, {
                MkTool("Wind", ToolDeckSymbol::Wind, "Directional wind", "1", ToolDeckItemMode::Tool, false),
                MkTool("Swirl", ToolDeckSymbol::Tornado, "Spin around an axis", "2", ToolDeckItemMode::Tool, false),
                MkTool("Attractor", ToolDeckSymbol::Magnet, "Pull toward a point", "3", ToolDeckItemMode::Tool, false),
                MkTool("Repulsor", ToolDeckSymbol::Maximize2, "Push away from a point", "4", ToolDeckItemMode::Tool, false),
                MkTool("Turbulence", ToolDeckSymbol::Waves, "Noise-driven gusts", "5", ToolDeckItemMode::Tool, false),
                MkTool("Drag", ToolDeckSymbol::TrendingDown, "Slow everything inside", "", ToolDeckItemMode::Tool, false),
                MkTool("Gravity well", ToolDeckSymbol::Orbit, "Orbit-style pull", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "bounds", "Bounds", 2, {
                MkTool("Box bounds", ToolDeckSymbol::Box, "Drag a box the field lives in", "", ToolDeckItemMode::Tool, false),
                MkTool("Sphere bounds", ToolDeckSymbol::Circle, "Drag a sphere", "", ToolDeckItemMode::Tool, false),
                MkTool("Cylinder bounds", ToolDeckSymbol::Cylinder, "Drag a cylinder", "", ToolDeckItemMode::Tool, false),
                MkTool("Falloff", ToolDeckSymbol::CircleDashed, "Drag the soft edge", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "tune", "Tune", 2, {
                MkTool("Strength", ToolDeckSymbol::Gauge, "Drag for strength", "", ToolDeckItemMode::Tool, false),
                MkTool("Direction", ToolDeckSymbol::Compass, "Drag the arrow", "", ToolDeckItemMode::Tool, false),
                MkTool("New seed", ToolDeckSymbol::Dices, "Reroll the noise", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "inspect", "Inspect", 1, {
                MkTool("Streamlines", ToolDeckSymbol::Spline, "Trace streamlines", "", ToolDeckItemMode::Toggle, true),
                MkTool("Vectors", ToolDeckSymbol::MoveUpRight, "Arrow grid", "", ToolDeckItemMode::Toggle, false),
                MkTool("Sample", ToolDeckSymbol::Crosshair, "Read the force at a point", "", ToolDeckItemMode::Tool, false),
                MkTool("Bake field", ToolDeckSymbol::Flame, "Bake to a vector volume", "", ToolDeckItemMode::Command, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Fluid";
        Ws.Label      = "Fluid";
        Ws.Symbol     = ToolDeckSymbol::Droplets;
        Ws.Shelf      = "Simulation";
        Ws.Note       = "Liquid, smoke and fire";
        Ws.Plugin     = false;
        Ws.Deferred   = true;
        Ws.DebugViews = { "Lit", "Velocity", "Pressure", "Density", "Temperature", "Particles" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "container", "Container", 1, {
                MkTool("Container", ToolDeckSymbol::Box, "Drag the simulation box", "", ToolDeckItemMode::Tool, false),
                MkTool("Resolution", ToolDeckSymbol::Grid2x2, "Voxel size", "", ToolDeckItemMode::Tool, false),
                MkTool("Boundaries", ToolDeckSymbol::SquareDashed, "Open or closed sides", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "sources", "Sources", 1, {
                MkTool("Inlet", ToolDeckSymbol::Droplet, "Fluid enters here", "", ToolDeckItemMode::Tool, false),
                MkTool("Outlet", ToolDeckSymbol::ArrowDownToLine, "Fluid leaves here", "", ToolDeckItemMode::Tool, false),
                MkTool("Obstacle", ToolDeckSymbol::BrickWall, "Solid the fluid flows around", "", ToolDeckItemMode::Tool, false),
                MkTool("Effector", ToolDeckSymbol::Hand, "Push the fluid by hand", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "liquid", "Liquid", 2, {
                MkTool("Pour", ToolDeckSymbol::Droplets, "Pour liquid from the cursor", "", ToolDeckItemMode::Tool, false),
                MkTool("Splash", ToolDeckSymbol::Sparkles, "Spray particles on impact", "", ToolDeckItemMode::Toggle, true),
                MkTool("Foam", ToolDeckSymbol::Cloud, "Foam on churned surface", "", ToolDeckItemMode::Toggle, false),
                MkTool("Viscosity", ToolDeckSymbol::Gauge, "Thin to thick", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "gas", "Gas", 2, {
                MkTool("Smoke", ToolDeckSymbol::CloudFog, "Release smoke", "", ToolDeckItemMode::Tool, false),
                MkTool("Fire", ToolDeckSymbol::Flame, "Release fire", "", ToolDeckItemMode::Tool, false),
                MkTool("Temperature", ToolDeckSymbol::Thermometer, "Heat drives buoyancy", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "simulate", "Simulate", 1, {
                MkTool("Step", ToolDeckSymbol::StepForward, "Advance one step", "", ToolDeckItemMode::Command, false),
                MkTool("Simulate", ToolDeckSymbol::Play, "Run in the viewport", "Space", ToolDeckItemMode::Toggle, false),
                MkTool("Reset", ToolDeckSymbol::RotateCcw, "Back to the first step", "", ToolDeckItemMode::Command, false),
                MkTool("Bake to disk", ToolDeckSymbol::HardDrive, "Keep the run for playback", "", ToolDeckItemMode::Command, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Foliage";
        Ws.Label      = "Foliage";
        Ws.Symbol     = ToolDeckSymbol::Sprout;
        Ws.Shelf      = "World";
        Ws.Note       = "Scatter plants over the ground";
        Ws.Plugin     = false;
        Ws.Deferred   = true;
        Ws.DebugViews = { "Lit", "Density", "Species", "Wind", "Overdraw" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "paint", "Paint", 1, {
                MkTool("Paint", ToolDeckSymbol::Brush, "Brush plants onto surfaces", "B", ToolDeckItemMode::Tool, false),
                MkTool("Erase", ToolDeckSymbol::Eraser, "Brush plants away", "E", ToolDeckItemMode::Tool, false),
                MkTool("Fill area", ToolDeckSymbol::PaintBucket, "Fill a region at the chosen density", "", ToolDeckItemMode::Tool, false),
                MkTool("Single", ToolDeckSymbol::MousePointerClick, "Place one plant per click", "", ToolDeckItemMode::Tool, false),
                MkTool("Reapply", ToolDeckSymbol::RefreshCw, "Re-scatter with the current settings", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "select", "Select", 2, {
                MkTool("Select", ToolDeckSymbol::MousePointer2, "Select plants", "Q", ToolDeckItemMode::Tool, false),
                MkTool("Lasso", ToolDeckSymbol::Lasso, "Lasso plants", "", ToolDeckItemMode::Tool, false),
                MkTool("Select species", ToolDeckSymbol::Boxes, "Select every plant of this species", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "species", "Species", 1, {
                MkTool("Grass", ToolDeckSymbol::Sprout, "Grass and tufts", "", ToolDeckItemMode::Tool, false),
                MkTool("Shrub", ToolDeckSymbol::Shrub, "Bushes", "", ToolDeckItemMode::Tool, false),
                MkTool("Flowers", ToolDeckSymbol::Flower2, "Flowers", "", ToolDeckItemMode::Tool, false),
                MkTool("Canopy", ToolDeckSymbol::Umbrella, "Large canopy plants", "", ToolDeckItemMode::Tool, false),
                MkTool("Leaf litter", ToolDeckSymbol::Leaf, "Fallen leaves", "", ToolDeckItemMode::Tool, false),
                MkTool("Rocks", ToolDeckSymbol::Mountain, "Pebbles and rocks", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "scatter", "Scatter", 2, {
                MkTool("Density", ToolDeckSymbol::Grid2x2, "Plants per square metre", "", ToolDeckItemMode::Tool, false),
                MkTool("Scale jitter", ToolDeckSymbol::Scaling, "Random size", "", ToolDeckItemMode::Tool, false),
                MkTool("Turn jitter", ToolDeckSymbol::Rotate3d, "Random rotation", "", ToolDeckItemMode::Tool, false),
                MkTool("Follow slope", ToolDeckSymbol::Mountain, "Lean with the ground", "", ToolDeckItemMode::Toggle, true),
                MkTool("Spacing", ToolDeckSymbol::Ruler, "Minimum gap", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "wind", "Wind", 3, {
                MkTool("Sway", ToolDeckSymbol::Wind, "Plants sway in the wind", "", ToolDeckItemMode::Toggle, true),
                MkTool("Gust", ToolDeckSymbol::Tornado, "Gust strength", "", ToolDeckItemMode::Tool, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Hair";
        Ws.Label      = "Hair & fur";
        Ws.Symbol     = ToolDeckSymbol::Waves;
        Ws.Shelf      = "World";
        Ws.Note       = "Groom strands and guides";
        Ws.Plugin     = false;
        Ws.Deferred   = true;
        Ws.DebugViews = { "Lit", "Guides", "Density", "Length", "Roots" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "groom", "Groom", 1, {
                MkTool("Comb", ToolDeckSymbol::Brush, "Comb strands along the stroke", "C", ToolDeckItemMode::Tool, false),
                MkTool("Cut", ToolDeckSymbol::Scissors, "Trim strands", "X", ToolDeckItemMode::Tool, false),
                MkTool("Length", ToolDeckSymbol::Ruler, "Grow or shrink", "L", ToolDeckItemMode::Tool, false),
                MkTool("Puff", ToolDeckSymbol::Cloud, "Lift strands off the skin", "", ToolDeckItemMode::Tool, false),
                MkTool("Smooth", ToolDeckSymbol::Waves, "Relax kinks", "", ToolDeckItemMode::Tool, false),
                MkTool("Clump", ToolDeckSymbol::Merge, "Gather strands together", "", ToolDeckItemMode::Tool, false),
                MkTool("Curl", ToolDeckSymbol::RefreshCw, "Twist strands", "", ToolDeckItemMode::Tool, false),
                MkTool("Frizz", ToolDeckSymbol::Zap, "Add noise", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "guides", "Guides", 2, {
                MkTool("Add guide", ToolDeckSymbol::Plus, "Click the skin to add a guide", "", ToolDeckItemMode::Tool, false),
                MkTool("Delete guide", ToolDeckSymbol::Minus, "Click a guide to delete it", "", ToolDeckItemMode::Tool, false),
                MkTool("Select guides", ToolDeckSymbol::MousePointer2, "Select guides", "Q", ToolDeckItemMode::Tool, false),
                MkTool("Lock roots", ToolDeckSymbol::Lock, "Keep roots fixed", "", ToolDeckItemMode::Toggle, true),
                MkTool("Density", ToolDeckSymbol::Grid2x2, "Strands per square centimetre", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "dynamics", "Dynamics", 3, {
                MkTool("Stiffness", ToolDeckSymbol::Gauge, "Root to tip stiffness", "", ToolDeckItemMode::Tool, false),
                MkTool("Gravity", ToolDeckSymbol::ArrowDown, "Strands hang with gravity", "", ToolDeckItemMode::Toggle, true),
                MkTool("Collide", ToolDeckSymbol::Shield, "Strands collide with the body", "", ToolDeckItemMode::Toggle, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Landscape";
        Ws.Label      = "Landscape";
        Ws.Symbol     = ToolDeckSymbol::Mountain;
        Ws.Shelf      = "World";
        Ws.Note       = "Sculpt and paint terrain";
        Ws.Plugin     = false;
        Ws.Deferred   = true;
        Ws.DebugViews = { "Lit", "Height", "Slope", "Layers", "Tiles", "Wireframe" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "sculpt", "Sculpt", 1, {
                MkTool("Raise", ToolDeckSymbol::ArrowUp, "Raise the ground", "R", ToolDeckItemMode::Tool, false),
                MkTool("Lower", ToolDeckSymbol::ArrowDown, "Lower the ground", "", ToolDeckItemMode::Tool, false),
                MkTool("Smooth", ToolDeckSymbol::Waves, "Smooth bumps", "S", ToolDeckItemMode::Tool, false),
                MkTool("Flatten", ToolDeckSymbol::Minus, "Flatten to the clicked height", "F", ToolDeckItemMode::Tool, false),
                MkTool("Ramp", ToolDeckSymbol::TrendingUp, "Click two points for a ramp", "", ToolDeckItemMode::Tool, false),
                MkTool("Erode", ToolDeckSymbol::Droplets, "Water erosion", "", ToolDeckItemMode::Tool, false),
                MkTool("Noise", ToolDeckSymbol::Dices, "Add noise", "", ToolDeckItemMode::Tool, false),
                MkTool("Steps", ToolDeckSymbol::Layers, "Cut terraces", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "layers", "Paint layers", 1, {
                MkTool("Paint layer", ToolDeckSymbol::Brush, "Paint grass, rock, sand", "B", ToolDeckItemMode::Tool, false),
                MkTool("Erase layer", ToolDeckSymbol::Eraser, "Remove a layer", "", ToolDeckItemMode::Tool, false),
                MkTool("Smooth weights", ToolDeckSymbol::Blend, "Soften layer borders", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "tiles", "Tiles", 3, {
                MkTool("Add tile", ToolDeckSymbol::SquarePlus, "Click beside the edge to add a tile", "", ToolDeckItemMode::Tool, false),
                MkTool("Remove tile", ToolDeckSymbol::SquareMinus, "Click a tile to remove it", "", ToolDeckItemMode::Tool, false),
                MkTool("Resize", ToolDeckSymbol::Expand, "Change the tile resolution", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "paths", "Paths", 2, {
                MkTool("Road", ToolDeckSymbol::Route, "Lay a road that flattens the ground", "", ToolDeckItemMode::Tool, false),
                MkTool("River", ToolDeckSymbol::Spline, "Carve a river bed", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "io", "Heightfield", 4, {
                MkTool("Import heights", ToolDeckSymbol::Mountain, "Load a heightfield", "", ToolDeckItemMode::Command, false),
                MkTool("Export heights", ToolDeckSymbol::Download, "Save the heightfield", "", ToolDeckItemMode::Command, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Spline";
        Ws.Label      = "Spline";
        Ws.Symbol     = ToolDeckSymbol::Spline;
        Ws.Shelf      = "World";
        Ws.Note       = "Curves, paths and profiles";
        Ws.Plugin     = false;
        Ws.Deferred   = true;
        Ws.DebugViews = { "Lit", "Points", "Tangents", "Normals", "Length" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "create", "Create", 1, {
                MkTool("Pen", ToolDeckSymbol::PenTool, "Click to add points, drag for curves", "P", ToolDeckItemMode::Tool, false),
                MkTool("Curve", ToolDeckSymbol::Spline, "Smooth curve through clicks", "", ToolDeckItemMode::Tool, false),
                MkTool("Line", ToolDeckSymbol::Slash, "Straight segment", "", ToolDeckItemMode::Tool, false),
                MkTool("Circle", ToolDeckSymbol::Circle, "Drag a circle", "", ToolDeckItemMode::Tool, false),
                MkTool("Helix", ToolDeckSymbol::InfinityLoop, "Drag a helix", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "points", "Points", 1, {
                MkTool("Select points", ToolDeckSymbol::MousePointer2, "Select points", "Q", ToolDeckItemMode::Tool, false),
                MkTool("Add point", ToolDeckSymbol::CirclePlus, "Click a segment to insert", "", ToolDeckItemMode::Tool, false),
                MkTool("Delete point", ToolDeckSymbol::CircleMinus, "Click a point to remove it", "", ToolDeckItemMode::Tool, false),
                MkTool("Corner · smooth", ToolDeckSymbol::Diamond, "Toggle the point type", "", ToolDeckItemMode::Tool, false),
                MkTool("Tangent", ToolDeckSymbol::MoveDiagonal, "Drag tangent handles", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "ops", "Operations", 2, {
                MkTool("Split", ToolDeckSymbol::Scissors, "Cut at the selected point", "", ToolDeckItemMode::Command, false),
                MkTool("Join", ToolDeckSymbol::Merge, "Join two ends", "", ToolDeckItemMode::Command, false),
                MkTool("Reverse", ToolDeckSymbol::ArrowLeftRight, "Reverse direction", "", ToolDeckItemMode::Command, false),
                MkTool("Closed", ToolDeckSymbol::CircleDot, "Close the loop", "", ToolDeckItemMode::Toggle, false),
                MkTool("Resample", ToolDeckSymbol::Ruler, "Even spacing", "", ToolDeckItemMode::Command, false),
            } },
            ToolDeckGroupSpec{ "along", "Along the spline", 3, {
                MkTool("Extrude profile", ToolDeckSymbol::Cylinder, "Sweep a profile along", "", ToolDeckItemMode::Tool, false),
                MkTool("Distribute", ToolDeckSymbol::Copy, "Place copies along", "", ToolDeckItemMode::Tool, false),
                MkTool("Road profile", ToolDeckSymbol::Route, "Road with kerbs", "", ToolDeckItemMode::Tool, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "LOD";
        Ws.Label      = "LOD";
        Ws.Symbol     = ToolDeckSymbol::Layers;
        Ws.Shelf      = "Optimise";
        Ws.Note       = "Clusters, levels and screen error";
        Ws.Plugin     = false;
        Ws.Deferred   = true;
        Ws.DebugViews = { "Lit", "Clusters", "Levels", "Error", "Triangles" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "clusters", "Clusters", 1, {
                MkTool("Build clusters", ToolDeckSymbol::Boxes, "Split the surface into clusters", "", ToolDeckItemMode::Command, false),
                MkTool("Cluster size", ToolDeckSymbol::Grid2x2, "Triangles per cluster", "", ToolDeckItemMode::Tool, false),
                MkTool("Show clusters", ToolDeckSymbol::Shapes, "Tint each cluster", "", ToolDeckItemMode::Toggle, true),
            } },
            ToolDeckGroupSpec{ "levels", "Levels", 1, {
                MkTool("Build levels", ToolDeckSymbol::Layers, "Simplify into nested levels", "", ToolDeckItemMode::Command, false),
                MkTool("Level", ToolDeckSymbol::ListOrdered, "Pick a level to view", "", ToolDeckItemMode::Tool, false),
                MkTool("Screen error", ToolDeckSymbol::Gauge, "Drag the pixel error budget", "", ToolDeckItemMode::Tool, false),
                MkTool("Budget", ToolDeckSymbol::Target, "Triangle budget", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "compare", "Compare", 2, {
                MkTool("Split view", ToolDeckSymbol::Columns2, "Source beside the level", "", ToolDeckItemMode::Toggle, false),
                MkTool("Error heat", ToolDeckSymbol::Thermometer, "Tint by deviation", "", ToolDeckItemMode::Toggle, false),
                MkTool("Wireframe", ToolDeckSymbol::Hexagon, "Show edges", "", ToolDeckItemMode::Toggle, false),
            } },
            ToolDeckGroupSpec{ "impostor", "Impostor", 3, {
                MkTool("Capture views", ToolDeckSymbol::Camera, "Capture views for an impostor", "", ToolDeckItemMode::Command, false),
                MkTool("Impostor", ToolDeckSymbol::Image, "Use the impostor far away", "", ToolDeckItemMode::Toggle, false),
            } },
            ToolDeckGroupSpec{ "output", "Output", 2, {
                MkTool("Bake", ToolDeckSymbol::Flame, "Bake the levels", "", ToolDeckItemMode::Command, false),
                MkTool("Export", ToolDeckSymbol::Download, "Write the LOD levels", "", ToolDeckItemMode::Command, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
    {
        ToolDeckWorkspaceSpec Ws {};
        Ws.Key        = "Tyre";
        Ws.Label      = "Tyre";
        Ws.Symbol     = ToolDeckSymbol::Disc;
        Ws.Shelf      = "Plugins";
        Ws.Note       = "Plugin · profile, tread and sidewall";
        Ws.Plugin     = true;
        Ws.Deferred   = true;
        Ws.DebugViews = { "Lit", "Tread depth", "Contact patch", "Wear", "Sidewall" };
        Ws.Groups     = {
            ToolDeckGroupSpec{ "profile", "Profile", 1, {
                MkTool("Section width", ToolDeckSymbol::MoveHorizontal, "Drag the shoulder out", "", ToolDeckItemMode::Tool, false),
                MkTool("Aspect", ToolDeckSymbol::RectangleVertical, "Sidewall height as a share of width", "", ToolDeckItemMode::Tool, false),
                MkTool("Rim size", ToolDeckSymbol::Circle, "Rim diameter", "", ToolDeckItemMode::Tool, false),
                MkTool("Shoulder", ToolDeckSymbol::Spline, "Drag the shoulder curve", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "tread", "Tread", 1, {
                MkTool("Pattern", ToolDeckSymbol::Grid2x2, "Pick a tread pattern", "P", ToolDeckItemMode::Tool, false),
                MkTool("Groove", ToolDeckSymbol::Minus, "Cut a circumferential groove", "G", ToolDeckItemMode::Tool, false),
                MkTool("Sipe", ToolDeckSymbol::Slash, "Cut thin sipes", "", ToolDeckItemMode::Tool, false),
                MkTool("Block", ToolDeckSymbol::Square, "Shape tread blocks", "", ToolDeckItemMode::Tool, false),
                MkTool("Pitch", ToolDeckSymbol::RotateCw, "Vary the pitch around the tyre", "", ToolDeckItemMode::Tool, false),
                MkTool("Directional", ToolDeckSymbol::ArrowRight, "Tread runs one way", "", ToolDeckItemMode::Toggle, false),
            } },
            ToolDeckGroupSpec{ "sidewall", "Sidewall", 2, {
                MkTool("Lettering", ToolDeckSymbol::Type, "Raised sidewall text", "", ToolDeckItemMode::Tool, false),
                MkTool("Logo", ToolDeckSymbol::Image, "Stamp a logo", "", ToolDeckItemMode::Tool, false),
                MkTool("Bead", ToolDeckSymbol::CircleDot, "Bead seat profile", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "wear", "Wear", 3, {
                MkTool("Wear", ToolDeckSymbol::Eraser, "Brush tread wear", "", ToolDeckItemMode::Tool, false),
                MkTool("Puncture", ToolDeckSymbol::Target, "Click to add a puncture", "", ToolDeckItemMode::Tool, false),
                MkTool("Flat spot", ToolDeckSymbol::Square, "Flat spot from braking", "", ToolDeckItemMode::Tool, false),
            } },
            ToolDeckGroupSpec{ "fit", "Fit", 2, {
                MkTool("Mount on rim", ToolDeckSymbol::Disc, "Seat the tyre on the selected rim", "", ToolDeckItemMode::Command, false),
                MkTool("Pressure", ToolDeckSymbol::Gauge, "Inflation pressure", "", ToolDeckItemMode::Tool, false),
                MkTool("Contact patch", ToolDeckSymbol::Footprints, "Show the road contact", "", ToolDeckItemMode::Toggle, false),
                MkTool("Export", ToolDeckSymbol::Download, "Write the tyre", "", ToolDeckItemMode::Command, false),
            } },
        };
        OutWorkspaces.push_back(std::move(Ws));
    }
}

[[nodiscard]] const std::vector<VectorIconRepository::Contour>& QuerySymbolContours(ToolDeckSymbol Symbol) noexcept
{
    constexpr std::size_t TotalCount = static_cast<std::size_t>(ToolDeckSymbol::Count);
    static std::array<std::vector<VectorIconRepository::Contour>, TotalCount> CachedContours {};
    static std::array<bool, TotalCount>                                       Initialized    {};

    const std::size_t Index = std::min<std::size_t>(static_cast<std::size_t>(Symbol), TotalCount - 1u);
    if (!Initialized[Index])
    {
        CachedContours[Index] = VectorIconRepository::FlattenSvgPath(kSymbolSvgPaths[Index]);
        Initialized[Index]    = true;
    }
    return CachedContours[Index];
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                             STATIC ICON & FOLD UTILITIES
//------------------------------------------------------------------------------------------------------------------------

void ToolDeckBar::ConstructIcon(
    PixelSpace&    Surface,
    ToolDeckSymbol Symbol,
    Point2D        TopLeft,
    float          SizePx,
    ColorRgba      Ink,
    float          ViewBoxStrokeWidth) noexcept
{
    if (SizePx <= 1.0f || Ink.Alpha == 0u)
    {
        return;
    }
    const float Scale     = SizePx / 24.0f;
    const float Thickness = std::max(1.0f, ViewBoxStrokeWidth * Scale);

    std::vector<Point2D> Scaled;
    for (const VectorIconRepository::Contour& PathContour : QuerySymbolContours(Symbol))
    {
        if (PathContour.Points.empty())
        {
            continue;
        }
        Scaled.clear();
        Scaled.reserve(PathContour.Points.size());
        for (const Point2D& Pt : PathContour.Points)
        {
            Scaled.push_back({ TopLeft.X + Pt.X * Scale, TopLeft.Y + Pt.Y * Scale });
        }

        const float Dx      = Scaled.back().X - Scaled.front().X;
        const float Dy      = Scaled.back().Y - Scaled.front().Y;
        const float DeltaSq = Dx * Dx + Dy * Dy;
        if (Scaled.size() == 1u || (Scaled.size() == 2u && DeltaSq < 0.04f))
        {
            Surface.FillCircle(Scaled[0], std::max(0.75f, 0.55f * Thickness), Ink);
            continue;
        }

        Surface.StrokePolyline(Scaled, Ink, Thickness, PathContour.Closed);
    }
}

float ToolDeckBar::ComputeCapsuleWidth(uint32_t ToolCount) noexcept
{
    if (ToolCount == 0u)
    {
        return CapsulePadPx * 2.0f + ButtonSizePx;
    }
    return CapsulePadPx * 2.0f +
           static_cast<float>(ToolCount) * ButtonSizePx +
           static_cast<float>(ToolCount - 1u) * ButtonGapPx;
}

ToolDeckFoldPlan ToolDeckBar::PlanFolds(std::span<const ToolDeckGroupSpec> Groups, float AvailableRoomPx)
{
    ToolDeckFoldPlan Plan {};
    const std::size_t GroupCount = Groups.size();
    Plan.FoldedGroups.assign(GroupCount, false);
    if (GroupCount == 0u)
    {
        Plan.ShownGroupCount = 0u;
        return Plan;
    }

    auto ComputeSpanWidth = [&](std::size_t Count) noexcept -> float
    {
        float Sum = 0.0f;
        const std::size_t Limit = std::min(Count, GroupCount);
        for (std::size_t At = 0u; At < Limit; ++At)
        {
            const uint32_t ToolsShown = Plan.FoldedGroups[At]
                ? 1u
                : std::max<uint32_t>(1u, static_cast<uint32_t>(Groups[At].Tools.size()));
            Sum += ComputeCapsuleWidth(ToolsShown);
            if (At > 0u)
            {
                Sum += GroupBetweenPx;
            }
        }
        return Sum;
    };

    std::vector<std::size_t> Order;
    Order.reserve(GroupCount);
    for (std::size_t At = 0u; At < GroupCount; ++At)
    {
        if (Groups[At].Tools.size() > 1u)
        {
            Order.push_back(At);
        }
    }
    std::sort(
        Order.begin(),
        Order.end(),
        [&](std::size_t A, std::size_t B) noexcept
        {
            if (Groups[A].Rank != Groups[B].Rank)
            {
                return Groups[B].Rank < Groups[A].Rank;
            }
            return B < A;
        });

    for (std::size_t GroupIdx : Order)
    {
        if (ComputeSpanWidth(GroupCount) <= AvailableRoomPx)
        {
            break;
        }
        Plan.FoldedGroups[GroupIdx] = true;
    }

    for (auto It = Order.rbegin(); It != Order.rend(); ++It)
    {
        const std::size_t GroupIdx = *It;
        if (!Plan.FoldedGroups[GroupIdx])
        {
            continue;
        }
        Plan.FoldedGroups[GroupIdx] = false;
        if (ComputeSpanWidth(GroupCount) > AvailableRoomPx)
        {
            Plan.FoldedGroups[GroupIdx] = true;
        }
    }

    std::size_t Shown = GroupCount;
    const float SingleOverflowW = ComputeCapsuleWidth(1u);
    while (Shown > 1u &&
           ComputeSpanWidth(GroupCount) > AvailableRoomPx &&
           (ComputeSpanWidth(Shown) + GroupBetweenPx + SingleOverflowW > AvailableRoomPx))
    {
        --Shown;
    }
    if (Shown < GroupCount && ComputeSpanWidth(GroupCount) <= AvailableRoomPx)
    {
        Shown = GroupCount;
    }
    Plan.ShownGroupCount = static_cast<uint32_t>(Shown);
    return Plan;
}

//------------------------------------------------------------------------------------------------------------------------
//                                           LIFECYCLE & STATE MANAGEMENT
//------------------------------------------------------------------------------------------------------------------------

ToolDeckBar::ToolDeckBar()
{
    PopulateBuiltInToolDeck(Shelves, Workspaces);
    PinnedKeys = { "Scene", "UV", "Material" };
    for (const ToolDeckWorkspaceSpec& Ws : Workspaces)
    {
        (void)EnsureMemory(Ws);
    }
}

void ToolDeckBar::RegisterWorkspace(ToolDeckWorkspaceSpec Workspace)
{
    for (const ToolDeckWorkspaceSpec& Existing : Workspaces)
    {
        if (Existing.Key == Workspace.Key)
        {
            return;
        }
    }
    if (Workspace.Shelf.empty())
    {
        Workspace.Shelf = "Plugins";
    }
    if (Workspace.DebugViews.empty())
    {
        Workspace.DebugViews.push_back("Lit");
    }
    (void)EnsureMemory(Workspace);
    Workspaces.push_back(std::move(Workspace));
}

const ToolDeckWorkspaceSpec* ToolDeckBar::FindWorkspace(std::string_view WorkspaceKey) const noexcept
{
    for (const ToolDeckWorkspaceSpec& Ws : Workspaces)
    {
        if (Ws.Key == WorkspaceKey)
        {
            return &Ws;
        }
    }
    return nullptr;
}

const ToolDeckWorkspaceSpec& ToolDeckBar::InspectCurrentWorkspace() const noexcept
{
    if (const ToolDeckWorkspaceSpec* Found = FindWorkspace(CurrentWorkspaceKey))
    {
        return *Found;
    }
    return Workspaces.front();
}

ToolDeckBar::WorkspaceMemory& ToolDeckBar::EnsureMemory(const ToolDeckWorkspaceSpec& Workspace)
{
    auto It = Memories.find(Workspace.Key);
    if (It != Memories.end())
    {
        return It->second;
    }

    WorkspaceMemory Mem {};
    for (const ToolDeckGroupSpec& Group : Workspace.Groups)
    {
        for (const ToolDeckToolSpec& Tool : Group.Tools)
        {
            const std::string FullId = MakeFullToolId(Group.Key, Tool.Key);
            if (Tool.Mode == ToolDeckItemMode::Tool && Mem.ActiveId.empty())
            {
                Mem.ActiveId = FullId;
            }
            else if (Tool.Mode == ToolDeckItemMode::Toggle)
            {
                Mem.Toggled[FullId] = Tool.DefaultOn;
            }
        }
    }
    Mem.ActiveDebug = Workspace.DebugViews.empty() ? std::string("Lit") : Workspace.DebugViews.front();
    auto [InsertedIt, _] = Memories.emplace(Workspace.Key, std::move(Mem));
    return InsertedIt->second;
}

const ToolDeckBar::WorkspaceMemory* ToolDeckBar::FindMemory(std::string_view WorkspaceKey) const noexcept
{
    const std::string LookupKey(WorkspaceKey.empty() ? CurrentWorkspaceKey : WorkspaceKey);
    const auto It = Memories.find(LookupKey);
    return (It != Memories.end()) ? &It->second : nullptr;
}

bool ToolDeckBar::ConfigureCurrentWorkspace(std::string_view WorkspaceKey, bool EmitCallback)
{
    const ToolDeckWorkspaceSpec* Target = FindWorkspace(WorkspaceKey);
    if (Target == nullptr)
    {
        return false;
    }
    const bool Changed = (CurrentWorkspaceKey != Target->Key);
    CurrentWorkspaceKey = Target->Key;
    WorkspaceMemory& Mem = EnsureMemory(*Target);
    CloseAllOverlays();
    HoverToolFullId.clear();
    HoverElapsedSeconds = 0.0f;
    if (Changed)
    {
        SweepTimerSeconds = 0.70f;
    }

    if (EmitCallback && OnEvent)
    {
        ToolDeckEvent Ev {};
        Ev.Topic        = ToolDeckTopic::Workspace;
        Ev.WorkspaceKey = Target->Key;
        Ev.DebugView    = Mem.ActiveDebug;
        Ev.GroupKey     = std::string(QueryActiveGroupKey(Target->Key));
        Ev.ToolKey      = std::string(QueryActiveToolKey(Target->Key));
        OnEvent(Ev);
    }
    return true;
}

void ToolDeckBar::SetActiveToolSilent(
    std::string_view WorkspaceKey,
    std::string_view GroupKey,
    std::string_view ToolKey)
{
    const ToolDeckWorkspaceSpec* Ws = FindWorkspace(WorkspaceKey.empty() ? CurrentWorkspaceKey : WorkspaceKey);
    if (Ws == nullptr)
    {
        return;
    }
    WorkspaceMemory& Mem = EnsureMemory(*Ws);
    Mem.ActiveId = MakeFullToolId(GroupKey, ToolKey);
    Mem.Faces[std::string(GroupKey)] = std::string(ToolKey);
}

void ToolDeckBar::SetToolToggledSilent(
    std::string_view WorkspaceKey,
    std::string_view GroupKey,
    std::string_view ToolKey,
    bool             Enabled)
{
    const ToolDeckWorkspaceSpec* Ws = FindWorkspace(WorkspaceKey.empty() ? CurrentWorkspaceKey : WorkspaceKey);
    if (Ws == nullptr)
    {
        return;
    }
    WorkspaceMemory& Mem = EnsureMemory(*Ws);
    Mem.Toggled[MakeFullToolId(GroupKey, ToolKey)] = Enabled;
}

void ToolDeckBar::SetDebugViewSilent(std::string_view WorkspaceKey, std::string_view DebugView)
{
    const ToolDeckWorkspaceSpec* Ws = FindWorkspace(WorkspaceKey.empty() ? CurrentWorkspaceKey : WorkspaceKey);
    if (Ws == nullptr || DebugView.empty())
    {
        return;
    }
    WorkspaceMemory& Mem = EnsureMemory(*Ws);
    Mem.ActiveDebug = std::string(DebugView);
}

bool ToolDeckBar::RunTool(std::string_view GroupKey, std::string_view ToolKey, bool EmitCallback)
{
    const ToolDeckWorkspaceSpec& Ws = InspectCurrentWorkspace();
    for (const ToolDeckGroupSpec& Group : Ws.Groups)
    {
        if (Group.Key != GroupKey)
        {
            continue;
        }
        for (const ToolDeckToolSpec& Tool : Group.Tools)
        {
            if (Tool.Key == ToolKey)
            {
                ExecuteToolInternal(Ws, Group, Tool, EmitCallback);
                return true;
            }
        }
    }
    return false;
}

void ToolDeckBar::TogglePin(std::string_view WorkspaceKey)
{
    const auto It = std::find(PinnedKeys.begin(), PinnedKeys.end(), WorkspaceKey);
    if (It != PinnedKeys.end())
    {
        if (PinnedKeys.size() > 1u)
        {
            PinnedKeys.erase(It);
        }
    }
    else if (FindWorkspace(WorkspaceKey) != nullptr)
    {
        PinnedKeys.emplace_back(WorkspaceKey);
    }
}

std::string_view ToolDeckBar::QueryActiveGroupKey(std::string_view WorkspaceKey) const noexcept
{
    const WorkspaceMemory* Mem = FindMemory(WorkspaceKey);
    if (Mem == nullptr || Mem->ActiveId.empty())
    {
        return {};
    }
    const std::size_t Slash = Mem->ActiveId.find('/');
    return (Slash == std::string::npos) ? std::string_view{} : std::string_view(Mem->ActiveId).substr(0u, Slash);
}

std::string_view ToolDeckBar::QueryActiveToolKey(std::string_view WorkspaceKey) const noexcept
{
    const WorkspaceMemory* Mem = FindMemory(WorkspaceKey);
    if (Mem == nullptr || Mem->ActiveId.empty())
    {
        return {};
    }
    const std::size_t Slash = Mem->ActiveId.find('/');
    return (Slash == std::string::npos) ? std::string_view(Mem->ActiveId) : std::string_view(Mem->ActiveId).substr(Slash + 1u);
}

bool ToolDeckBar::QueryToolToggled(
    std::string_view WorkspaceKey,
    std::string_view GroupKey,
    std::string_view ToolKey) const noexcept
{
    const WorkspaceMemory* Mem = FindMemory(WorkspaceKey);
    if (Mem == nullptr)
    {
        return false;
    }
    const auto It = Mem->Toggled.find(MakeFullToolId(GroupKey, ToolKey));
    return (It != Mem->Toggled.end()) ? It->second : false;
}

std::string_view ToolDeckBar::QueryDebugView(std::string_view WorkspaceKey) const noexcept
{
    const WorkspaceMemory* Mem = FindMemory(WorkspaceKey);
    if (Mem != nullptr && !Mem->ActiveDebug.empty())
    {
        return Mem->ActiveDebug;
    }
    const ToolDeckWorkspaceSpec* Ws = FindWorkspace(WorkspaceKey.empty() ? CurrentWorkspaceKey : WorkspaceKey);
    if (Ws != nullptr && !Ws->DebugViews.empty())
    {
        return Ws->DebugViews.front();
    }
    return "Lit";
}

bool ToolDeckBar::QueryAnimating() const noexcept
{
    return SweepTimerSeconds > 0.0f || !CommandFlashTimers.empty() || !HoldStackGroupKey.empty();
}

void ToolDeckBar::OpenWorkspacePicker() noexcept
{
    if (PickerOpen)
    {
        PickerOpen                = false;
        PickerSearchBuffer.Active = false;
        return;
    }
    FlyoutOpen          = false;
    DebugMenuOpen       = false;
    HoverToolFullId.clear();
    HoverElapsedSeconds = 0.0f;
    PickerOpen          = true;
    PickerAnchorSpot    = { WorkspaceButtonBounds.X, WorkspaceButtonBounds.Bottom() + 8.0f };
    PickerSearchBuffer.Begin("");
    PickerSearchBuffer.Active = true;
    LastPickerQuery.clear();
    PickerHighlightIdx = 0u;
    PickerScrollY      = 0.0f;
}

void ToolDeckBar::CloseAllOverlays() noexcept
{
    PickerOpen                = false;
    PickerSearchBuffer.Active = false;
    FlyoutOpen                = false;
    DebugMenuOpen             = false;
    LastOverlayBounds         = {};
}

void ToolDeckBar::ExecuteToolInternal(
    const ToolDeckWorkspaceSpec& Workspace,
    const ToolDeckGroupSpec&     Group,
    const ToolDeckToolSpec&      Tool,
    bool                         EmitCallback)
{
    WorkspaceMemory&  Mem    = EnsureMemory(Workspace);
    const std::string FullId = MakeFullToolId(Group.Key, Tool.Key);
    Mem.Faces[Group.Key]     = Tool.Key;

    bool ResultingToggle = false;
    if (Tool.Mode == ToolDeckItemMode::Tool)
    {
        Mem.ActiveId = FullId;
    }
    else if (Tool.Mode == ToolDeckItemMode::Toggle)
    {
        ResultingToggle     = !Mem.Toggled[FullId];
        Mem.Toggled[FullId] = ResultingToggle;
    }
    else if (Tool.Mode == ToolDeckItemMode::Command)
    {
        CommandFlashTimers[Workspace.Key + ":" + FullId] = 0.45f;
    }

    if (EmitCallback && OnEvent)
    {
        ToolDeckEvent Ev {};
        Ev.Topic        = ToolDeckTopic::Tool;
        Ev.WorkspaceKey = Workspace.Key;
        Ev.GroupKey     = Group.Key;
        Ev.ToolKey      = Tool.Key;
        Ev.Label        = Tool.Label;
        Ev.Mode         = Tool.Mode;
        Ev.ToggledOn    = ResultingToggle;
        Ev.DebugView    = Mem.ActiveDebug;
        OnEvent(Ev);
    }
}

void ToolDeckBar::ProcessKeyboardShortcuts(
    const ToolDeckWorkspaceSpec& Workspace,
    const PaneInputReading&      Input)
{
    const bool HasImGui = (ImGui::GetCurrentContext() != nullptr);
    if (HasImGui && ImGui::GetIO().WantTextInput)
    {
        return;
    }
    if (Input.SecondaryDown || Input.PrimaryPointer.Down || Input.MiddleDown || Input.AltHeld)
    {
        return;
    }

    const bool CtrlHeld = Input.ControlHeld || (HasImGui && (ImGui::GetIO().KeyCtrl || ImGui::GetIO().KeySuper));

    if (CtrlHeld)
    {
        if (HasImGui)
        {
            for (int Digit = 1; Digit <= 9; ++Digit)
            {
                const ImGuiKey KeyEnum = static_cast<ImGuiKey>(ImGuiKey_1 + (Digit - 1));
                if (ImGui::IsKeyPressed(KeyEnum, false))
                {
                    const std::size_t PinSlot = static_cast<std::size_t>(Digit - 1);
                    if (PinSlot < PinnedKeys.size())
                    {
                        (void)ConfigureCurrentWorkspace(PinnedKeys[PinSlot], true);
                    }
                    return;
                }
            }

            const bool CyclePrev = ImGui::IsKeyPressed(ImGuiKey_LeftBracket, false);
            const bool CycleNext = ImGui::IsKeyPressed(ImGuiKey_RightBracket, false);
            if (CyclePrev || CycleNext)
            {
                std::vector<std::string> Cycle = PinnedKeys;
                if (std::find(Cycle.begin(), Cycle.end(), CurrentWorkspaceKey) == Cycle.end())
                {
                    Cycle.push_back(CurrentWorkspaceKey);
                }
                if (!Cycle.empty())
                {
                    const auto        It     = std::find(Cycle.begin(), Cycle.end(), CurrentWorkspaceKey);
                    const std::size_t At     = (It != Cycle.end()) ? static_cast<std::size_t>(std::distance(Cycle.begin(), It)) : 0u;
                    const std::size_t NextAt = CycleNext ? ((At + 1u) % Cycle.size()) : ((At + Cycle.size() - 1u) % Cycle.size());
                    (void)ConfigureCurrentWorkspace(Cycle[NextAt], true);
                }
                return;
            }
        }
    }

    const bool BackquoteTyped = (!CtrlHeld && Input.TypedUtf8 == "`") ||
                                (!CtrlHeld && HasImGui && ImGui::IsKeyPressed(ImGuiKey_GraveAccent, false));
    if (BackquoteTyped)
    {
        OpenWorkspacePicker();
        return;
    }

    std::string PressedShortcut {};
    if (Input.ShortcutDuplicate)
    {
        PressedShortcut = "Ctrl+D";
    }
    else if (Input.ShortcutGroup)
    {
        PressedShortcut = "Ctrl+G";
    }
    else if (CtrlHeld && HasImGui && ImGui::IsKeyPressed(ImGuiKey_B, false))
    {
        PressedShortcut = "Ctrl+B";
    }
    else if (!CtrlHeld)
    {
        if (Input.DeletePressed)
        {
            PressedShortcut = "Del";
        }
        else if (Input.TabPressed)
        {
            PressedShortcut = "Tab";
        }
        else if (Input.EnterPressed)
        {
            PressedShortcut = "Enter";
        }
        else if (HasImGui && ImGui::IsKeyPressed(ImGuiKey_Space, false))
        {
            PressedShortcut = "Space";
        }
        else if (HasImGui)
        {
            for (int K = ImGuiKey_A; K <= ImGuiKey_Z; ++K)
            {
                if (ImGui::IsKeyPressed(static_cast<ImGuiKey>(K), false))
                {
                    PressedShortcut.push_back(static_cast<char>('A' + (K - ImGuiKey_A)));
                    break;
                }
            }
            if (PressedShortcut.empty())
            {
                for (int K = ImGuiKey_0; K <= ImGuiKey_9; ++K)
                {
                    if (ImGui::IsKeyPressed(static_cast<ImGuiKey>(K), false))
                    {
                        PressedShortcut.push_back(static_cast<char>('0' + (K - ImGuiKey_0)));
                        break;
                    }
                }
            }
        }
        else if (Input.TypedUtf8.size() == 1u)
        {
            const unsigned char Ch = static_cast<unsigned char>(Input.TypedUtf8[0]);
            if (Ch == ' ')
            {
                PressedShortcut = "Space";
            }
            else if (std::isalnum(Ch))
            {
                PressedShortcut.push_back(static_cast<char>(std::toupper(Ch)));
            }
        }
    }

    if (PressedShortcut.empty())
    {
        return;
    }

    for (const ToolDeckGroupSpec& Group : Workspace.Groups)
    {
        for (const ToolDeckToolSpec& Tool : Group.Tools)
        {
            if (!Tool.Shortcut.empty() && EqualsIgnoreCaseAscii(Tool.Shortcut, PressedShortcut))
            {
                ExecuteToolInternal(Workspace, Group, Tool, true);
                return;
            }
        }
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                              SINGLE-ROW DECK RENDERING
//------------------------------------------------------------------------------------------------------------------------

void ToolDeckBar::RenderDeckRow(
    PixelSpace&             Surface,
    Rectangle2D             DeckBounds,
    const PaneInputReading& Input,
    double                  DeltaSeconds,
    bool                    ExternalOverlayBlocking,
    bool                    SuppressKeyboardShortcuts)
{
    if (DeckBounds.Width <= 40.0f || DeckBounds.Height <= 20.0f || Workspaces.empty())
    {
        return;
    }

    LastDeckBounds = DeckBounds;
    const float Dt = static_cast<float>(std::clamp(DeltaSeconds, 0.0, 0.10));

    if (SweepTimerSeconds > 0.0f)
    {
        SweepTimerSeconds = std::max(0.0f, SweepTimerSeconds - Dt);
    }
    for (auto It = CommandFlashTimers.begin(); It != CommandFlashTimers.end();)
    {
        It->second -= Dt;
        if (It->second <= 0.0f)
        {
            It = CommandFlashTimers.erase(It);
        }
        else
        {
            ++It;
        }
    }

    if (Input.EscapePressed && QueryAnyOverlayOpen())
    {
        CloseAllOverlays();
    }

    const ToolDeckWorkspaceSpec& InitialWorkspace = InspectCurrentWorkspace();
    (void)EnsureMemory(InitialWorkspace);

    if (KeyboardShortcutsEnabled && !SuppressKeyboardShortcuts && !ExternalOverlayBlocking && !QueryAnyOverlayOpen())
    {
        ProcessKeyboardShortcuts(InitialWorkspace, Input);
    }

    const ToolDeckWorkspaceSpec& ActiveWorkspace = InspectCurrentWorkspace();
    WorkspaceMemory&             ActiveMem       = EnsureMemory(ActiveWorkspace);

    const Point2D Cursor          { Input.PrimaryPointer.X, Input.PrimaryPointer.Y };
    const bool    PointerEnabled  = Input.PrimaryPointer.Enabled && !ExternalOverlayBlocking;
    const bool    AnyDeckOverlay  = QueryAnyOverlayOpen();
    const bool    BlockDeckClicks = ExternalOverlayBlocking || AnyDeckOverlay;

    Surface.PushClip(DeckBounds);

    if (SweepTimerSeconds > 0.0f)
    {
        const float   Progress = 1.0f - (SweepTimerSeconds / 0.70f);
        const float   SweepX   = DeckBounds.X + (-0.30f + Progress * 1.15f) * DeckBounds.Width;
        const float   SweepW   = DeckBounds.Width * 0.42f;
        const uint8_t Alpha    = static_cast<uint8_t>(std::round(180.0f * (1.0f - Progress)));
        Surface.StrokeLine(
            { std::max(DeckBounds.X, SweepX), DeckBounds.Y + 0.5f },
            { std::min(DeckBounds.Right(), SweepX + SweepW), DeckBounds.Y + 0.5f },
            ColorRgba{ kAccentBlue.Red, kAccentBlue.Green, kAccentBlue.Blue, Alpha },
            1.0f);
    }

    const float LeftPad     = 12.0f;
    const float RightPad    = 12.0f;
    const float RowTopY     = DeckBounds.Y + 4.0f;
    const float CapsuleH    = 36.0f;
    const float CaptionTopY = RowTopY + CapsuleH + 2.0f;
    const bool  CompactDeck = (DeckBounds.Width <= 700.0f);
    const bool  WideDeck    = (DeckBounds.Width > 1040.0f);

    const ToolDeckThemePalette Pal = ResolveToolDeckPalette();

    // 1. Left Workspace Switcher Button (.td-workspace) + "WORKSPACE" caption
    float WsBtnW = 42.0f;
    if (!CompactDeck)
    {
        const float LabelW  = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 12.0f, ActiveWorkspace.Label);
        const float PluginW = ActiveWorkspace.Plugin ? 18.0f : 0.0f;
        WsBtnW = std::clamp(11.0f + 16.0f + 8.0f + LabelW + PluginW + 8.0f + 12.0f + 10.0f, 88.0f, 168.0f);
    }
    WorkspaceButtonBounds = { DeckBounds.X + LeftPad, RowTopY, WsBtnW, CapsuleH };
    {
        const bool WsHovered = PointerEnabled && !ExternalOverlayBlocking && WorkspaceButtonBounds.Contains(Cursor);
        Surface.FillRectangle(WorkspaceButtonBounds, WsHovered ? Pal.WorkspaceHoverBg : Pal.WorkspaceBg, 11.0f);
        Surface.StrokeRectangle(
            WorkspaceButtonBounds,
            PickerOpen ? kAccentBlue : (WsHovered ? Pal.BorderHover : Pal.BorderHairline),
            11.0f,
            1.0f);

        ConstructIcon(
            Surface,
            ActiveWorkspace.Symbol,
            { WorkspaceButtonBounds.X + (CompactDeck ? 9.0f : 11.0f), WorkspaceButtonBounds.Y + 10.0f },
            16.0f,
            Pal.PrimaryInk,
            1.7f);

        const float ChevronX = WorkspaceButtonBounds.Right() - 22.0f;
        if (!CompactDeck)
        {
            const float TextLeft  = WorkspaceButtonBounds.X + 35.0f;
            const float PluginPad = ActiveWorkspace.Plugin ? 18.0f : 0.0f;
            const float MaxTextW  = std::max(16.0f, ChevronX - PluginPad - 6.0f - TextLeft);
            WorkspaceAppearance::ConstructTruncatedText(
                Surface,
                FontWeightClass::Regular,
                { TextLeft, WorkspaceButtonBounds.Y + 10.5f },
                MaxTextW,
                12.0f,
                Pal.PrimaryInk,
                ActiveWorkspace.Label);

            if (ActiveWorkspace.Plugin)
            {
                ConstructIcon(
                    Surface,
                    ToolDeckSymbol::Puzzle,
                    { ChevronX - 15.0f, WorkspaceButtonBounds.Y + 13.0f },
                    10.0f,
                    Pal.MutedInk,
                    1.7f);
            }
        }

        ConstructIcon(
            Surface,
            PickerOpen ? ToolDeckSymbol::ChevronUp : ToolDeckSymbol::ChevronDown,
            { ChevronX, WorkspaceButtonBounds.Y + 12.0f },
            12.0f,
            PickerOpen ? kAccentBlue : Pal.MutedInk,
            1.8f);

        ConstructTrackedCaption(
            Surface,
            CompactDeck
                ? Rectangle2D{ WorkspaceButtonBounds.X - 4.0f, CaptionTopY, WorkspaceButtonBounds.Width + 8.0f, 10.0f }
                : Rectangle2D{ WorkspaceButtonBounds.X + 12.0f, CaptionTopY, WorkspaceButtonBounds.Width - 12.0f, 10.0f },
            Pal.CaptionIdleInk,
            "Workspace",
            !CompactDeck);

        if (WsHovered && Input.PrimaryPointer.Pressed)
        {
            OpenWorkspacePicker();
        }
    }

    // 2. Vertical Divider (.td-divider: 1x28 px)
    const float DividerX = WorkspaceButtonBounds.Right() + 10.0f;
    Surface.StrokeLine(
        { DividerX, RowTopY + 4.0f },
        { DividerX, RowTopY + 32.0f },
        Pal.BorderHairline,
        1.0f);

    // 3. Right Debug View Selector (.td-view: 134x36) + optional Active-Tool Readout (.td-readout: 196x36 on wide docks)
    const float DebugW = std::min(134.0f, std::max(84.0f, DeckBounds.Width * 0.22f));
    DebugButtonBounds  = { DeckBounds.Right() - RightPad - DebugW, RowTopY, DebugW, CapsuleH };
    const float       ReadoutW = WideDeck ? 196.0f : 0.0f;
    const Rectangle2D ReadoutBounds{
        DebugButtonBounds.X - (WideDeck ? (GroupBetweenPx + ReadoutW) : 0.0f),
        RowTopY,
        ReadoutW,
        CapsuleH
    };

    const float GroupsLeftX  = DividerX + 10.0f;
    const float GroupsRightX = (WideDeck ? ReadoutBounds.X : DebugButtonBounds.X) - GroupBetweenPx;
    MeasuredGroupsRoomPx     = std::max(44.0f, GroupsRightX - GroupsLeftX);

    const ToolDeckGroupSpec* ActiveGroupPtr = nullptr;
    const ToolDeckToolSpec*  ActiveToolPtr  = nullptr;
    for (const ToolDeckGroupSpec& Group : ActiveWorkspace.Groups)
    {
        for (const ToolDeckToolSpec& Tool : Group.Tools)
        {
            if (MakeFullToolId(Group.Key, Tool.Key) == ActiveMem.ActiveId)
            {
                ActiveGroupPtr = &Group;
                ActiveToolPtr  = &Tool;
                break;
            }
        }
        if (ActiveToolPtr != nullptr)
        {
            break;
        }
    }

    // 4. PlanFolds & Render Captioned Tool Capsules (.td-groups)
    const ToolDeckFoldPlan Plan = PlanFolds(ActiveWorkspace.Groups, MeasuredGroupsRoomPx);

    std::string      HoveredFullIdThisFrame     {};
    ToolDeckToolSpec HoveredToolCopyThisFrame   {};
    Rectangle2D      HoveredBtnBoundsThisFrame  {};
    uint32_t         HoveredStackCountThisFrame = 0u;

    auto RenderToolButton = [&](
        const ToolDeckGroupSpec& Group,
        const ToolDeckToolSpec&  Tool,
        Rectangle2D              Btn,
        bool                     IsStacked,
        bool                     GroupHoldsActive)
    {
        const std::string FullId = MakeFullToolId(Group.Key, Tool.Key);
        const bool        Lit    = (Tool.Mode == ToolDeckItemMode::Tool)
            ? (ActiveMem.ActiveId == FullId)
            : ((Tool.Mode == ToolDeckItemMode::Toggle) ? ActiveMem.Toggled[FullId] : false);

        const bool        BtnHovered   = PointerEnabled && !BlockDeckClicks && Btn.Contains(Cursor);
        const Rectangle2D NotchHitRect { Btn.Right() - 12.0f, Btn.Bottom() - 12.0f, 12.0f, 12.0f };
        const bool        NotchHovered = IsStacked && BtnHovered && NotchHitRect.Contains(Cursor);

        if (BtnHovered)
        {
            HoveredFullIdThisFrame     = FullId;
            HoveredToolCopyThisFrame   = Tool;
            HoveredBtnBoundsThisFrame  = Btn;
            HoveredStackCountThisFrame = IsStacked ? static_cast<uint32_t>(Group.Tools.size()) : 0u;
        }

        if (Tool.Mode == ToolDeckItemMode::Tool && Lit)
        {
            Surface.FillRectangle(Btn, kAccentBlue, 8.0f);
            Surface.StrokeRectangle(Btn, kAccentLitBorder, 8.0f, 1.0f);
        }
        else if (Tool.Mode == ToolDeckItemMode::Toggle && Lit)
        {
            Surface.FillRectangle(Btn, kAccentTint, 8.0f);
            Surface.StrokeRectangle(Btn, kAccentEdge, 8.0f, 1.0f);
        }
        else if (BtnHovered)
        {
            Surface.FillRectangle(Btn, Pal.ToolHoverBg, 8.0f);
        }

        const ColorRgba IconInk = (Tool.Mode == ToolDeckItemMode::Tool && Lit)
            ? ColorRgba{ 255u, 255u, 255u, 255u }
            : ((Tool.Mode == ToolDeckItemMode::Toggle && Lit)
                ? (Pal.Light ? kAccentBlue : ColorRgba{ 242u, 242u, 242u, 255u })
                : (BtnHovered ? Pal.ToolHoverInk : Pal.ToolIdleInk));

        ConstructIcon(Surface, Tool.Symbol, { Btn.X + 7.0f, Btn.Y + 7.0f }, 16.0f, IconInk, 1.7f);

        if (Tool.Mode == ToolDeckItemMode::Toggle)
        {
            const Point2D DotCenter{ Btn.Right() - 6.0f, Btn.Y + 6.0f };
            if (Lit)
            {
                Surface.FillCircle(DotCenter, 3.6f, ColorRgba{ kAccentBlue.Red, kAccentBlue.Green, kAccentBlue.Blue, 70u });
                Surface.FillCircle(DotCenter, 2.0f, kAccentBlue);
            }
            else
            {
                Surface.FillCircle(DotCenter, 2.0f, Pal.Light ? ColorRgba{ 180u, 190u, 205u, 255u } : ColorRgba{ 58u, 58u, 58u, 255u });
            }
        }

        const auto FlashIt = CommandFlashTimers.find(ActiveWorkspace.Key + ":" + FullId);
        if (FlashIt != CommandFlashTimers.end() && FlashIt->second > 0.0f)
        {
            const float       T        = 1.0f - std::clamp(FlashIt->second / 0.45f, 0.0f, 1.0f);
            const float       Grow     = T * 4.5f;
            const uint8_t     Alp      = static_cast<uint8_t>(std::round((1.0f - T) * 235.0f));
            const Rectangle2D RingRect { Btn.X - Grow, Btn.Y - Grow, Btn.Width + Grow * 2.0f, Btn.Height + Grow * 2.0f };
            Surface.StrokeRectangle(RingRect, ColorRgba{ kAccentBlue.Red, kAccentBlue.Green, kAccentBlue.Blue, Alp }, 8.0f + Grow * 0.5f, 1.2f);
        }

        if (IsStacked)
        {
            const ColorRgba NotchInk = Lit
                ? ColorRgba{ 255u, 255u, 255u, 180u }
                : (GroupHoldsActive
                    ? kAccentBlue
                    : (BtnHovered ? Pal.SecondaryInk : Pal.MutedInk));
            ConstructCornerFoldNotch(Surface, Btn, NotchInk);
        }

        auto OpenGroupStackFlyout = [&]()
        {
            PickerOpen                = false;
            PickerSearchBuffer.Active = false;
            DebugMenuOpen             = false;
            FlyoutOpen                = true;
            FlyoutAnchorSpot          = { Btn.X - 4.0f, Btn.Bottom() + 8.0f };
            FlyoutGroupKeys           = { Group.Key };
            FlyoutScrollY             = 0.0f;
            HoverToolFullId.clear();
            HoverElapsedSeconds       = 0.0f;
        };

        if (IsStacked)
        {
            if (BtnHovered && Input.PrimaryPointer.Pressed)
            {
                if (NotchHovered)
                {
                    OpenGroupStackFlyout();
                    HoldStackGroupKey.clear();
                    HoldStackTriggered = false;
                }
                else
                {
                    HoldStackGroupKey       = Group.Key;
                    HoldStackAnchor         = Btn;
                    HoldStackElapsedSeconds = 0.0f;
                    HoldStackTriggered      = false;
                }
            }
            else if (HoldStackGroupKey == Group.Key)
            {
                if (Input.PrimaryPointer.Down && Btn.Contains(Cursor))
                {
                    HoldStackElapsedSeconds += Dt;
                    if (!HoldStackTriggered && HoldStackElapsedSeconds >= 0.32f)
                    {
                        HoldStackTriggered = true;
                        OpenGroupStackFlyout();
                    }
                }
                else if (Input.PrimaryPointer.Released || !Input.PrimaryPointer.Down)
                {
                    if (!HoldStackTriggered && Btn.Contains(Cursor))
                    {
                        ExecuteToolInternal(ActiveWorkspace, Group, Tool, true);
                    }
                    HoldStackGroupKey.clear();
                    HoldStackTriggered = false;
                }
            }

            if (BtnHovered && Input.SecondaryPressed)
            {
                OpenGroupStackFlyout();
            }
        }
        else
        {
            if (BtnHovered && Input.PrimaryPointer.Pressed)
            {
                ExecuteToolInternal(ActiveWorkspace, Group, Tool, true);
            }
            else if (BtnHovered && Input.SecondaryPressed)
            {
                if (Tool.Mode == ToolDeckItemMode::Tool && !Lit)
                {
                    ExecuteToolInternal(ActiveWorkspace, Group, Tool, true);
                }
                if (OnEvent)
                {
                    ToolDeckEvent Ev {};
                    Ev.Topic        = ToolDeckTopic::InspectTool;
                    Ev.WorkspaceKey = ActiveWorkspace.Key;
                    Ev.GroupKey     = Group.Key;
                    Ev.ToolKey      = Tool.Key;
                    Ev.Label        = Tool.Label;
                    Ev.Mode         = Tool.Mode;
                    Ev.InspectSpot  = { Btn.X, Btn.Bottom() + 8.0f };
                    OnEvent(Ev);
                }
            }
        }
    };

    float GroupCursorX = GroupsLeftX;
    for (uint32_t GroupIdx = 0u; GroupIdx < Plan.ShownGroupCount && GroupIdx < ActiveWorkspace.Groups.size(); ++GroupIdx)
    {
        const ToolDeckGroupSpec& Group = ActiveWorkspace.Groups[GroupIdx];
        if (Group.Tools.empty())
        {
            continue;
        }
        const bool     Holds       = (ActiveGroupPtr == &Group);
        const bool     Folded      = (GroupIdx < Plan.FoldedGroups.size()) && Plan.FoldedGroups[GroupIdx];
        const uint32_t VisibleBtns = Folded ? 1u : static_cast<uint32_t>(Group.Tools.size());
        const float    CapsuleW    = ComputeCapsuleWidth(VisibleBtns);

        if (GroupCursorX + CapsuleW > GroupsRightX + 2.0f && GroupIdx > 0u)
        {
            break;
        }

        const Rectangle2D CapsuleRect{ GroupCursorX, RowTopY, CapsuleW, CapsuleH };
        Surface.FillRectangle(CapsuleRect, Pal.CapsuleBg, 11.0f);
        Surface.StrokeRectangle(CapsuleRect, Pal.BorderHairline, 11.0f, 1.0f);

        if (Folded)
        {
            const ToolDeckToolSpec* FaceTool = &Group.Tools.front();
            if (Holds && ActiveToolPtr != nullptr)
            {
                FaceTool = ActiveToolPtr;
            }
            else
            {
                const auto FaceIt = ActiveMem.Faces.find(Group.Key);
                if (FaceIt != ActiveMem.Faces.end())
                {
                    for (const ToolDeckToolSpec& Candidate : Group.Tools)
                    {
                        if (Candidate.Key == FaceIt->second)
                        {
                            FaceTool = &Candidate;
                            break;
                        }
                    }
                }
            }
            const Rectangle2D Btn{ CapsuleRect.X + CapsulePadPx, CapsuleRect.Y + CapsulePadPx, ButtonSizePx, ButtonSizePx };
            RenderToolButton(Group, *FaceTool, Btn, true, Holds);
        }
        else
        {
            float BtnX = CapsuleRect.X + CapsulePadPx;
            for (const ToolDeckToolSpec& Tool : Group.Tools)
            {
                const Rectangle2D Btn{ BtnX, CapsuleRect.Y + CapsulePadPx, ButtonSizePx, ButtonSizePx };
                RenderToolButton(Group, Tool, Btn, false, Holds);
                BtnX += ButtonSizePx + ButtonGapPx;
            }
        }

        const Rectangle2D CaptionRect = Folded
            ? Rectangle2D{ CapsuleRect.X - 6.0f, CaptionTopY, CapsuleRect.Width + 12.0f, 10.0f }
            : Rectangle2D{ CapsuleRect.X, CaptionTopY, CapsuleRect.Width, 10.0f };
        ConstructTrackedCaption(Surface, CaptionRect, Holds ? Pal.CaptionHoldsInk : Pal.CaptionIdleInk, Group.Label);

        GroupCursorX += CapsuleW + GroupBetweenPx;
    }

    if (Plan.ShownGroupCount < ActiveWorkspace.Groups.size())
    {
        const uint32_t OverflowCount = static_cast<uint32_t>(ActiveWorkspace.Groups.size()) - Plan.ShownGroupCount;
        const float    MoreCapsuleW  = ComputeCapsuleWidth(1u);
        if (GroupCursorX + MoreCapsuleW <= GroupsRightX + 4.0f)
        {
            bool OverflowHoldsActive = false;
            for (std::size_t I = Plan.ShownGroupCount; I < ActiveWorkspace.Groups.size(); ++I)
            {
                if (&ActiveWorkspace.Groups[I] == ActiveGroupPtr)
                {
                    OverflowHoldsActive = true;
                    break;
                }
            }

            const Rectangle2D MoreCapsule{ GroupCursorX, RowTopY, MoreCapsuleW, CapsuleH };
            const Rectangle2D MoreBtn{ MoreCapsule.X + CapsulePadPx, MoreCapsule.Y + CapsulePadPx, ButtonSizePx, ButtonSizePx };
            Surface.FillRectangle(MoreCapsule, Pal.CapsuleBg, 11.0f);
            Surface.StrokeRectangle(MoreCapsule, Pal.BorderHairline, 11.0f, 1.0f);

            const bool MoreHovered = PointerEnabled && !ExternalOverlayBlocking && MoreBtn.Contains(Cursor);
            if (MoreHovered)
            {
                Surface.FillRectangle(MoreBtn, Pal.ToolHoverBg, 8.0f);
            }
            ConstructIcon(
                Surface,
                ToolDeckSymbol::Ellipsis,
                { MoreBtn.X + 7.0f, MoreBtn.Y + 7.0f },
                16.0f,
                OverflowHoldsActive ? kAccentBlue : (MoreHovered ? Pal.ToolHoverInk : Pal.ToolIdleInk),
                1.8f);

            char OverflowCaption[16]{};
            std::snprintf(OverflowCaption, sizeof(OverflowCaption), "+%u", OverflowCount);
            ConstructTrackedCaption(
                Surface,
                { MoreCapsule.X - 6.0f, CaptionTopY, MoreCapsule.Width + 12.0f, 10.0f },
                OverflowHoldsActive ? Pal.CaptionHoldsInk : Pal.CaptionIdleInk,
                OverflowCaption);

            if (MoreHovered && Input.PrimaryPointer.Pressed)
            {
                if (FlyoutOpen && FlyoutGroupKeys.size() > 1u)
                {
                    FlyoutOpen = false;
                }
                else
                {
                    PickerOpen                = false;
                    PickerSearchBuffer.Active = false;
                    DebugMenuOpen             = false;
                    FlyoutOpen                = true;
                    FlyoutAnchorSpot          = { MoreBtn.X - 4.0f, MoreBtn.Bottom() + 8.0f };
                    FlyoutGroupKeys.clear();
                    for (std::size_t I = Plan.ShownGroupCount; I < ActiveWorkspace.Groups.size(); ++I)
                    {
                        FlyoutGroupKeys.push_back(ActiveWorkspace.Groups[I].Key);
                    }
                    FlyoutScrollY = 0.0f;
                }
            }
        }
    }

    if (!HoveredFullIdThisFrame.empty() && !AnyDeckOverlay && !ExternalOverlayBlocking)
    {
        if (HoverToolFullId == HoveredFullIdThisFrame)
        {
            HoverElapsedSeconds += Dt;
            HoverButtonBounds    = HoveredBtnBoundsThisFrame;
        }
        else
        {
            HoverToolFullId     = HoveredFullIdThisFrame;
            HoverToolCopy       = HoveredToolCopyThisFrame;
            HoverButtonBounds   = HoveredBtnBoundsThisFrame;
            HoverStackCount     = HoveredStackCountThisFrame;
            HoverElapsedSeconds = 0.0f;
        }
    }
    else
    {
        HoverToolFullId.clear();
        HoverElapsedSeconds = 0.0f;
    }

    // 5. Active-Tool Readout (.td-readout, wide docks > 1040 px)
    if (WideDeck)
    {
        const bool ReadoutHover = PointerEnabled && !BlockDeckClicks && ReadoutBounds.Contains(Cursor);
        if (ReadoutHover)
        {
            Surface.FillRectangle(ReadoutBounds, Pal.BorderHairline, 8.0f);
        }
        Surface.StrokeLine(
            { ReadoutBounds.X, ReadoutBounds.Y + 4.0f },
            { ReadoutBounds.X, ReadoutBounds.Bottom() - 4.0f },
            Pal.BorderHairline,
            1.0f);

        if (ActiveToolPtr != nullptr && ActiveGroupPtr != nullptr)
        {
            const Point2D DotCenter{ ReadoutBounds.X + 15.0f, ReadoutBounds.Y + 11.0f };
            Surface.FillCircle(DotCenter, 4.5f, ColorRgba{ kAccentBlue.Red, kAccentBlue.Green, kAccentBlue.Blue, 64u });
            Surface.FillCircle(DotCenter, 3.0f, kAccentBlue);

            const float CapW      = MeasureKeycapWidth(Surface, ActiveToolPtr->Shortcut);
            const float TitleMaxW = std::max(24.0f, ReadoutBounds.Right() - 8.0f - (CapW > 0.0f ? (CapW + 6.0f) : 0.0f) - (ReadoutBounds.X + 25.0f));
            WorkspaceAppearance::ConstructTruncatedText(
                Surface,
                FontWeightClass::Regular,
                { ReadoutBounds.X + 25.0f, ReadoutBounds.Y + 3.5f },
                TitleMaxW,
                12.0f,
                Pal.PrimaryInk,
                ActiveToolPtr->Label);

            if (CapW > 0.0f)
            {
                const float ActualLabelW = std::min(
                    TitleMaxW,
                    WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Regular, 12.0f, ActiveToolPtr->Label));
                (void)ConstructKeycap(
                    Surface,
                    { ReadoutBounds.X + 25.0f + ActualLabelW + 6.0f, ReadoutBounds.Y + 4.0f },
                    ActiveToolPtr->Shortcut);
            }

            WorkspaceAppearance::ConstructTruncatedText(
                Surface,
                FontWeightClass::Regular,
                { ReadoutBounds.X + 12.0f, ReadoutBounds.Y + 20.5f },
                ReadoutBounds.Width - 20.0f,
                9.5f,
                Pal.MutedInk,
                ActiveToolPtr->Hint);

            if (ReadoutHover && Input.PrimaryPointer.Pressed && OnEvent)
            {
                ToolDeckEvent Ev {};
                Ev.Topic        = ToolDeckTopic::InspectTool;
                Ev.WorkspaceKey = ActiveWorkspace.Key;
                Ev.GroupKey     = ActiveGroupPtr->Key;
                Ev.ToolKey      = ActiveToolPtr->Key;
                Ev.Label        = ActiveToolPtr->Label;
                Ev.Mode         = ActiveToolPtr->Mode;
                Ev.InspectSpot  = { ReadoutBounds.X, ReadoutBounds.Bottom() + 10.0f };
                OnEvent(Ev);
            }
        }
        else
        {
            WorkspaceAppearance::ConstructWeightedText(
                Surface,
                FontWeightClass::Regular,
                { ReadoutBounds.X + 12.0f, ReadoutBounds.Y + 11.5f },
                9.5f,
                Pal.MutedInk,
                "No tool");
        }
    }

    // 6. Right Debug View Dropdown (.td-view + "DEBUG" caption)
    {
        const bool DebugHover = PointerEnabled && !ExternalOverlayBlocking && DebugButtonBounds.Contains(Cursor);
        Surface.FillRectangle(DebugButtonBounds, Pal.CapsuleBg, 11.0f);
        Surface.StrokeRectangle(
            DebugButtonBounds,
            DebugMenuOpen
                ? kAccentBlue
                : (DebugHover ? Pal.BorderHover : Pal.BorderHairline),
            11.0f,
            1.0f);

        WorkspaceAppearance::ConstructTruncatedText(
            Surface,
            FontWeightClass::Regular,
            { DebugButtonBounds.X + 12.0f, DebugButtonBounds.Y + 10.5f },
            std::max(18.0f, DebugButtonBounds.Width - 36.0f),
            11.0f,
            Pal.SecondaryInk,
            ActiveMem.ActiveDebug);

        ConstructIcon(
            Surface,
            DebugMenuOpen ? ToolDeckSymbol::ChevronUp : ToolDeckSymbol::ChevronDown,
            { DebugButtonBounds.Right() - 23.0f, DebugButtonBounds.Y + 12.0f },
            12.0f,
            DebugMenuOpen ? kAccentBlue : Pal.MutedInk,
            1.8f);

        ConstructTrackedCaption(
            Surface,
            { DebugButtonBounds.X, CaptionTopY, DebugButtonBounds.Width, 10.0f },
            Pal.CaptionIdleInk,
            "Debug");

        if (DebugHover && Input.PrimaryPointer.Pressed)
        {
            DebugMenuOpen             = !DebugMenuOpen;
            DebugMenuScrollY          = 0.0f;
            PickerOpen                = false;
            PickerSearchBuffer.Active = false;
            FlyoutOpen                = false;
            HoverToolFullId.clear();
        }
    }

    Surface.PopClip();
}

//------------------------------------------------------------------------------------------------------------------------
//                                              OVERLAYS (PICKER / FLYOUT / HINT)
//------------------------------------------------------------------------------------------------------------------------

void ToolDeckBar::RenderOverlays(
    PixelSpace&             OverlaySurface,
    Rectangle2D             HostPaneBounds,
    const PaneInputReading& Input,
    double                  DeltaSeconds)
{
    LastOverlayBounds = {};
    if (Workspaces.empty() || HostPaneBounds.Width <= 40.0f || HostPaneBounds.Height <= 40.0f)
    {
        return;
    }

    const ToolDeckThemePalette   Pal             = ResolveToolDeckPalette();
    const Point2D                Cursor          { Input.PrimaryPointer.X, Input.PrimaryPointer.Y };
    const ToolDeckWorkspaceSpec& ActiveWorkspace = InspectCurrentWorkspace();
    WorkspaceMemory&             ActiveMem       = EnsureMemory(ActiveWorkspace);

    // 1. WorkspacePicker Dialog (.td-picker)
    if (PickerOpen)
    {
        struct PickerRowItem
        {
            const ToolDeckWorkspaceSpec* Workspace = nullptr;
            std::string                  MatchTool {};
        };
        struct PickerSection
        {
            std::string                Label {};
            std::vector<PickerRowItem> Rows  {};
        };

        const bool HasImGui  = (ImGui::GetCurrentContext() != nullptr);
        const bool ArrowDown = HasImGui && ImGui::IsKeyPressed(ImGuiKey_DownArrow, true);
        const bool ArrowUp   = HasImGui && ImGui::IsKeyPressed(ImGuiKey_UpArrow, true);
        const bool EnterKey  = Input.EnterPressed || (HasImGui && ImGui::IsKeyPressed(ImGuiKey_Enter, false));
        const bool EscapeKey = Input.EscapePressed;

        if (EscapeKey)
        {
            CloseAllOverlays();
            return;
        }

        PaneInputReading SearchInput = Input;
        SearchInput.EnterPressed     = false;
        SearchInput.EscapePressed    = false;
        if (PickerSearchBuffer.Active)
        {
            WorkspaceAppearance::ForwardInputToTextBuffer(PickerSearchBuffer, SearchInput, DeltaSeconds);
        }

        const std::string RawQuery(PickerSearchBuffer.Text, PickerSearchBuffer.Length);
        const std::string Needle = ToLowerAscii(RawQuery);
        if (Needle != LastPickerQuery)
        {
            LastPickerQuery    = Needle;
            PickerHighlightIdx = 0u;
            PickerScrollY      = 0.0f;
        }

        std::vector<PickerSection> Sections;
        if (!Needle.empty())
        {
            PickerSection FoundSec {};
            FoundSec.Label = "Results";
            for (const ToolDeckWorkspaceSpec& Ws : Workspaces)
            {
                const std::string Haystack = ToLowerAscii(Ws.Label + " " + Ws.Note + " " + Ws.Shelf);
                if (Haystack.find(Needle) != std::string::npos)
                {
                    FoundSec.Rows.push_back({ &Ws, {} });
                    continue;
                }
                for (const ToolDeckGroupSpec& G : Ws.Groups)
                {
                    bool Matched = false;
                    for (const ToolDeckToolSpec& T : G.Tools)
                    {
                        if (ToLowerAscii(T.Label).find(Needle) != std::string::npos)
                        {
                            FoundSec.Rows.push_back({ &Ws, T.Label });
                            Matched = true;
                            break;
                        }
                    }
                    if (Matched)
                    {
                        break;
                    }
                }
            }
            Sections.push_back(std::move(FoundSec));
        }
        else
        {
            PickerSection PinnedSec {};
            PinnedSec.Label = "Pinned";
            for (const std::string& PinKey : PinnedKeys)
            {
                if (const ToolDeckWorkspaceSpec* Ws = FindWorkspace(PinKey))
                {
                    PinnedSec.Rows.push_back({ Ws, {} });
                }
            }
            if (!PinnedSec.Rows.empty())
            {
                Sections.push_back(std::move(PinnedSec));
            }

            for (const ToolDeckShelfSpec& Shelf : Shelves)
            {
                PickerSection Sec {};
                Sec.Label = Shelf.Label;
                for (const ToolDeckWorkspaceSpec& Ws : Workspaces)
                {
                    if (Ws.Shelf == Shelf.Key &&
                        std::find(PinnedKeys.begin(), PinnedKeys.end(), Ws.Key) == PinnedKeys.end())
                    {
                        Sec.Rows.push_back({ &Ws, {} });
                    }
                }
                if (!Sec.Rows.empty())
                {
                    Sections.push_back(std::move(Sec));
                }
            }
        }

        std::vector<PickerRowItem> FlatRows;
        for (const PickerSection& Sec : Sections)
        {
            for (const PickerRowItem& Row : Sec.Rows)
            {
                FlatRows.push_back(Row);
            }
        }

        if (!FlatRows.empty())
        {
            PickerHighlightIdx = PickerHighlightIdx % static_cast<uint32_t>(FlatRows.size());
            if (ArrowDown)
            {
                PickerHighlightIdx = (PickerHighlightIdx + 1u) % static_cast<uint32_t>(FlatRows.size());
            }
            else if (ArrowUp)
            {
                PickerHighlightIdx = (PickerHighlightIdx + static_cast<uint32_t>(FlatRows.size()) - 1u) % static_cast<uint32_t>(FlatRows.size());
            }
            if (EnterKey)
            {
                const std::string ChosenKey = FlatRows[PickerHighlightIdx].Workspace->Key;
                (void)ConfigureCurrentWorkspace(ChosenKey, true);
                return;
            }
        }

        const float PickerW = std::min(330.0f, std::max(220.0f, HostPaneBounds.Width - 16.0f));
        const float PickerX = std::clamp(
            PickerAnchorSpot.X,
            HostPaneBounds.X + 8.0f,
            std::max(HostPaneBounds.X + 8.0f, HostPaneBounds.Right() - PickerW - 8.0f));
        const float PickerY = std::clamp(
            PickerAnchorSpot.Y,
            HostPaneBounds.Y + 8.0f,
            std::max(HostPaneBounds.Y + 8.0f, HostPaneBounds.Bottom() - 180.0f));

        constexpr float RowH       = 40.0f;
        constexpr float SecHeaderH = 22.0f;
        float           ListContentH = 0.0f;
        for (std::size_t SIdx = 0u; SIdx < Sections.size(); ++SIdx)
        {
            if (SIdx > 0u) ListContentH += 9.0f;
            ListContentH += SecHeaderH + static_cast<float>(Sections[SIdx].Rows.size()) * RowH;
        }
        if (FlatRows.empty())
        {
            ListContentH += 30.0f;
        }
        else if (Needle.empty())
        {
            ListContentH += 26.0f;
        }

        const float MaxPickerH = std::min(620.0f, std::max(180.0f, HostPaneBounds.Bottom() - PickerY - 10.0f));
        const float ChromeH    = 8.0f + 34.0f + 6.0f + 30.0f + 8.0f;
        const float ListViewH  = std::clamp(ListContentH, 48.0f, std::max(48.0f, MaxPickerH - ChromeH));
        const float PickerH    = ChromeH + ListViewH;

        const Rectangle2D PickerRect{ PickerX, PickerY, PickerW, PickerH };
        LastOverlayBounds = PickerRect;

        if (Input.PrimaryPointer.Pressed && !PickerRect.Contains(Cursor) && !WorkspaceButtonBounds.Contains(Cursor))
        {
            CloseAllOverlays();
            return;
        }

        OverlaySurface.FillRectangle(PickerRect, Pal.OverlayPickerBg, 16.0f);
        OverlaySurface.StrokeRectangle(PickerRect, Pal.BorderHairline, 16.0f, 1.0f);

        const Rectangle2D FindRect{ PickerRect.X + 8.0f, PickerRect.Y + 8.0f, PickerRect.Width - 16.0f, 34.0f };
        OverlaySurface.FillRectangle(FindRect, Pal.CapsuleBg, 10.0f);
        OverlaySurface.StrokeRectangle(
            FindRect,
            PickerSearchBuffer.Active ? kAccentBlue : Pal.BorderHairline,
            10.0f,
            1.0f);
        ConstructIcon(
            OverlaySurface,
            ToolDeckSymbol::Search,
            { FindRect.X + 10.0f, FindRect.Y + 10.5f },
            13.0f,
            PickerSearchBuffer.Active ? Pal.PrimaryInk : Pal.MutedInk,
            1.8f);

        if (Input.PrimaryPointer.Pressed && FindRect.Contains(Cursor))
        {
            PickerSearchBuffer.Active = true;
        }

        char CountText[16]{};
        std::snprintf(CountText, sizeof(CountText), "%zu", Workspaces.size());
        const float       CountTextW = WorkspaceAppearance::MeasureWeightedTextWidth(OverlaySurface, FontWeightClass::Regular, 9.0f, CountText);
        const Rectangle2D CountPill  { FindRect.Right() - CountTextW - 20.0f, FindRect.Y + 8.5f, CountTextW + 12.0f, 17.0f };
        OverlaySurface.FillRectangle(CountPill, Pal.KeycapBg, 6.0f);
        WorkspaceAppearance::ConstructWeightedText(
            OverlaySurface, FontWeightClass::Regular, { CountPill.X + 6.0f, CountPill.Y + 2.5f }, 9.0f,
            Pal.MutedInk, CountText);

        const float SearchTextLeft = FindRect.X + 31.0f;
        const float SearchTextMaxW = std::max(30.0f, CountPill.X - 8.0f - SearchTextLeft);
        if (RawQuery.empty())
        {
            WorkspaceAppearance::ConstructTruncatedText(
                OverlaySurface, FontWeightClass::Regular, { SearchTextLeft, FindRect.Y + 9.0f }, SearchTextMaxW, 12.0f,
                Pal.MutedInk, "Find a workspace or tool");
        }
        else
        {
            WorkspaceAppearance::ConstructTruncatedText(
                OverlaySurface, FontWeightClass::Regular, { SearchTextLeft, FindRect.Y + 9.0f }, SearchTextMaxW, 12.0f,
                Pal.PrimaryInk, RawQuery);
        }

        const Rectangle2D ListViewport{ PickerRect.X + 8.0f, FindRect.Bottom() + 6.0f, PickerRect.Width - 16.0f, ListViewH };
        const float       MaxScroll = std::max(0.0f, ListContentH - ListViewH);
        if (ListViewport.Contains(Cursor) && std::fabs(Input.WheelDeltaY) > 0.001f)
        {
            PickerScrollY = std::clamp(PickerScrollY - Input.WheelDeltaY * 32.0f, 0.0f, MaxScroll);
        }
        PickerScrollY = std::clamp(PickerScrollY, 0.0f, MaxScroll);

        OverlaySurface.PushClip(ListViewport);
        float       CurY          = ListViewport.Y - PickerScrollY;
        uint32_t    RunningRowIdx = 0u;
        std::string PendingOpenKey {};
        std::string PendingPinKey  {};

        for (std::size_t SIdx = 0u; SIdx < Sections.size(); ++SIdx)
        {
            const PickerSection& Sec = Sections[SIdx];
            if (SIdx > 0u)
            {
                OverlaySurface.StrokeLine(
                    { ListViewport.X + 4.0f, CurY + 4.0f },
                    { ListViewport.Right() - 4.0f, CurY + 4.0f },
                    ColorRgba{ 255u, 255u, 255u, 12u },
                    1.0f);
                CurY += 9.0f;
            }

            ConstructTrackedCaption(
                OverlaySurface,
                { ListViewport.X + 10.0f, CurY + 7.0f, ListViewport.Width - 20.0f, 11.0f },
                ColorRgba{ 102u, 102u, 102u, 255u },
                Sec.Label,
                true);
            CurY += SecHeaderH;

            for (const PickerRowItem& Item : Sec.Rows)
            {
                const ToolDeckWorkspaceSpec& Ws = *Item.Workspace;
                const uint32_t    RowIdx        = RunningRowIdx++;
                const Rectangle2D RowRect    { ListViewport.X, CurY, ListViewport.Width, RowH };
                const Rectangle2D PinBtnRect { RowRect.Right() - 30.0f, RowRect.Y + 9.0f, 22.0f, 22.0f };

                const bool RowVisible = (RowRect.Bottom() >= ListViewport.Y && RowRect.Y <= ListViewport.Bottom());
                if (RowVisible)
                {
                    const bool RowHovered = ListViewport.Contains(Cursor) && RowRect.Contains(Cursor);
                    const bool PinHovered = RowHovered && PinBtnRect.Contains(Cursor);
                    if (RowHovered && (std::fabs(Input.PointerDeltaX) > 0.1f || std::fabs(Input.PointerDeltaY) > 0.1f))
                    {
                        PickerHighlightIdx = RowIdx;
                    }

                    const bool IsAt      = (PickerHighlightIdx == RowIdx) || RowHovered;
                    const bool IsCurrent = (Ws.Key == CurrentWorkspaceKey);
                    const auto PinIt     = std::find(PinnedKeys.begin(), PinnedKeys.end(), Ws.Key);
                    const int  PinSlot   = (PinIt != PinnedKeys.end()) ? static_cast<int>(std::distance(PinnedKeys.begin(), PinIt)) : -1;

                    if (IsAt)
                    {
                        OverlaySurface.FillRectangle(RowRect, Pal.OverlayRowHover, 9.0f);
                    }
                    if (IsCurrent)
                    {
                        OverlaySurface.FillRectangle(
                            { RowRect.X + 1.0f, RowRect.Y + 9.0f, 2.5f, RowRect.Height - 18.0f },
                            kAccentBlue,
                            1.25f);
                    }

                    ConstructIcon(
                        OverlaySurface,
                        Ws.Symbol,
                        { RowRect.X + 10.0f, RowRect.Y + 12.5f },
                        15.0f,
                        IsCurrent ? kAccentBlue : (IsAt ? Pal.PrimaryInk : Pal.ToolIdleInk),
                        1.6f);

                    float RightReserved = 36.0f;
                    if (Ws.Deferred)
                    {
                        const Rectangle2D DefRect{ PinBtnRect.X - 56.0f, RowRect.Y + 11.5f, 50.0f, 17.0f };
                        OverlaySurface.FillRectangle(DefRect, Pal.KeycapBg, 8.5f);
                        OverlaySurface.StrokeRectangle(DefRect, Pal.BorderHairline, 8.5f, 1.0f);
                        WorkspaceAppearance::ConstructTruncatedText(
                            OverlaySurface, FontWeightClass::Medium, { DefRect.X + 6.5f, DefRect.Y + 2.5f },
                            DefRect.Width - 10.0f, 8.4f, Pal.MutedInk, "Deferred");
                        RightReserved += 58.0f;
                    }
                    else if (PinSlot >= 0 && PinSlot < 9)
                    {
                        char KeyLabel[16]{};
                        std::snprintf(KeyLabel, sizeof(KeyLabel), "Ctrl %d", PinSlot + 1);
                        const float KeyW = MeasureKeycapWidth(OverlaySurface, KeyLabel);
                        (void)ConstructKeycap(
                            OverlaySurface,
                            { PinBtnRect.X - KeyW - 6.0f, RowRect.Y + 12.5f },
                            KeyLabel);
                        RightReserved += KeyW + 8.0f;
                    }

                    const float TextX    = RowRect.X + 36.0f;
                    const float MaxTextW = std::max(40.0f, RowRect.Right() - RightReserved - TextX);
                    WorkspaceAppearance::ConstructTruncatedText(
                        OverlaySurface,
                        FontWeightClass::Regular,
                        { TextX, RowRect.Y + 5.5f },
                        MaxTextW - (Ws.Plugin ? 16.0f : 0.0f),
                        12.0f,
                        (IsCurrent || IsAt) ? Pal.PrimaryInk : Pal.SecondaryInk,
                        Ws.Label);

                    if (Ws.Plugin)
                    {
                        const float LabelW = std::min(
                            MaxTextW - 16.0f,
                            WorkspaceAppearance::MeasureWeightedTextWidth(OverlaySurface, FontWeightClass::Regular, 12.0f, Ws.Label));
                        ConstructIcon(
                            OverlaySurface,
                            ToolDeckSymbol::Puzzle,
                            { TextX + LabelW + 6.0f, RowRect.Y + 8.5f },
                            10.0f,
                            Pal.MutedInk,
                            1.7f);
                    }

                    const std::string Subtitle = Item.MatchTool.empty() ? Ws.Note : ("Has " + Item.MatchTool);
                    WorkspaceAppearance::ConstructTruncatedText(
                        OverlaySurface,
                        FontWeightClass::Regular,
                        { TextX, RowRect.Y + 21.5f },
                        MaxTextW,
                        9.5f,
                        Pal.MutedInk,
                        Subtitle);

                    if (IsAt || PinSlot >= 0)
                    {
                        const bool PinDisabled = (PinSlot >= 0 && PinnedKeys.size() <= 1u);
                        if (PinHovered && !PinDisabled)
                        {
                            OverlaySurface.FillRectangle(PinBtnRect, ColorRgba{ 44u, 44u, 44u, 255u }, 7.0f);
                        }
                        ConstructIcon(
                            OverlaySurface,
                            (PinSlot >= 0) ? ToolDeckSymbol::Pin : ToolDeckSymbol::PinOff,
                            { PinBtnRect.X + 5.0f, PinBtnRect.Y + 5.0f },
                            12.0f,
                            (PinHovered && !PinDisabled)
                                ? ColorRgba{ 221u, 221u, 221u, 255u }
                                : ((PinSlot >= 0) ? ColorRgba{ 154u, 154u, 154u, 255u } : ColorRgba{ 88u, 88u, 88u, 255u }),
                            1.7f);

                        if (PinHovered && Input.PrimaryPointer.Pressed && !PinDisabled)
                        {
                            PendingPinKey = Ws.Key;
                        }
                    }

                    if (RowHovered && !PinHovered && Input.PrimaryPointer.Pressed)
                    {
                        PendingOpenKey = Ws.Key;
                    }
                }
                CurY += RowH;
            }
        }

        if (FlatRows.empty())
        {
            const std::string EmptyNote = "No workspace or tool called \"" + RawQuery + "\"";
            WorkspaceAppearance::ConstructTruncatedText(
                OverlaySurface, FontWeightClass::Regular, { ListViewport.X + 10.0f, CurY + 8.0f }, ListViewport.Width - 20.0f, 10.0f,
                ColorRgba{ 106u, 106u, 106u, 255u }, EmptyNote);
        }
        else if (Needle.empty())
        {
            ConstructIcon(
                OverlaySurface, ToolDeckSymbol::Puzzle, { ListViewport.X + 10.0f, CurY + 8.0f }, 11.0f,
                ColorRgba{ 90u, 90u, 90u, 255u }, 1.6f);
            WorkspaceAppearance::ConstructTruncatedText(
                OverlaySurface, FontWeightClass::Regular, { ListViewport.X + 26.0f, CurY + 7.5f }, ListViewport.Width - 32.0f, 8.8f,
                ColorRgba{ 90u, 90u, 90u, 255u }, "Plugins add workspaces with Register({ Key, Label, Symbol, Groups })");
        }

        OverlaySurface.PopClip();

        const float FooterY = ListViewport.Bottom() + 4.0f;
        OverlaySurface.StrokeLine(
            { PickerRect.X + 8.0f, FooterY },
            { PickerRect.Right() - 8.0f, FooterY },
            ColorRgba{ 255u, 255u, 255u, 12u },
            1.0f);
        float       FootX = PickerRect.X + 12.0f;
        const float CapY  = FooterY + 7.5f;
        auto DrawFootHint = [&](const char* Cap, const char* Desc)
        {
            if (FootX + 58.0f > PickerRect.Right() - 8.0f) return;
            FootX += ConstructKeycap(OverlaySurface, { FootX, CapY }, Cap) + 4.0f;
            WorkspaceAppearance::ConstructWeightedText(
                OverlaySurface, FontWeightClass::Regular, { FootX, CapY + 2.0f }, 9.5f,
                ColorRgba{ 108u, 108u, 108u, 255u }, Desc);
            FootX += WorkspaceAppearance::MeasureWeightedTextWidth(OverlaySurface, FontWeightClass::Regular, 9.5f, Desc) + 10.0f;
        };
        DrawFootHint("Up/Dn", "move");
        DrawFootHint("Enter", "open");
        DrawFootHint("Ctrl []", "cycle");
        DrawFootHint("Esc", "close");

        if (!PendingPinKey.empty())
        {
            TogglePin(PendingPinKey);
        }
        else if (!PendingOpenKey.empty())
        {
            (void)ConfigureCurrentWorkspace(PendingOpenKey, true);
        }
        return;
    }

    // 2. Stack / Overflow Flyout Menu (.td-flyout)
    if (FlyoutOpen)
    {
        std::vector<const ToolDeckGroupSpec*> GroupsToRender;
        for (const std::string& GKey : FlyoutGroupKeys)
        {
            for (const ToolDeckGroupSpec& Group : ActiveWorkspace.Groups)
            {
                if (Group.Key == GKey)
                {
                    GroupsToRender.push_back(&Group);
                    break;
                }
            }
        }
        if (GroupsToRender.empty())
        {
            FlyoutOpen = false;
            return;
        }

        constexpr float FlyoutW = 250.0f;
        constexpr float HeaderH = 22.0f;
        constexpr float RowH    = 36.0f;

        float ContentH = 0.0f;
        for (std::size_t GIdx = 0u; GIdx < GroupsToRender.size(); ++GIdx)
        {
            if (GIdx > 0u) ContentH += 9.0f;
            ContentH += HeaderH + static_cast<float>(GroupsToRender[GIdx]->Tools.size()) * RowH;
        }

        const float FlyoutX = std::clamp(
            FlyoutAnchorSpot.X,
            HostPaneBounds.X + 8.0f,
            std::max(HostPaneBounds.X + 8.0f, HostPaneBounds.Right() - FlyoutW - 8.0f));
        const float FlyoutY = std::clamp(
            FlyoutAnchorSpot.Y,
            HostPaneBounds.Y + 8.0f,
            std::max(HostPaneBounds.Y + 8.0f, HostPaneBounds.Bottom() - 120.0f));
        const float       MaxViewH   = std::min(520.0f, std::max(96.0f, HostPaneBounds.Bottom() - FlyoutY - 22.0f));
        const float       ViewH      = std::min(ContentH, MaxViewH);
        const Rectangle2D FlyoutRect { FlyoutX, FlyoutY, FlyoutW, ViewH + 12.0f };
        LastOverlayBounds = FlyoutRect;

        if (Input.PrimaryPointer.Pressed && !FlyoutRect.Contains(Cursor))
        {
            FlyoutOpen = false;
            return;
        }

        OverlaySurface.FillRectangle(FlyoutRect, Pal.OverlayFlyoutBg, 14.0f);
        OverlaySurface.StrokeRectangle(FlyoutRect, Pal.BorderHairline, 14.0f, 1.0f);

        const Rectangle2D InnerRect{ FlyoutRect.X + 6.0f, FlyoutRect.Y + 6.0f, FlyoutRect.Width - 12.0f, ViewH };
        const float       MaxScroll = std::max(0.0f, ContentH - ViewH);
        if (FlyoutRect.Contains(Cursor) && std::fabs(Input.WheelDeltaY) > 0.001f)
        {
            FlyoutScrollY = std::clamp(FlyoutScrollY - Input.WheelDeltaY * 30.0f, 0.0f, MaxScroll);
        }
        FlyoutScrollY = std::clamp(FlyoutScrollY, 0.0f, MaxScroll);

        OverlaySurface.PushClip(InnerRect);
        float                    CurY             = InnerRect.Y - FlyoutScrollY;
        const ToolDeckGroupSpec* ClickedGroup     = nullptr;
        const ToolDeckToolSpec*  ClickedTool      = nullptr;
        bool                     ClickedSecondary = false;

        for (std::size_t GIdx = 0u; GIdx < GroupsToRender.size(); ++GIdx)
        {
            const ToolDeckGroupSpec& Group = *GroupsToRender[GIdx];
            if (GIdx > 0u)
            {
                OverlaySurface.StrokeLine(
                    { InnerRect.X + 4.0f, CurY + 4.0f },
                    { InnerRect.Right() - 4.0f, CurY + 4.0f },
                    ColorRgba{ 255u, 255u, 255u, 12u },
                    1.0f);
                CurY += 9.0f;
            }

            ConstructTrackedCaption(
                OverlaySurface,
                { InnerRect.X + 8.0f, CurY + 6.0f, InnerRect.Width - 36.0f, 11.0f },
                ColorRgba{ 108u, 108u, 108u, 255u },
                Group.Label,
                true);
            char CountText[16]{};
            std::snprintf(CountText, sizeof(CountText), "%zu", Group.Tools.size());
            const float CntW = WorkspaceAppearance::MeasureWeightedTextWidth(OverlaySurface, FontWeightClass::Regular, 8.5f, CountText);
            WorkspaceAppearance::ConstructWeightedText(
                OverlaySurface, FontWeightClass::Regular, { InnerRect.Right() - 8.0f - CntW, CurY + 5.5f }, 8.5f,
                ColorRgba{ 108u, 108u, 108u, 255u }, CountText);
            CurY += HeaderH;

            for (const ToolDeckToolSpec& Tool : Group.Tools)
            {
                const Rectangle2D RowRect{ InnerRect.X, CurY, InnerRect.Width, RowH };
                if (RowRect.Bottom() >= InnerRect.Y && RowRect.Y <= InnerRect.Bottom())
                {
                    const std::string FullId = MakeFullToolId(Group.Key, Tool.Key);
                    const bool        Lit    = (Tool.Mode == ToolDeckItemMode::Tool)
                        ? (ActiveMem.ActiveId == FullId)
                        : ((Tool.Mode == ToolDeckItemMode::Toggle) ? ActiveMem.Toggled[FullId] : false);
                    const bool Hovered = InnerRect.Contains(Cursor) && RowRect.Contains(Cursor);

                    if (Lit)
                    {
                        OverlaySurface.FillRectangle(RowRect, kAccentTint, 9.0f);
                    }
                    else if (Hovered)
                    {
                        OverlaySurface.FillRectangle(RowRect, Pal.OverlayRowHover, 9.0f);
                    }

                    ConstructIcon(
                        OverlaySurface,
                        Tool.Symbol,
                        { RowRect.X + 8.0f, RowRect.Y + 10.5f },
                        15.0f,
                        Lit ? kAccentBlue : Pal.ToolIdleInk,
                        1.7f);

                    float RightGadgetW = 8.0f;
                    if (Tool.Mode == ToolDeckItemMode::Toggle)
                    {
                        ConstructToggleSwitchPill(OverlaySurface, { RowRect.Right() - 32.0f, RowRect.Y + 11.0f }, Lit);
                        RightGadgetW = 40.0f;
                    }
                    else if (!Tool.Shortcut.empty())
                    {
                        const float KeyW = MeasureKeycapWidth(OverlaySurface, Tool.Shortcut);
                        (void)ConstructKeycap(OverlaySurface, { RowRect.Right() - 8.0f - KeyW, RowRect.Y + 10.5f }, Tool.Shortcut);
                        RightGadgetW = KeyW + 16.0f;
                    }

                    const float TextLeft = RowRect.X + 33.0f;
                    const float MaxTextW = std::max(30.0f, RowRect.Right() - RightGadgetW - TextLeft);
                    WorkspaceAppearance::ConstructTruncatedText(
                        OverlaySurface,
                        FontWeightClass::Regular,
                        { TextLeft, RowRect.Y + 4.5f },
                        MaxTextW,
                        11.5f,
                        Lit ? Pal.PrimaryInk : Pal.SecondaryInk,
                        Tool.Label);
                    WorkspaceAppearance::ConstructTruncatedText(
                        OverlaySurface,
                        FontWeightClass::Regular,
                        { TextLeft, RowRect.Y + 19.5f },
                        MaxTextW,
                        9.0f,
                        Pal.MutedInk,
                        Tool.Hint);

                    if (Hovered && Input.PrimaryPointer.Pressed)
                    {
                        ClickedGroup     = &Group;
                        ClickedTool      = &Tool;
                        ClickedSecondary = false;
                    }
                    else if (Hovered && Input.SecondaryPressed)
                    {
                        ClickedGroup     = &Group;
                        ClickedTool      = &Tool;
                        ClickedSecondary = true;
                    }
                }
                CurY += RowH;
            }
        }
        OverlaySurface.PopClip();

        if (ClickedGroup != nullptr && ClickedTool != nullptr)
        {
            if (ClickedSecondary)
            {
                if (ClickedTool->Mode == ToolDeckItemMode::Tool &&
                    ActiveMem.ActiveId != MakeFullToolId(ClickedGroup->Key, ClickedTool->Key))
                {
                    ExecuteToolInternal(ActiveWorkspace, *ClickedGroup, *ClickedTool, true);
                }
                FlyoutOpen = false;
                if (OnEvent)
                {
                    ToolDeckEvent Ev {};
                    Ev.Topic        = ToolDeckTopic::InspectTool;
                    Ev.WorkspaceKey = ActiveWorkspace.Key;
                    Ev.GroupKey     = ClickedGroup->Key;
                    Ev.ToolKey      = ClickedTool->Key;
                    Ev.Label        = ClickedTool->Label;
                    Ev.Mode         = ClickedTool->Mode;
                    Ev.InspectSpot  = Cursor;
                    OnEvent(Ev);
                }
            }
            else
            {
                ExecuteToolInternal(ActiveWorkspace, *ClickedGroup, *ClickedTool, true);
                if (ClickedTool->Mode != ToolDeckItemMode::Toggle)
                {
                    FlyoutOpen = false;
                }
            }
        }
        return;
    }

    // 3. Per-Workspace Debug View Dropdown (.td-view menu)
    if (DebugMenuOpen && !ActiveWorkspace.DebugViews.empty())
    {
        constexpr float HeaderH  = 22.0f;
        constexpr float RowH     = 30.0f;
        const float     MenuW    = std::max(176.0f, DebugButtonBounds.Width);
        const float     ContentH = HeaderH + static_cast<float>(ActiveWorkspace.DebugViews.size()) * RowH;

        const float MenuX = std::clamp(
            DebugButtonBounds.Right() - MenuW,
            HostPaneBounds.X + 8.0f,
            std::max(HostPaneBounds.X + 8.0f, HostPaneBounds.Right() - MenuW - 8.0f));
        const float MenuY = std::clamp(
            DebugButtonBounds.Bottom() + 8.0f,
            HostPaneBounds.Y + 8.0f,
            std::max(HostPaneBounds.Y + 8.0f, HostPaneBounds.Bottom() - 96.0f));
        const float       MaxViewH = std::min(420.0f, std::max(72.0f, HostPaneBounds.Bottom() - MenuY - 20.0f));
        const float       ViewH    = std::min(ContentH, MaxViewH);
        const Rectangle2D MenuRect { MenuX, MenuY, MenuW, ViewH + 12.0f };
        LastOverlayBounds = MenuRect;

        if (Input.PrimaryPointer.Pressed && !MenuRect.Contains(Cursor) && !DebugButtonBounds.Contains(Cursor))
        {
            DebugMenuOpen = false;
            return;
        }

        OverlaySurface.FillRectangle(MenuRect, Pal.OverlayFlyoutBg, 14.0f);
        OverlaySurface.StrokeRectangle(MenuRect, Pal.BorderHairline, 14.0f, 1.0f);

        const Rectangle2D InnerRect{ MenuRect.X + 6.0f, MenuRect.Y + 6.0f, MenuRect.Width - 12.0f, ViewH };
        const float       MaxScroll = std::max(0.0f, ContentH - ViewH);
        if (MenuRect.Contains(Cursor) && std::fabs(Input.WheelDeltaY) > 0.001f)
        {
            DebugMenuScrollY = std::clamp(DebugMenuScrollY - Input.WheelDeltaY * 28.0f, 0.0f, MaxScroll);
        }
        DebugMenuScrollY = std::clamp(DebugMenuScrollY, 0.0f, MaxScroll);

        OverlaySurface.PushClip(InnerRect);
        float CurY = InnerRect.Y - DebugMenuScrollY;
        ConstructTrackedCaption(
            OverlaySurface,
            { InnerRect.X + 8.0f, CurY + 6.0f, InnerRect.Width - 16.0f, 11.0f },
            Pal.MutedInk,
            "Debug view",
            true);
        CurY += HeaderH;

        std::string ChosenDebug {};
        for (const std::string& Entry : ActiveWorkspace.DebugViews)
        {
            const Rectangle2D RowRect{ InnerRect.X, CurY, InnerRect.Width, RowH };
            if (RowRect.Bottom() >= InnerRect.Y && RowRect.Y <= InnerRect.Bottom())
            {
                const bool Lit     = (ActiveMem.ActiveDebug == Entry);
                const bool Hovered = InnerRect.Contains(Cursor) && RowRect.Contains(Cursor);
                if (Lit)
                {
                    OverlaySurface.FillRectangle(RowRect, kAccentTint, 9.0f);
                }
                else if (Hovered)
                {
                    OverlaySurface.FillRectangle(RowRect, Pal.OverlayRowHover, 9.0f);
                }

                if (Lit)
                {
                    OverlaySurface.FillCircle({ RowRect.X + 13.0f, RowRect.Y + 15.0f }, 2.75f, kAccentBlue);
                }
                WorkspaceAppearance::ConstructTruncatedText(
                    OverlaySurface,
                    FontWeightClass::Regular,
                    { RowRect.X + 24.0f, RowRect.Y + 7.5f },
                    RowRect.Width - 32.0f,
                    11.5f,
                    Lit ? Pal.PrimaryInk : Pal.SecondaryInk,
                    Entry);

                if (Hovered && Input.PrimaryPointer.Pressed)
                {
                    ChosenDebug = Entry;
                }
            }
            CurY += RowH;
        }
        OverlaySurface.PopClip();

        if (!ChosenDebug.empty())
        {
            ActiveMem.ActiveDebug = ChosenDebug;
            DebugMenuOpen         = false;
            if (OnEvent)
            {
                ToolDeckEvent Ev {};
                Ev.Topic        = ToolDeckTopic::Debug;
                Ev.WorkspaceKey = ActiveWorkspace.Key;
                Ev.DebugView    = ActiveMem.ActiveDebug;
                OnEvent(Ev);
            }
        }
        return;
    }

    // 4. Hover Tooltip (.td-hint after 420 ms)
    if (!HoverToolFullId.empty() && HoverElapsedSeconds >= 0.42f)
    {
        constexpr float HintW = 230.0f;
        const float     HintX = std::clamp(
            HoverButtonBounds.Center().X - HintW * 0.5f,
            HostPaneBounds.X + 8.0f,
            std::max(HostPaneBounds.X + 8.0f, HostPaneBounds.Right() - HintW - 8.0f));
        const float     HintY = HoverButtonBounds.Bottom() + 9.0f;

        const bool        HasStackLine = (HoverStackCount > 1u);
        const bool        HasModeLine  = (HoverToolCopy.Mode != ToolDeckItemMode::Tool);
        const float       HintH        = 44.0f + (HasStackLine ? 14.0f : 0.0f) + (HasModeLine ? 14.0f : 0.0f);
        const Rectangle2D HintRect     { HintX, HintY, HintW, HintH };

        OverlaySurface.FillRectangle(HintRect, Pal.OverlayHintBg, 12.0f);
        OverlaySurface.StrokeRectangle(HintRect, Pal.BorderHairline, 12.0f, 1.0f);

        const float CapW = MeasureKeycapWidth(OverlaySurface, HoverToolCopy.Shortcut);
        WorkspaceAppearance::ConstructTruncatedText(
            OverlaySurface,
            FontWeightClass::Regular,
            { HintRect.X + 12.0f, HintRect.Y + 9.0f },
            HintRect.Width - 24.0f - (CapW > 0.0f ? (CapW + 8.0f) : 0.0f),
            12.0f,
            Pal.PrimaryInk,
            HoverToolCopy.Label);
        if (CapW > 0.0f)
        {
            (void)ConstructKeycap(OverlaySurface, { HintRect.Right() - 12.0f - CapW, HintRect.Y + 9.5f }, HoverToolCopy.Shortcut);
        }

        WorkspaceAppearance::ConstructTruncatedText(
            OverlaySurface,
            FontWeightClass::Regular,
            { HintRect.X + 12.0f, HintRect.Y + 26.0f },
            HintRect.Width - 24.0f,
            10.5f,
            Pal.SecondaryInk,
            HoverToolCopy.Hint);

        float ExtraY = HintRect.Y + 42.0f;
        if (HasStackLine)
        {
            char StackNote[64]{};
            std::snprintf(StackNote, sizeof(StackNote), "Hold, right-click or the notch - %u more", HoverStackCount - 1u);
            WorkspaceAppearance::ConstructTruncatedText(
                OverlaySurface, FontWeightClass::Regular, { HintRect.X + 12.0f, ExtraY }, HintRect.Width - 24.0f, 9.0f,
                ColorRgba{ 111u, 111u, 111u, 255u }, StackNote);
            ExtraY += 14.0f;
        }
        if (HasModeLine)
        {
            ConstructTrackedCaption(
                OverlaySurface,
                { HintRect.X + 12.0f, ExtraY + 2.0f, HintRect.Width - 24.0f, 10.0f },
                ColorRgba{ 138u, 138u, 138u, 255u },
                (HoverToolCopy.Mode == ToolDeckItemMode::Toggle) ? "Switch" : "Runs once",
                true);
        }
    }
}

} // namespace Frontier
