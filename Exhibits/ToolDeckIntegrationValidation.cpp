// Headless regression checks for ToolDeck event routing and texture-paint state.
#include "Engine/Components/Controls/ToolDeckBar.h"
#include "Engine/Workspaces/Texturing/TexturePaintSession.h"
#include "Engine/Workspaces/Texturing/TexturePaintViewportPane.h"
#include "Exhibits/SoftwareCanvasRasterizer.h"

#include <cmath>
#include <cstdio>
#include <filesystem>
#include <string_view>

static bool CaptureToolDeckRenders(const std::filesystem::path& Directory)
{
    using namespace Frontier;
    ImGuiContext* Context = ImGui::CreateContext();
    ImGuiIO& Io = ImGui::GetIO();
    Io.IniFilename = nullptr;
    Io.DisplaySize = ImVec2(1280.0f, 700.0f);
    Io.DeltaTime = 1.0f / 60.0f;
    (void)Exhibits::LoadWorkspaceDmSansFont(Io, 12.0f);
    std::filesystem::create_directories(Directory);
    bool Success = true;
    for (const char* Key : { "Scene", "UV", "Material", "Paint", "Pattern", "Stamp", "Bake", "Physics" })
    {
        ToolDeckBar Deck {};
        if (!Deck.ConfigureCurrentWorkspace(Key)) { Success = false; break; }
        ImGui::NewFrame();
        PixelSpace Surface(ImGui::GetForegroundDrawList(), { 0.0f, 0.0f }, 1.0f);
        PaneInputReading Input {};
        Surface.FillRectangle({ 0.0f, 0.0f, 1280.0f, 64.0f }, { 18u, 19u, 22u, 255u });
        Deck.RenderDeckRow(Surface, { 0.0f, 6.0f, 1280.0f, 52.0f }, Input, 1.0 / 60.0);
        ImGui::Render();
        Exhibits::SoftwareRasterCanvas Canvas(1280u, 64u, { 18u, 19u, 22u, 255u });
        Canvas.RasterizeImGuiBatches(ImGui::GetDrawData());
        Success = Canvas.WritePngFile(Directory / (std::string(Key) + ".png")) && Success;
    }
    ImGui::DestroyContext(Context);
    return Success;
}

int main(int argc, char** argv)
{
    using namespace Frontier;
    using namespace Frontier::Workspaces;
    auto Check = [](bool Condition, const char* Message) {
        if (!Condition) std::fprintf(stderr, "[ToolDeckIntegrationValidation] %s\n", Message);
        return Condition;
    };

    TexturePaintSession Session {};
    TexturePaintViewportPane Pane {};
    Pane.AttachSession(&Session);
    int ObservedEvents = 0;
    Pane.AssignToolDeckEventCallback([&](const ToolDeckEvent&) { ++ObservedEvents; });
    auto& Deck = Pane.AccessToolDeck();
    if (!Check(Deck.RunTool("output", "study-mesh") && Pane.QueryMoreToolsSheetOpen(), "Study mesh command must open the study picker") ||
        !Check(Deck.RunTool("output", "study-mesh") && !Pane.QueryMoreToolsSheetOpen(), "Study picker must toggle closed") ||
        !Check(Deck.RunTool("project", "mirror") && Session.Brush.SymmetryMirrorX, "Mirror must enable the brush setting") ||
        !Check(ObservedEvents == 3, "Host callbacks must be chained after pane event handling")) return 1;

    auto* Layer = Session.AccessSelectedLayer();
    if (!Check(Layer != nullptr && Layer->Category == PaintLayerCategory::Paint, "Expected an editable paint layer")) return 1;
    const std::size_t Before = Layer->StrokeDabs.size();
    if (!Check(Session.ApplyViewportPointerStroke(0.2f, 0.3f, true, true), "UV stroke should succeed")) return 1;
    Layer = Session.AccessSelectedLayer();
    if (!Check(Layer->StrokeDabs.size() == Before + 2u &&
               std::abs(Layer->StrokeDabs[Before].U - 0.2f) < 1e-5f &&
               std::abs(Layer->StrokeDabs[Before + 1u].U - 0.8f) < 1e-5f,
               "Mirror should add a reflected UV dab") ||
        !Check(Session.ApplyUndo(), "Mirrored stroke should be undoable") ||
        !Check(Session.AccessSelectedLayer()->StrokeDabs.size() == Before, "Undo should remove both dabs") ||
        !Check(Deck.RunTool("project", "mirror") && !Session.Brush.SymmetryMirrorX, "Mirror must toggle off")) return 1;

    if (!Check(Deck.RunTool("output", "split-view") && Session.ViewportLayout == PaintViewportLayout::SplitView, "Split view command must update session") ||
        !Check(Deck.RunTool("output", "2d-uv") && Session.ViewportLayout == PaintViewportLayout::TwoDOnly &&
               !Deck.QueryToolToggled("Paint", "output", "split-view"), "View toggles must be mutually exclusive")) return 1;

    if (argc == 3 && std::string_view(argv[1]) == "--capture" && !CaptureToolDeckRenders(argv[2]))
    {
        std::fprintf(stderr, "Failed to capture ToolDeck renders.\n");
        return 1;
    }
    std::puts("ToolDeck integration checks passed.");
    return 0;
}
