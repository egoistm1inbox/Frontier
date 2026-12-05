/*============================================================================================================================================
                                                           VIEWPORTCHROMEHOST.CPP
============================================================================================================================================*/
// 🧩 Shared Rows 1-3 viewport chrome (LevelSelector + ExecutionModeStrip, Construct/Fit/Projection/Split/Diagnostics/Render, Heading).

#include "Engine/Components/Panes/ViewportChromeHost.h"

#include "Engine/Components/Overlays/ToolCluster.h"
#include "Engine/Components/Overlays/ToolDeckRepository.h"

#include <algorithm>
#include <cctype>
#include <cstdio>

namespace Frontier
{

ViewportChromeResult ViewportChromeHost::Construct(
    PixelSpace&                  Surface,
    Rectangle2D                  Bounds,
    const ViewportChromeContext& Context,
    const PaneInputReading&      Input,
    const PaneInputReading&      LevelsInput) noexcept
{
    ViewportChromeResult Result {};
    Result.SelectedPhase = Context.ActivePhase;

    const float    HeadingY     = Bounds.Y;
    const float    ToolbarLeft  = Bounds.X + 12.0f;
    const float    ToolbarRight = Bounds.Right() - 12.0f;
    const Point2D  Cursor { Input.PrimaryPointer.X, Input.PrimaryPointer.Y };
    const bool     OverlayOpenBefore = Context.OverlayBlocking;
    const bool     LevelsOpenAtEntry = Levels.QueryOpen();

    // 1a. .pv-scene 50px: LevelSelector + optional PREVIEW tag + ExecutionModeStrip.
    const float       StripTotalW = ExecutionModeStrip::PreferredStripWidth(false);
    const Rectangle2D StripBounds { ToolbarRight - StripTotalW, HeadingY + 10.0f, StripTotalW, ExecutionModeStrip::RecommendedHeightPx };
    const bool        OutsideEdit = (Context.ActivePhase != ExecutionStripPhase::Edit);
    const float       TransportReserve =
        (Context.EnableTransportControls && OutsideEdit) ? (62.0f + (Context.PlayPaused ? 60.0f : 0.0f)) : 0.0f;
    const float       ModesLeftX = StripBounds.X - TransportReserve;

    if (!Context.LevelSummary.empty())
    {
        Levels.ConfigureHeaderSummary(Context.LevelSummary);
    }
    else
    {
        char LevelSummary[96] {};
        std::snprintf(LevelSummary, sizeof(LevelSummary), "%u constructed / %u visible", Context.ConstructedCount, Context.VisibleCount);
        Levels.ConfigureHeaderSummary(LevelSummary);
    }
    const float LevelRightX = Levels.ConstructHeader(
        Surface,
        { Bounds.X, HeadingY, Bounds.Width, SceneRowHeightPx },
        ModesLeftX - 12.0f,
        LevelsInput,
        Context.LevelsShielded);
    Result.LevelsJustOpened = Levels.QueryOpen() && !LevelsOpenAtEntry;

    if (Context.ShowPreviewTag)
    {
        const float TagX = LevelRightX + 10.0f;
        if (TagX + 58.0f < ModesLeftX)
        {
            const Rectangle2D PreviewTag { TagX, HeadingY + 15.0f, 52.0f, 20.0f };
            Surface.FillRectangle(PreviewTag, ColorRgba{ 185, 151, 86, 22 }, 5.0f);
            Surface.StrokeRectangle(PreviewTag, ColorRgba{ 185, 151, 86, 52 }, 5.0f, 1.0f);
            WorkspaceAppearance::ConstructWeightedText(
                Surface,
                FontWeightClass::Regular,
                { PreviewTag.X + 7.5f, PreviewTag.Y + 5.5f },
                8.0f,
                WorkspaceSurfaceColors::PreviewGoldInk,
                Context.PreviewTagLabel.c_str());
        }
    }

    // 1b. ExecutionModeStrip + Stop/Step transport capsules.
    if (Context.ShowExecutionStrip)
    {
        ExecutionModeStripReading StripReading {};
        StripReading.ActivePhase          = Context.ActivePhase;
        StripReading.PlayPaused           = Context.PlayPaused;
        StripReading.ShowPauseWhenPlaying = true;
        StripReading.ShowRewindButton     = false;
        StripReading.OverlayBlockingInput = OverlayOpenBefore;

        ControlPointer Pointer {};
        Pointer.X        = Input.PrimaryPointer.X;
        Pointer.Y        = Input.PrimaryPointer.Y;
        Pointer.Down     = Input.PrimaryPointer.Down;
        Pointer.Pressed  = Input.PrimaryPointer.Pressed;
        Pointer.Released = Input.PrimaryPointer.Released;

        const ExecutionModeStripResult StripResult = ExecutionModeStrip::Construct(Surface, StripBounds, StripReading, Pointer);
        if (StripResult.PlayToggleRequested)
        {
            Result.PlayToggleRequested = true;
        }
        else if (StripResult.PhaseChanged)
        {
            Result.PhaseChanged  = true;
            Result.SelectedPhase = StripResult.SelectedPhase;
        }

        if (Context.EnableTransportControls && OutsideEdit)
        {
            float             RightEdgeX = StripBounds.X - 8.0f;
            const Rectangle2D StopBtn { RightEdgeX - 54.0f, StripBounds.Y, 54.0f, StripBounds.Height };
            const bool        StopHover = !OverlayOpenBefore && StopBtn.Contains(Cursor);
            Surface.FillRectangle(
                StopBtn,
                StopHover ? ColorRgba{ 165, 52, 48, 235 } : ColorRgba{ 46, 30, 32, 225 },
                StripBounds.Height * 0.5f);
            Surface.StrokeRectangle(StopBtn, ColorRgba{ 235, 110, 100, 110 }, StripBounds.Height * 0.5f, 1.0f);
            WorkspaceAppearance::ConstructWeightedText(
                Surface, FontWeightClass::Medium, { StopBtn.X + 13.0f, StopBtn.Y + 7.5f }, 11.5f,
                ColorRgba{ 245, 228, 225, 255 }, "Stop");
            if (StopHover && Input.PrimaryPointer.Pressed)
            {
                Result.StopRequested = true;
            }

            if (Context.PlayPaused)
            {
                RightEdgeX = StopBtn.X - 6.0f;
                const Rectangle2D StepBtn { RightEdgeX - 54.0f, StripBounds.Y, 54.0f, StripBounds.Height };
                const bool        StepHover = !OverlayOpenBefore && StepBtn.Contains(Cursor);
                Surface.FillRectangle(
                    StepBtn,
                    StepHover ? ColorRgba{ 58, 92, 138, 235 } : ColorRgba{ 30, 38, 52, 225 },
                    StripBounds.Height * 0.5f);
                Surface.StrokeRectangle(StepBtn, ColorRgba{ 130, 185, 245, 115 }, StripBounds.Height * 0.5f, 1.0f);
                WorkspaceAppearance::ConstructWeightedText(
                    Surface, FontWeightClass::Medium, { StepBtn.X + 13.0f, StepBtn.Y + 7.5f }, 11.5f,
                    ColorRgba{ 225, 238, 255, 255 }, "Step");
                if (StepHover && Input.PrimaryPointer.Pressed)
                {
                    Result.StepRequested = true;
                }
            }
        }
    }

    // 1c. .pv-construct 44px row (32px controls at y + 6, gap 8px).
    const float ToolbarSepY = HeadingY + SceneRowHeightPx;
    Surface.StrokeLine({ ToolbarLeft, ToolbarSepY }, { ToolbarRight, ToolbarSepY }, ColorRgba{ 255, 255, 255, 14 }, 1.0f);
    const float ToolsRowY = ToolbarSepY + 6.0f;

    const Rectangle2D ConstructBtn { ToolbarLeft, ToolsRowY, 132.0f, 32.0f };
    Result.ConstructButtonBounds = ConstructBtn;
    {
        const bool Hovered = ConstructBtn.Contains(Cursor);
        Surface.FillRectangle(
            ConstructBtn,
            (Context.ConstructEnabled && Hovered) ? ColorRgba{ 252, 252, 250, 255 } : WorkspaceSurfaceColors::ConstructCream,
            15.5f);
        Surface.StrokeRectangle(ConstructBtn, ColorRgba{ 238, 238, 235, 255 }, 15.5f, 1.0f);

        WorkspaceAppearance::ConstructConstructIcon(
            Surface,
            { ConstructBtn.X + 12.0f, ConstructBtn.Y + 7.5f },
            16.0f,
            WorkspaceSurfaceColors::ConstructDarkInk);
        WorkspaceAppearance::ConstructWeightedText(
            Surface,
            FontWeightClass::Regular,
            { ConstructBtn.X + 34.0f, ConstructBtn.Y + 8.5f },
            11.0f,
            WorkspaceSurfaceColors::ConstructDarkInk,
            Context.ConstructLabel.c_str());

        if (!Context.ConstructShortcutLabel.empty())
        {
            Surface.StrokeLine(
                { ConstructBtn.X + 91.0f, ConstructBtn.Y + 8.0f },
                { ConstructBtn.X + 91.0f, ConstructBtn.Bottom() - 8.0f },
                ColorRgba{ 0, 0, 0, 36 },
                1.0f);
            WorkspaceAppearance::ConstructWeightedText(
                Surface,
                FontWeightClass::Regular,
                { ConstructBtn.X + 98.0f, ConstructBtn.Y + 10.0f },
                9.0f,
                ColorRgba{ 112, 112, 112, 255 },
                Context.ConstructShortcutLabel.c_str());
        }

        if (Context.ConstructEnabled && !OverlayOpenBefore && Hovered && Input.PrimaryPointer.Pressed)
        {
            Result.ConstructClicked = true;
        }
    }

    const Rectangle2D FocusBtn { ConstructBtn.Right() + 8.0f, ToolsRowY, 32.0f, 32.0f };
    Result.FitButtonBounds = FocusBtn;
    {
        const bool Hovered = Context.FitEnabled && !OverlayOpenBefore && FocusBtn.Contains(Cursor);
        if (Hovered)
        {
            Surface.FillRectangle(FocusBtn, ColorRgba{ 34u, 34u, 34u, 255u }, 10.0f);
        }
        Surface.StrokeRectangle(FocusBtn, ColorRgba{ 255, 255, 255, 20 }, 10.0f, 1.0f);
        ToolDeckRepository::ConstructSymbol(
            Surface, "LayoutGrid", { FocusBtn.X + 9.5f, FocusBtn.Y + 9.5f }, 13.0f,
            Hovered ? ColorRgba{ 222u, 222u, 222u, 255u } : ColorRgba{ 119u, 119u, 119u, 255u }, 1.7f);
        if (Hovered && Input.PrimaryPointer.Pressed)
        {
            Result.FitClicked = true;
        }
    }

    const float RenderW = Context.RenderVisible ? 92.0f : 0.0f;
    const Rectangle2D RenderBtn { ToolbarRight - RenderW, ToolsRowY, RenderW, 32.0f };
    Result.RenderButtonBounds = Context.RenderVisible ? RenderBtn : Rectangle2D{};
    const float DiagX = (Context.RenderVisible ? RenderBtn.X : ToolbarRight) - (Context.DiagnosticsVisible ? (8.0f + 32.0f) : 0.0f);
    const Rectangle2D DiagnosticsBtn { DiagX, ToolsRowY, 32.0f, 32.0f };
    const float SplitX = (Context.DiagnosticsVisible ? DiagnosticsBtn.X : (Context.RenderVisible ? RenderBtn.X : ToolbarRight)) -
                         (Context.SplitVisible ? (8.0f + 32.0f) : 0.0f);
    const Rectangle2D SplitBtn { SplitX, ToolsRowY, 32.0f, 32.0f };

    const float ProjMaxW = std::max(96.0f, SplitX - (Context.SplitVisible ? 12.0f : 0.0f) - (FocusBtn.Right() + 8.0f));
    const float ProjW    = std::clamp(ProjMaxW, 96.0f, 190.0f);
    const Rectangle2D ProjectionBtn { FocusBtn.Right() + 8.0f, ToolsRowY, ProjW, 32.0f };
    Result.ProjectionButtonBounds = ProjectionBtn;
    if (Context.ProjectionEnabled && ProjMaxW >= 96.0f)
    {
        ControlPointer ProjPointer = Input.PrimaryPointer;
        if (OverlayOpenBefore && !Context.ProjectionOpen)
        {
            ProjPointer.Enabled = false;
        }
        const bool ProjHovered = ProjPointer.Enabled && ProjectionBtn.Contains({ ProjPointer.X, ProjPointer.Y });
        Surface.FillRectangle(
            ProjectionBtn,
            (ProjHovered || Context.ProjectionOpen) ? ColorRgba{ 36u, 36u, 36u, 255u } : ColorRgba{ 27u, 27u, 27u, 255u },
            10.0f);
        Surface.StrokeRectangle(ProjectionBtn, ColorRgba{ 255, 255, 255, 22 }, 10.0f, 1.0f);
        ToolDeckRepository::ConstructSymbol(
            Surface, Context.ProjectionSymbol, { ProjectionBtn.X + 12.0f, ProjectionBtn.Y + 10.0f }, 12.0f,
            ColorRgba{ 190u, 190u, 190u, 255u }, 1.7f);
        WorkspaceAppearance::ConstructTruncatedText(
            Surface, FontWeightClass::Regular, { ProjectionBtn.X + 32.0f, ProjectionBtn.Y + 10.5f },
            ProjectionBtn.Width - 56.0f, 11.5f, ColorRgba{ 221u, 221u, 221u, 255u }, Context.ProjectionLabel);
        ToolDeckRepository::ConstructSymbol(
            Surface, Context.ProjectionOpen ? "ChevronUp" : "ChevronDown",
            { ProjectionBtn.Right() - 22.0f, ProjectionBtn.Y + 10.0f }, 12.0f,
            ColorRgba{ 119u, 119u, 119u, 255u }, 1.7f);
        if (ProjHovered && ProjPointer.Pressed)
        {
            Result.ProjectionClicked = true;
        }
    }

    auto ConstructSecondaryToolButton = [&](Rectangle2D Btn, bool ToggledOn, auto ConstructIconFn)
    {
        const bool      Hovered = Btn.Contains(Cursor);
        const ColorRgba BtnBg   = ToggledOn ? ColorRgba{ 46, 39, 30, 255 }
                                            : (Hovered ? ColorRgba{ 43, 43, 43, 255 } : ColorRgba{ 26, 26, 26, 255 });
        Surface.FillRectangle(Btn, BtnBg, Btn.Height * 0.5f);
        Surface.StrokeRectangle(
            Btn, ToggledOn ? ColorRgba{ 191, 162, 122, 110 } : ColorRgba{ 255, 255, 255, 20 }, Btn.Height * 0.5f, 1.0f);
        const ColorRgba Ink = ToggledOn ? ColorRgba{ 222, 193, 147, 255 }
                                        : (Hovered ? ColorRgba{ 222, 222, 222, 255 } : ColorRgba{ 170, 170, 170, 255 });
        ConstructIconFn(Point2D{ Btn.X + (Btn.Width - 14.0f) * 0.5f, Btn.Y + (Btn.Height - 14.0f) * 0.5f }, Ink, BtnBg);
        return !OverlayOpenBefore && Hovered && Input.PrimaryPointer.Pressed;
    };

    if (Context.SplitVisible &&
        ConstructSecondaryToolButton(
            SplitBtn,
            Context.SplitEnabled,
            [&](Point2D Origin, ColorRgba Ink, ColorRgba BtnBg)
            { WorkspaceAppearance::ConstructSplitViewportIcon(Surface, Origin, 14.0f, Ink, BtnBg); }))
    {
        Result.SplitClicked = true;
    }

    if (Context.DiagnosticsVisible &&
        ConstructSecondaryToolButton(
            DiagnosticsBtn,
            Context.DiagnosticsEnabled,
            [&](Point2D Origin, ColorRgba Ink, ColorRgba /*BtnBg*/)
            { WorkspaceAppearance::ConstructDiagnosticsIcon(Surface, Origin, 14.0f, Ink); }))
    {
        Result.DiagnosticsClicked = true;
    }

    if (Context.RenderVisible)
    {
        const bool  MenuActive = Context.RenderActive;
        const bool  Hovered    = !OverlayOpenBefore && RenderBtn.Contains(Cursor);
        Surface.FillRectangle(RenderBtn, MenuActive ? ColorRgba{ 46, 39, 30, 255 } : (Hovered ? ColorRgba{ 43, 43, 43, 255 } : ColorRgba{ 26, 26, 26, 255 }), 15.5f);
        Surface.StrokeRectangle(RenderBtn, MenuActive ? ColorRgba{ 191, 162, 122, 110 } : ColorRgba{ 255, 255, 255, 20 }, 15.5f, 1.0f);
        const char* RenderLabel   = Context.RenderLabel.c_str();
        const float RenderLabelW  = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Medium, 10.5f, RenderLabel);
        WorkspaceAppearance::ConstructWeightedText(
            Surface, FontWeightClass::Medium,
            { RenderBtn.Center().X - RenderLabelW * 0.5f - 5.0f, RenderBtn.Y + 9.5f }, 10.5f,
            MenuActive ? ColorRgba{ 222, 193, 147, 255 } : ColorRgba{ 190, 190, 190, 255 }, RenderLabel);
        WorkspaceAppearance::ConstructWeightedText(
            Surface, FontWeightClass::Regular,
            { RenderBtn.Center().X + RenderLabelW * 0.5f - 1.0f, RenderBtn.Y + 10.0f }, 9.0f,
            MenuActive ? ColorRgba{ 222, 193, 147, 255 } : ColorRgba{ 150, 150, 150, 255 }, "v");
        if (Hovered && Input.PrimaryPointer.Pressed)
        {
            Result.RenderClicked = true;
        }
    }

    // 1d. .pv-heading 46px selection heading.
    {
        const float HeadingRowY    = Bounds.Y + SceneRowHeightPx + ConstructRowHeightPx; // +94
        std::string CategoryCaption = Context.CategoryCaption.empty() ? "NOTHING SELECTED" : Context.CategoryCaption;
        for (char& Ch : CategoryCaption)
        {
            Ch = static_cast<char>(std::toupper(static_cast<unsigned char>(Ch)));
        }
        const ColorRgba TitleInk = Context.SelectionPresent ? ColorRgba{ 232u, 232u, 232u, 255u } : ColorRgba{ 106u, 106u, 106u, 255u };
        ToolCluster::ConstructTrackedCaption(
            Surface, { Bounds.X + 14.0f, HeadingRowY + 6.0f, Bounds.Width - 28.0f, 10.0f },
            CategoryCaption, false, false, 8.0f, 1.2f);
        WorkspaceAppearance::ConstructTruncatedText(
            Surface, FontWeightClass::Regular, { Bounds.X + 14.0f, HeadingRowY + 19.0f },
            Bounds.Width - 28.0f, 19.0f, TitleInk, Context.HeadingTitle);
    }

    return Result;
}

void ViewportChromeHost::ConstructOverlay(
    PixelSpace&             OverlaySurface,
    Rectangle2D             PaneBounds,
    const PaneInputReading& LevelsInput)
{
    Levels.ConstructOverlay(OverlaySurface, PaneBounds, LevelsInput);
}

} // namespace Frontier
