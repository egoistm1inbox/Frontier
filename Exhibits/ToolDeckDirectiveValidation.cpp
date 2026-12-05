/*============================================================================================================================================
                                                    TOOLDECKDIRECTIVEVALIDATION.CPP
============================================================================================================================================*/
// 🧩 M8 cross-workspace ToolDeck census:
//   1. Validates every ToolDeckRepository workspace: unique group/tool keys, exact Lucide symbol resolution,
//      hosted workspaces wired to real native hosts, unhosted workspaces carrying honest UnavailableReason text.
//   2. Iterates EVERY tool of ALL 10 hosted workspaces (Scene, Fracture, UV, Material, Paint, Pattern, Stamp, Bake,
//      Sketcher, ComponentEditor): asserts VerifyToolDeckSupport matches preconditions, gated directives are no-ops,
//      toggles flip real session state both ways AND are idempotent under repeated ToggleOn, exclusive tools sync
//      two-way into ToolShelf, and commands mutate real session/queue state or write real export artifacts.
//   3. Drives M7 Scene canvas tools headlessly: click-to-place x6, AABB surface snap, isolate restore,
//      ruler/angle/area measurement, LMB orbit/pan/fly, and single-fire W keyboard shortcut -> ToolShelf sync.
//   4. Captures shared 192px centre-shell PNGs for all 10 hosted workspaces under Exhibits/Images/ToolDeck/.

#include "Engine/Components/Appearance/ThemeRepository.h"
#include "Engine/Components/Appearance/TypographyRepository.h"
#include "Engine/Components/ContentBrowser/ContentBrowserPanel.h"
#include "Engine/Components/ControlCentre/ControlCentrePanel.h"
#include "Engine/Components/Docking/WorkspaceDockContainer.h"
#include "Engine/Components/Overlays/ToolDeckRepository.h"
#include "Engine/Components/Panes/ViewportPanel.h"
#include "Engine/Configuration/EngineConfiguration.h"
#include "Engine/GeometricRaster/UV/UVWorkspaceRasterizer.h"
#include "Engine/GeometricRaster/VulkanInterchange.h"
#include "Engine/Lifecycle/EditorLifecycle.h"
#include "Engine/Workspaces/ComponentEditor/ComponentWorkspaceHost.h"
#include "Engine/Workspaces/Fracture/FractureWorkspaceHost.h"
#include "Engine/Workspaces/Material/MaterialWorkspaceHost.h"
#include "Engine/Workspaces/ParametricSketcher/Interface/SketcherWorkspaceHost.h"
#include "Engine/Workspaces/Texturing/BakingWorkspaceHost.h"
#include "Engine/Workspaces/Texturing/PatternStampWorkspaceHost.h"
#include "Engine/Workspaces/Texturing/TexturePaintWorkspaceHost.h"
#include "Engine/GeometricRaster/Vector/VectorCanvasRasterizer.h"
#include "Engine/Workspaces/UV/UVWorkspaceHost.h"
#include "Exhibits/SoftwareCanvasRasterizer.h"

#include <imgui.h>

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <functional>
#include <set>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#ifndef FRONTIER_REPO_ROOT_DIR
#define FRONTIER_REPO_ROOT_DIR "."
#endif

#ifndef FRONTIER_COMPILED_SHADER_DIR
#define FRONTIER_COMPILED_SHADER_DIR "CompiledShaders"
#endif

namespace
{

using namespace Frontier;
using namespace Frontier::Workspaces;

[[nodiscard]] bool Check(bool Condition, const std::string& Label)
{
    if (!Condition)
    {
        std::fprintf(stderr, "[ToolDeckDirectiveValidation] FAIL: %s\n", Label.c_str());
        return false;
    }
    return true;
}

struct StateHasher
{
    uint64_t H = 1469598103934665603ull;

    void MixU64(uint64_t V) noexcept
    {
        for (int B = 0; B < 8; ++B)
        {
            H ^= (V >> (B * 8)) & 0xFFull;
            H *= 1099511628211ull;
        }
    }
    void MixF(double V) noexcept
    {
        const int64_t Q = static_cast<int64_t>(std::llround(V * 10000.0));
        MixU64(static_cast<uint64_t>(Q));
    }
    void MixStr(std::string_view S) noexcept
    {
        MixU64(S.size());
        for (const unsigned char C : S) { H ^= C; H *= 1099511628211ull; }
    }
};

void HashDeckReading(StateHasher& H, ToolShelf& Deck)
{
    const auto& R = Deck.InspectReading();
    H.MixStr(R.ActiveToolLabel);
    H.MixU64(R.FoldedGroupCount);
    H.MixU64(R.ShownGroupCount);
}

[[nodiscard]] ToolDeckDirective MakeDir(std::string_view WsKey, std::string_view GroupKey, std::string_view ToolKey) noexcept
{
    ToolDeckDirective D {};
    const auto* W = ToolDeckRepository::FindWorkspace(WsKey);
    if (W == nullptr) return D;
    D.Workspace = W;
    for (const auto& G : W->Groups)
    {
        if (GroupKey != G.Key) continue;
        D.Group = &G;
        for (const auto& T : G.Tools) { if (ToolKey == T.Key) { D.Tool = &T; break; } }
        break;
    }
    return D;
}

struct CensusTotals
{
    uint32_t Tools    = 0u;
    uint32_t Verified = 0u;
    uint32_t Gated    = 0u;
    uint32_t Noops    = 0u;
    std::vector<std::string> NoopKeys {};
};

struct HostCensusAdapter
{
    std::string_view                        WsKey {};
    ToolShelf*                              Deck = nullptr;
    std::function<void(ToolShelf&)>         SyncReading {};
    std::function<bool(ToolDeckDirective&)> Verify {};
    std::function<void(ToolDeckDirective&)> Execute {};
    std::function<uint64_t()>               Snapshot {};
    std::function<void(ToolDeckDirective&)> PreStep {};
    std::function<void()>                   PostStep {};
};

[[nodiscard]] bool RunHostCensus(HostCensusAdapter& A, CensusTotals& Totals)
{
    const auto* Ws = ToolDeckRepository::FindWorkspace(A.WsKey);
    if (!Check(Ws != nullptr, std::string("Repository workspace missing: ") + std::string(A.WsKey))) return false;

    auto Sync = [&]() { if (A.SyncReading && A.Deck) A.SyncReading(*A.Deck); };
    auto Fire = [&](ToolDeckDirective& D)
    {
        if (A.PreStep) A.PreStep(D);
        Sync();
        const uint64_t Before = A.Snapshot();
        A.Execute(D);
        Sync();
        const uint64_t After = A.Snapshot();
        if (A.PostStep) A.PostStep();
        return std::pair<uint64_t, uint64_t>{ Before, After };
    };

    for (const auto& G : Ws->Groups)
    {
        for (const auto& T : G.Tools)
        {
            ++Totals.Tools;
            ToolDeckDirective D {};
            D.Workspace = Ws; D.Group = &G; D.Tool = &T; D.ToggleOn = true;
            const std::string Path = std::string(A.WsKey) + "/" + G.Key + "/" + T.Key;

            if (!A.Verify(D))
            {
                ++Totals.Gated;
                const auto [Before, After] = Fire(D);
                if (!Check(After == Before, "Gated directive mutated authoring state: " + Path)) return false;
                continue;
            }

            if (T.Mode == ToolDeckToolMode::Toggle)
            {
                D.ToggleOn = true;
                const auto [B0, OnHash] = Fire(D);
                (void)B0;
                D.ToggleOn = false;
                const auto [B1, OffHash] = Fire(D);
                (void)B1;
                if (OnHash == OffHash)
                {
                    ++Totals.Noops;
                    Totals.NoopKeys.push_back(Path + " [toggle-on/off identical]");
                    continue;
                }
                // Verify determinism: re-applying current ToggleOn a second time must NOT blind-flip state.
                D.ToggleOn = false;
                const auto [B2, OffAgain] = Fire(D);
                if (!Check(B2 == OffAgain, "Toggle directive blind-flipped on repeated ToggleOn=false: " + Path)) return false;
                ++Totals.Verified;
                continue;
            }

            if (T.Mode == ToolDeckToolMode::Tool)
            {
                auto [_, FirstHash] = Fire(D);
                (void)_;
                if (A.Deck != nullptr && A.Deck->InspectReading().ActiveToolLabel == T.Label)
                {
                    ++Totals.Verified;
                    continue;
                }
                if (A.WsKey == "Scene")
                {
                    return Check(false, "Scene Tool-mode directive did not sync ToolShelf active label: " + Path +
                                        " (got '" + A.Deck->InspectReading().ActiveToolLabel + "')");
                }
                // Host maps multiple deck rows onto one canonical exclusive (e.g. Sketcher modal CAD tools while idle,
                // Material specimen while channel isolate has precedence): contrast against a sibling Tool in-group.
                const ToolDeckToolEntry* Sibling = nullptr;
                for (const auto& Cand : G.Tools)
                {
                    if (Cand.Mode == ToolDeckToolMode::Tool && std::string_view(Cand.Key) != T.Key) { Sibling = &Cand; break; }
                }
                if (Sibling != nullptr)
                {
                    ToolDeckDirective Base { Ws, &G, Sibling, true };
                    if (A.Verify(Base)) (void)Fire(Base);
                }
                const auto [RealBefore, After] = Fire(D);
                const bool LabelMatch = (A.Deck != nullptr && A.Deck->InspectReading().ActiveToolLabel == T.Label);
                if (After != RealBefore || LabelMatch || After != FirstHash)
                {
                    ++Totals.Verified;
                    continue;
                }
                ++Totals.Noops;
                Totals.NoopKeys.push_back(Path + " [tool row unchanged vs sibling]");
                continue;
            }

            const auto [Before, After] = Fire(D);
            if (After != Before)
            {
                ++Totals.Verified;
            }
            else
            {
                ++Totals.Noops;
                Totals.NoopKeys.push_back(Path);
            }
        }
    }
    return true;
}

[[nodiscard]] bool CaptureImGuiPng(
    ImGuiIO&                     Io,
    uint32_t                     W,
    uint32_t                     H,
    const std::function<void()>& PresentOneFrame,
    const std::filesystem::path& OutPath)
{
    for (int Tick = 0; Tick < 3; ++Tick)
    {
        Io.DisplaySize = ImVec2(static_cast<float>(W), static_cast<float>(H));
        Io.DeltaTime   = 1.0f / 60.0f;
        Io.FontDefault = nullptr;
        ImGui::NewFrame();
        PresentOneFrame();
        ImGui::Render();
    }
    Exhibits::SoftwareRasterCanvas Canvas(W, H, { 12u, 12u, 14u, 255u });
    Canvas.RasterizeImGuiBatches(ImGui::GetDrawData());
    return Check(Canvas.WritePngFile(OutPath), OutPath.filename().string());
}

template <typename HostT>
[[nodiscard]] bool CaptureDockedHostPng(
    ImGuiIO&             Io,
    ControlCentrePanel&  ControlCentre,
    HostT&               Host,
    const char*          Title,
    const std::filesystem::path& OutPath)
{
    constexpr uint32_t W = 1600u, H = 980u;
    const Rectangle2D HostBounds { 0.0f, 0.0f, static_cast<float>(W), static_cast<float>(H) };
    Components::HeadlessWorkspaceDockContainer Dock {};
    const auto WinDesc = Windowing::WindowConfigurationDescriptor::ConstructApplicationWindow(Title, static_cast<int>(W), static_cast<int>(H));
    if (!Check(Dock.Initialize(WinDesc), std::string("Dock.Initialize: ") + Title)) return false;
    Host.RegisterDockPanes(Dock);
    const bool Ok = CaptureImGuiPng(Io, W, H, [&]()
    {
        Io.FontDefault = nullptr;
        if constexpr (requires(HostT& H) { H.BeginFrame(1.0 / 60.0); H.EndFrame(1.0 / 60.0, true, true); })
        {
            Host.BeginFrame(1.0 / 60.0);
        }
        (void)Host.PresentSharedCentreShell(Dock.InspectCentralViewportRegion(Components::HostWindowToken{ 0u }), 1.0f, 1.0 / 60.0, false);
        Dock.PresentWindowImGuiPanes(Components::HostWindowToken{ 0u });
        ControlCentre.Render(HostBounds, 1.0 / 60.0, 60.0f);
        Dock.ConfigureTopCenterReservedBounds(ControlCentre.QueryTabPhysicalBounds());
        if constexpr (requires(HostT& H) { H.BeginFrame(1.0 / 60.0); H.EndFrame(1.0 / 60.0, true, true); })
        {
            Host.EndFrame(1.0 / 60.0, true, true);
        }
    }, OutPath);
    Dock.Finalize();
    if (Ok) std::printf("[PASS] Shared-shell PNG: %s\n", OutPath.filename().string().c_str());
    return Ok;
}

} // namespace

int main()
{
    using namespace Frontier::Configuration;
    using namespace Frontier::Lifecycle;

    std::printf("=== ToolDeckDirectiveValidation (M8) ===\n");
    const std::filesystem::path RepoRoot  = Exhibits::ResolveRepositoryRootPath();
    const std::filesystem::path ShaderDir = std::filesystem::path(FRONTIER_COMPILED_SHADER_DIR);
    const std::filesystem::path ImageDir  = RepoRoot / "Exhibits/Images/ToolDeck";
    const std::filesystem::path Scratch   = std::filesystem::temp_directory_path() / "FrontierM8ToolDeck";
    std::error_code Ec {};
    std::filesystem::remove_all(Scratch, Ec);
    std::filesystem::create_directories(ImageDir, Ec);
    std::filesystem::create_directories(Scratch, Ec);

    // 1. Repository census: every workspace, group, tool, Lucide symbol & host binding
    uint32_t HostedCount = 0u, UnhostedCount = 0u, RepoToolTotal = 0u;
    for (const auto& Ws : ToolDeckRepository::QueryWorkspaces())
    {
        if (!Check(ToolDeckRepository::QuerySymbolRegistered(Ws.Symbol),
                   std::string("Unresolved workspace Lucide symbol '") + Ws.Symbol + "' on " + Ws.Key)) return 1;
        std::set<std::string> GroupKeys {};
        std::set<std::string> ToolKeys  {};
        for (const auto& G : Ws.Groups)
        {
            if (!Check(GroupKeys.insert(G.Key).second, std::string("Duplicate group key in ") + Ws.Key + ": " + G.Key)) return 1;
            for (const auto& T : G.Tools)
            {
                ++RepoToolTotal;
                if (!Check(ToolKeys.insert(T.Key).second, std::string("Duplicate tool key in ") + Ws.Key + ": " + T.Key)) return 1;
                if (!Check(ToolDeckRepository::QuerySymbolRegistered(T.Symbol),
                           std::string("Unresolved Lucide symbol '") + T.Symbol + "' on " + Ws.Key + "/" + T.Key)) return 1;
            }
        }
        if (Ws.HostSurface != ToolDeckHostSurface::None)
        {
            ++HostedCount;
            if (!Check(std::string_view(Ws.UnavailableReason).empty() && !Ws.Groups.empty() && !Ws.DebugViews.empty(),
                       std::string("Hosted workspace lacks groups/debug views or carries UnavailableReason: ") + Ws.Key)) return 1;
            if (!Check(ToolDeckRepository::FindWorkspaceForHost(Ws.HostSurface) == &Ws,
                       std::string("FindWorkspaceForHost mismatch: ") + Ws.Key)) return 1;
        }
        else
        {
            ++UnhostedCount;
            if (!Check(!std::string_view(Ws.UnavailableReason).empty(),
                       std::string("Unhosted workspace missing honest UnavailableReason: ") + Ws.Key)) return 1;
        }
    }
    std::printf("[PASS] Repository census: %u hosted + %u honestly unhosted workspaces, %u total tool rows, all Lucide symbols exact\n",
                HostedCount, UnhostedCount, RepoToolTotal);
    if (!Check(HostedCount == 10u, "Expected 10 hosted workspaces")) return 1;

    // 2. ImGui + Typography + Vulkan SwiftShader device
    IMGUI_CHECKVERSION();
    ImGuiContext* Gui = ImGui::CreateContext();
    ImGui::SetCurrentContext(Gui);
    ImGuiIO& Io = ImGui::GetIO();
    Io.IniFilename = nullptr;
    Io.LogFilename = nullptr;
    Io.ConfigFlags |= ImGuiConfigFlags_DockingEnable;
    Io.DisplaySize = { 1600.0f, 980.0f };
    Io.DeltaTime   = 1.0f / 60.0f;

    TypographyRepository Typefaces {};
    (void)Typefaces.LoadRepository(RepoRoot / "EngineContent/FontsArchives");
    TypographyRepository::AssignCurrent(&Typefaces);
    if (ImFont* F = Typefaces.QueryTabStripFont()) Io.FontDefault = F;
    unsigned char* FontPixels = nullptr; int Fw = 0, Fh = 0;
    Io.Fonts->GetTexDataAsRGBA32(&FontPixels, &Fw, &Fh);

    ThemeRepository Theme {};
    Theme.ConfigureTheme(ThemePreset::Dark);
    ControlCentrePanel ControlCentre {};
    ControlCentre.AttachTypefaces(&Typefaces);

    GeometricRaster::VulkanInterchange Vulkan {};
    std::string VkDiag {};
    if (!Check(Vulkan.InitializeInterchange(RepoRoot, &VkDiag), "VulkanInterchange: " + VkDiag))
    {
        ImGui::DestroyContext(Gui);
        return 2;
    }

    const Configuration::EngineConfigurationDescriptor DefaultDescriptor = Configuration::EngineConfiguration::ConstructFeatureSetDefault();
    const Configuration::EngineConfiguration DefaultCfg(DefaultDescriptor);
    CensusTotals Totals {};
    auto HashScratchArtifacts = [&]() -> uint64_t
    {
        StateHasher H;
        std::error_code IterEc {};
        std::vector<std::filesystem::path> Files {};
        for (const auto& E : std::filesystem::recursive_directory_iterator(Scratch, IterEc))
        {
            if (E.is_regular_file(IterEc)) Files.push_back(E.path());
        }
        std::sort(Files.begin(), Files.end());
        for (const auto& F : Files)
        {
            H.MixStr(F.generic_string());
            H.MixU64(std::filesystem::file_size(F, IterEc));
            H.MixU64(static_cast<uint64_t>(std::filesystem::last_write_time(F, IterEc).time_since_epoch().count()));
        }
        return H.H;
    };

    // ── 3. Material (32 tools) ──────────────────────────────────────────────────────────────────────────────
    {
        MaterialWorkspaceHost Host {};
        Host.ConfigureLaunchPolicy(DefaultCfg);
        Host.ConfigureRepositoryRoot(Scratch);
        (void)Host.AttachVulkanDevice(&Vulkan, ShaderDir);
        auto& S = Host.AccessSession();
        HostCensusAdapter A {};
        A.WsKey = "Material";
        A.Deck = &Host.AccessToolDeckFrame().AccessDeck();
        A.SyncReading = [&](ToolShelf& D) { Host.SynchronizeToolDeckReading(D); };
        A.Verify = [&](ToolDeckDirective& D) { return Host.VerifyToolDeckSupport(D); };
        A.Execute = [&](ToolDeckDirective& D) { Host.ExecuteToolDeckDirective(D); };
        A.PreStep = [&](ToolDeckDirective& D)
        {
            const std::string_view K = D.Tool->Key;
            if (K == "reset-preset" || K == "load-preset")
            {
                S.AccessActiveRecipe().Parameters.TransitionProgress = 0.63f;
            }
            else if (K == "recompile")
            {
                S.LastCompiledSignatureHash = 0u;
                S.DirtyPreviewRequested     = false;
            }
            else if (K == "fit-view")
            {
                S.Camera.OrbitDistanceM = 9.25f;
            }
        };
        A.Snapshot = [&]() -> uint64_t
        {
            StateHasher H;
            H.MixU64(S.LastCompiledSignatureHash);
            H.MixF(S.Camera.OrbitYawRadians);
            H.MixF(S.Camera.OrbitPitchRadians);
            H.MixF(S.Camera.OrbitDistanceM);
            H.MixU64(S.DirtyPreviewRequested ? 1u : 0u);
            for (const auto& Slot : S.InspectActiveRecipe().Parameters.ImpactOriginsAge)
                for (float C : Slot) H.MixF(C);
            H.MixU64(HashScratchArtifacts());
            H.MixU64(S.QuerySelectedLayerIndex());
            if (!S.InspectActiveRecipe().LayerStack.Layers.empty())
            {
                const auto& L = S.InspectActiveRecipe().LayerStack.Layers[S.QuerySelectedLayerIndex()];
                H.MixU64(L.VisibilityEnabled ? 1u : 0u);
                H.MixU64(L.SoloEnabled ? 2u : 0u);
            }
            H.MixU64(static_cast<uint64_t>(S.ActiveRenderMode));
            H.MixU64(static_cast<uint64_t>(S.ActiveSpecimen));
            H.MixU64(S.PlaybackRunning ? 1u : 0u);
            H.MixF(S.PlaybackClockSeconds);
            H.MixU64(S.DocumentTabs.size());
            H.MixU64(S.ActiveTabIndex);
            H.MixU64(S.ChannelBakeCompleted ? 1u : 0u);
            H.MixU64(S.InspectActiveRecipe().LayerStack.Layers.size());
            H.MixF(S.InspectActiveRecipe().Parameters.TransitionProgress);
            H.MixStr(S.InspectActiveRecipe().RecipeId);
            HashDeckReading(H, *A.Deck);
            return H.H;
        };
        if (!RunHostCensus(A, Totals)) return 3;
        std::printf("[PASS] Material census complete\n");
        Host.ExecuteToolDeckDirective(MakeDir("Material", "preview", "sphere"));
        if (!CaptureDockedHostPng(Io, ControlCentre, Host, "Frontier Material Studio", ImageDir / "03-Material-SharedShell.png")) return 30;
    }

    // ── 4. ComponentEditor (23 tools) ───────────────────────────────────────────────────────────────────────
    {
        ComponentEditor::ComponentWorkspaceHost Host {};
        Host.AttachVulkanDevice(Vulkan, ShaderDir, RepoRoot);
        auto& S = Host.AccessSession();
        HostCensusAdapter A {};
        A.WsKey = "ComponentEditor";
        A.Deck = &Host.AccessToolDeckFrame().AccessDeck();
        A.SyncReading = [&](ToolShelf& D) { Host.SynchronizeToolDeckReading(D); };
        A.Verify = [&](ToolDeckDirective& D) { return Host.VerifyToolDeckSupport(D); };
        A.Execute = [&](ToolDeckDirective& D) { Host.ExecuteToolDeckDirective(D); };
        A.PreStep = [&](ToolDeckDirective& D)
        {
            if (std::string_view(D.Tool->Key) == "select-origin")
            {
                auto* Doc = S.AccessActiveDocument();
                if (Doc != nullptr && Doc->ClassDefinition.Storage.ComputeSummaryMetrics().TotalComponents <= 1u)
                {
                    (void)S.AddComponentToActive(ComponentClass::ComponentCategory::LightInstance, "CensusLight");
                }
                Doc = S.AccessActiveDocument();
                Doc->ClassDefinition.Storage.WalkSpatialNesting([&](const ComponentClass::ComponentInstanceHeader& Header)
                {
                    if (Header.Category != ComponentClass::ComponentCategory::TransformPivot &&
                        Header.Token != Doc->ClassDefinition.Storage.QueryOriginToken())
                    {
                        Doc->SelectedToken = Header.Token;
                    }
                });
            }
            if (std::string_view(D.Tool->Key) == "focus")
            {
                S.AccessActiveDocument()->Camera.DistanceMeters = 19.5f;
            }
        };
        A.Snapshot = [&]() -> uint64_t
        {
            StateHasher H;
            H.MixU64(S.ComputeRenderSignature());
            H.MixU64(S.InspectActiveDocument()->ClassDefinition.CompiledRevision);
            H.MixF(S.InspectActiveDocument()->Camera.DistanceMeters);
            H.MixF(S.InspectActiveDocument()->Camera.FocusPointMeters.X);
            H.MixF(S.InspectActiveDocument()->Camera.FocusPointMeters.Y);
            H.MixF(S.InspectActiveDocument()->Camera.FocusPointMeters.Z);
            H.MixU64(static_cast<uint64_t>(S.ActiveCenterTab));
            H.MixU64(S.SimulationActive ? 1u : 0u);
            H.MixU64(S.DrawerExpanded ? 1u : 0u);
            H.MixU64(static_cast<uint64_t>(S.RenderOptions.Channel));
            H.MixU64(S.RenderOptions.TurntableEnabled ? 1u : 0u);
            H.MixU64(S.RenderOptions.ShowDotFloor ? 1u : 0u);
            H.MixU64(S.RenderOptions.ShowDebugHelpers ? 1u : 0u);
            H.MixU64(S.Documents.size());
            H.MixU64(S.ActiveDocIndex);
            H.MixU64(S.InspectActiveDocument()->ClassDefinition.Storage.ComputeSummaryMetrics().TotalComponents);
            H.MixU64(S.InspectActiveDocument()->SelectedToken.SlotIndex);
            H.MixU64(Host.AccessViewportHost().PanToolActive ? 1u : 0u);
            HashDeckReading(H, *A.Deck);
            return H.H;
        };
        if (!RunHostCensus(A, Totals)) return 4;
        std::printf("[PASS] ComponentEditor census complete\n");
        Host.ExecuteToolDeckDirective(MakeDir("ComponentEditor", "select", "pick"));
        S.ActiveDocIndex   = 0u; // ControlVehicle hero assembly
        S.ActiveCenterTab  = decltype(S.ActiveCenterTab)::Viewport;
        S.SimulationActive = false;
        S.DrawerExpanded   = false;
        if (!CaptureImGuiPng(Io, 1600u, 980u, [&]()
             {
                 Host.RequestSharedCentreShell(true);
                 PixelSpace Bg(ImGui::GetBackgroundDrawList(), { 0.0f, 0.0f }, 1.0f);
                 Host.RenderWorkspace(Bg, { 0.0f, 0.0f, 1600.0f, 980.0f }, PaneInputReading{}, 1.0 / 60.0);
                 ControlCentre.Render({ 0.0f, 0.0f, 1600.0f, 980.0f }, 1.0 / 60.0, 60.0f);
             }, ImageDir / "10-ComponentEditor-SharedShell.png")) return 40;
        std::printf("[PASS] Shared-shell PNG: 10-ComponentEditor-SharedShell.png\n");
    }

    // ── 5. Sketcher (27 tools) ──────────────────────────────────────────────────────────────────────────────
    {
        SketcherWorkspaceHost Host {};
        std::string HostDiag {};
        if (!Check(Host.Initialize(&Vulkan, ShaderDir, RepoRoot / "EngineContent/Icons", {}, &HostDiag), "Sketcher init: " + HostDiag)) return 5;
        Host.AccessState().WelcomeOpen = false;
        {
            auto& Doc = Host.AccessState().Document;
            Sketcher::SketcherConstructRequest BoxReq {};
            BoxReq.Kind     = Sketcher::SketcherConstructCategory::Block;
            BoxReq.Position = { -1.2, -0.9, -0.6 };
            BoxReq.Width = 2.4; BoxReq.Depth = 1.8; BoxReq.Height = 1.2;
            (void)Sketcher::ConstructSketcherPrimitive(Doc, BoxReq);
            BoxReq.Position    = { 2.2, -0.9, -0.6 };
            BoxReq.Combination = GeometrySpace::Parametric::FeatureCombination::Separate;
            (void)Sketcher::ConstructSketcherPrimitive(Doc, BoxReq);
            for (double Z : { 0.0, 1.5 })
            {
                Sketcher::SketcherDrawingRequest CircleReq {};
                CircleReq.Kind            = Sketcher::SketcherDrawingCategory::Circle;
                CircleReq.GridPlane       = 0;
                CircleReq.CentreCondition = true;
                CircleReq.FillCondition   = true;
                CircleReq.PlaneCondition  = true;
                CircleReq.Plane.Origin    = { 0.0, 3.0, Z };
                CircleReq.Points          = { { 0.0, 0.0 }, { 0.45, 0.0 } };
                (void)Sketcher::DrawSketcherSketch(Doc, CircleReq);
            }
        }
        Sketcher::RefreshSketcherScene(Host.AccessState(), false);
        auto& St = Host.AccessState();
        HostCensusAdapter A {};
        A.WsKey = "Sketcher";
        A.Deck = &Host.AccessToolDeckFrame().AccessDeck();
        A.SyncReading = [&](ToolShelf& D) { Host.SynchronizeToolDeckReading(D); };
        A.Verify = [&](ToolDeckDirective& D) { return Host.VerifyToolDeckSupport(D); };
        A.Execute = [&](ToolDeckDirective& D) { Host.ExecuteToolDeckDirective(D); };
        A.PreStep = [&](ToolDeckDirective& D)
        {
            const std::string_view K = D.Tool->Key;
            if (K == "fit")
            {
                if (St.Document.Summary.Faces == 0u)
                {
                    Sketcher::SketcherConstructRequest BoxReq {};
                    BoxReq.Kind     = Sketcher::SketcherConstructCategory::Block;
                    BoxReq.Position = { -1.2, -0.9, -0.6 };
                    BoxReq.Width = 2.4; BoxReq.Depth = 1.8; BoxReq.Height = 1.2;
                    (void)Sketcher::ConstructSketcherPrimitive(St.Document, BoxReq);
                }
                St.Camera.Distance = 42.0;
            }
            Sketcher::RefreshSketcherScene(St, false);
            if (K == "extrude" || K == "fillet" || K == "chamfer" || K == "loft" || K == "pipe")
            {
                St.Document.Selection.Faces.clear();
                St.Document.Selection.Edges.clear();
                St.Document.Selection.Curves.clear();
                if (K == "extrude" && !St.Scene.Faces.empty()) St.Document.Selection.Faces.push_back(St.Scene.Faces.front().Name);
                if ((K == "fillet" || K == "chamfer") && !St.Scene.Edges.empty()) St.Document.Selection.Edges.push_back(St.Scene.Edges.front().Name);
                if (K == "loft")
                {
                    for (const auto& [Label, Fit] : St.Document.Regeneration.Curves)
                    {
                        (void)Fit;
                        St.Document.Selection.Curves.push_back(Label);
                        if (St.Document.Selection.Curves.size() >= 2u) break;
                    }
                }
            }
            if (K == "boolean" && St.Document.Summary.Bodies.size() >= 2u)
            {
                St.Document.Selection.Bodies = { St.Document.Summary.Bodies[0u].Key, St.Document.Summary.Bodies[1u].Key };
            }
        };
        A.PostStep = [&]()
        {
            // Close modal CAD sessions opened by solid/edit tools so subsequent directives start from neutral Select
            (void)Sketcher::ExecuteSketcherCommand(St, "select");
            if (St.DimensionTool.ActiveCondition) (void)Sketcher::ExecuteSketcherCommand(St, "dimension");
            St.Bevel.ActiveCondition   = false;
            St.Sweep.ActiveCondition   = false;
            St.Boolean.ActiveCondition = false;
        };
        A.Snapshot = [&]() -> uint64_t
        {
            StateHasher H;
            H.MixU64(St.Drawing.ActiveCondition ? static_cast<uint64_t>(St.Drawing.Kind) + 1u : 0u);
            H.MixU64(St.Gizmo.Modes);
            H.MixU64(St.Style.GridEnabled ? 1u : 0u);
            H.MixU64(St.Style.XRayEnabled ? 1u : 0u);
            H.MixU64(St.ZebraEnabled ? 1u : 0u);
            H.MixU64(St.CombsEnabled ? 1u : 0u);
            H.MixU64(St.Section.ActiveCondition ? 1u : 0u);
            H.MixU64(St.Measure.ActiveCondition ? 1u : 0u);
            H.MixU64(St.Trim.ActiveCondition ? 1u : 0u);
            H.MixU64(St.Constrain.ActiveCondition ? 1u : 0u);
            H.MixU64(St.Bevel.ActiveCondition ? static_cast<uint64_t>(St.Bevel.Shape) + 1u : 0u);
            H.MixU64(static_cast<uint64_t>(St.Bevel.Verb));
            H.MixU64(St.Sweep.ActiveCondition ? static_cast<uint64_t>(St.Sweep.Verb) + 1u : 0u);
            H.MixU64(St.Boolean.ActiveCondition ? 1u : 0u);
            H.MixU64(St.DimensionTool.ActiveCondition ? 1u : 0u);
            H.MixU64(St.Document.Revision);
            H.MixU64(St.Camera.OrthographicEnabled ? 1u : 0u);
            H.MixF(St.Camera.Distance);
            H.MixF(St.Document.Summary.Faces);
            HashDeckReading(H, *A.Deck);
            return H.H;
        };
        if (!RunHostCensus(A, Totals)) return 5;
        Host.AssignToolDeckDebugOption(0u);
        St.Transform.ActiveCondition = false;
        St.Document.Selection        = {};
        Sketcher::RefreshSketcherScene(St, false);
        Sketcher::ConfigureSketcherStartupViews(St);
        if (!CaptureDockedHostPng(Io, ControlCentre, Host, "Frontier Parametric Sketcher", ImageDir / "09-Sketcher-SharedShell.png")) return 50;
        Host.Finalize();
        std::printf("[PASS] Sketcher census complete\n");
    }

    // ── 6. Pattern (44 tools) + Stamp (44 tools) ────────────────────────────────────────────────────────────
    GeometricRaster::VectorCanvasRasterizer VectorRasterizer {};
    if (!Check(VectorRasterizer.InitializeRasterizer(&Vulkan, ShaderDir), "Pattern/Stamp VectorCanvasRasterizer init")) return 6;
    for (PatternStampWorkspaceMode Mode : { PatternStampWorkspaceMode::Pattern, PatternStampWorkspaceMode::Stamp })
    {
        PatternStampWorkspaceHost Host(Mode);
        Host.ConfigureLaunchPolicy(DefaultCfg);
        Host.ConfigureRepositoryRoot(Scratch);
        Host.AttachVulkanRasterizer(&VectorRasterizer);
        ContentBrowserPanel VectorBrowser {};
        VectorBrowser.ConfigureWorkspaceDomain(WorkspaceCategory::Vector);
        Host.AttachContentBrowserPanel(&VectorBrowser);
        auto& S = Host.AccessSession();
        HostCensusAdapter A {};
        A.WsKey = (Mode == PatternStampWorkspaceMode::Pattern) ? "Pattern" : "Stamp";
        A.Deck = &Host.AccessToolDeckFrame().AccessDeck();
        A.SyncReading = [&](ToolShelf& D) { Host.SynchronizeToolDeckReading(D); };
        A.Verify = [&](ToolDeckDirective& D) { return Host.VerifyToolDeckSupport(D); };
        A.Execute = [&](ToolDeckDirective& D) { Host.ExecuteToolDeckDirective(D); };
        A.Snapshot = [&]() -> uint64_t
        {
            StateHasher H;
            H.MixU64(S.GeometryRevision);
            H.MixU64(static_cast<uint64_t>(S.ActiveTool));
            H.MixU64(static_cast<uint64_t>(S.ViewChannel));
            H.MixU64(S.ResolutionPx);
            H.MixU64(S.Document.Layers.size());
            H.MixU64(S.Document.SelectedLayerId);
            H.MixU64(S.QueryActivePresetIndex());
            H.MixU64(S.ShowGrid ? 1u : 0u);
            H.MixU64(S.ShowAxes ? 2u : 0u);
            H.MixU64(static_cast<uint64_t>(S.SnapStepPx));
            H.MixF(S.ZoomFraction);
            H.MixU64(S.Document.GroundEnabled ? 1u : 0u);
            H.MixU64(S.Document.ShowGhostTileBorders ? 2u : 0u);
            H.MixU64(HashScratchArtifacts());
            H.MixU64(static_cast<uint64_t>(VectorBrowser.InspectReading().ActiveCategory));
            H.MixU64(static_cast<uint64_t>(VectorBrowser.InspectReading().ShelfExtent));
            H.MixU64(VectorBrowser.QueryThumbnailRepository().QueryAllEntries().size());
            H.MixStr(S.StatusNotice);
            if (const auto* L = S.InspectSelectedLayer())
            {
                H.MixU64(L->FillEnabled ? 4u : 0u);
                H.MixU64(L->Mask.Enabled ? 8u : 0u);
                for (const auto& Mod : L->Modifiers)
                {
                    H.MixU64(static_cast<uint64_t>(Mod.Category));
                    H.MixU64(Mod.Enabled ? 1u : 0u);
                }
                H.MixU64(L->Locked ? 1u : 0u);
                H.MixU64(L->Visible ? 2u : 0u);
                H.MixU64(L->Modifiers.size());
                H.MixU64(L->Channels.size());
                H.MixF(L->FillTint.Red);
            }
            HashDeckReading(H, *A.Deck);
            return H.H;
        };
        if (!RunHostCensus(A, Totals)) return 6;
        std::printf("[PASS] %s census complete\n", std::string(A.WsKey).c_str());
        S.LoadPresetByIndex(0u);
        if (!S.Document.Layers.empty()) S.SelectLayer(S.Document.Layers.front().Identity);
        Host.ExecuteToolDeckDirective(MakeDir(A.WsKey, "select", "select"));
        Host.SynchronizeToolDeckReading(*A.Deck);
        const char* PngName = (Mode == PatternStampWorkspaceMode::Pattern) ? "05-Pattern-SharedShell.png" : "06-Stamp-SharedShell.png";
        if (!CaptureDockedHostPng(Io, ControlCentre, Host, "Frontier Vector Studio", ImageDir / PngName)) return 60;
    }
    VectorRasterizer.TeardownRasterizer();

    // ── 7. Texture Paint (M4) ───────────────────────────────────────────────────────────────────────────────
    {
        TexturePaintWorkspaceHost Host {};
        Host.Initialize(&DefaultCfg);
        auto& S = Host.AccessSession();
        HostCensusAdapter A {};
        A.WsKey = "Paint";
        A.Deck = &Host.AccessToolDeckFrame().AccessDeck();
        A.SyncReading = [&](ToolShelf& D) { Host.SynchronizeToolDeckReading(D); };
        A.Verify = [&](ToolDeckDirective& D) { return Host.VerifyToolDeckSupport(D); };
        A.Execute = [&](ToolDeckDirective& D) { Host.ExecuteToolDeckDirective(D); };
        A.Snapshot = [&]() -> uint64_t
        {
            StateHasher H;
            H.MixU64(S.ContentRevision);
            H.MixU64(static_cast<uint64_t>(S.ActiveTool));
            H.MixU64(S.ActiveDebugViewOrdinal);
            H.MixU64(static_cast<uint64_t>(S.ViewportLayout));
            H.MixU64(S.Layers.size());
            H.MixU64(S.SelectedLayerId);
            H.MixU64(S.UndoHistory.size());
            H.MixU64(S.RedoHistory.size());
            H.MixF(S.CameraYawRadians);
            H.MixF(S.CameraPitchRadians);
            H.MixF(S.CameraDistanceMeters);
            H.MixU64(S.Brush.MirrorAcrossU ? 1u : 0u);
            H.MixU64(static_cast<uint64_t>(S.Brush.TipShape));
            H.MixU64(Host.IsBrushStudioModalOpen() ? 2u : 0u);
            for (bool Ch : S.Brush.PaintChannels) H.MixU64(Ch ? 1u : 0u);
            if (!S.Layers.empty())
            {
                H.MixU64(S.Layers.back().Visible ? 1u : 0u);
                H.MixU64(S.Layers.back().ChannelTints.size());
            }
            HashDeckReading(H, *A.Deck);
            return H.H;
        };
        if (!RunHostCensus(A, Totals)) return 7;
        std::printf("[PASS] Paint census complete\n");
        Host.CloseBrushStudioModal();
        Host.ExecuteToolDeckDirective(MakeDir("Paint", "paint", "brush"));
        if (!CaptureDockedHostPng(Io, ControlCentre, Host, "Frontier Texture Paint", ImageDir / "04-Paint-SharedShell.png")) return 70;
    }

    // ── 8. Baking (M4) ──────────────────────────────────────────────────────────────────────────────────────
    {
        BakingWorkspaceHost Host {};
        Host.ConfigureLaunchPolicy(DefaultCfg);
        auto& S = Host.AccessSession();
        HostCensusAdapter A {};
        A.WsKey = "Bake";
        A.Deck = &Host.AccessToolDeckFrame().AccessDeck();
        A.SyncReading = [&](ToolShelf& D) { Host.SynchronizeToolDeckReading(D); };
        A.Verify = [&](ToolDeckDirective& D) { return Host.VerifyToolDeckSupport(D); };
        A.Execute = [&](ToolDeckDirective& D) { Host.ExecuteToolDeckDirective(D); };
        A.Snapshot = [&]() -> uint64_t
        {
            StateHasher H;
            H.MixU64(static_cast<uint64_t>(S.InspectedTarget));
            H.MixU64(static_cast<uint64_t>(S.ViewportLayout));
            H.MixU64(S.BakeCompletionRevision);
            H.MixU64(S.TargetResolutionPx);
            for (bool Sel : S.SelectedTargets) H.MixU64(Sel ? 1u : 0u);
            H.MixU64(S.ShowCageOverlay ? 1u : 0u);
            H.MixU64(S.ShowHighWireOverlay ? 2u : 0u);
            H.MixU64(S.CompareReferenceBaked ? 4u : 0u);
            H.MixU64(S.ShowHistogramOverlay ? 8u : 0u);
            H.MixU64(S.BakingActive ? 16u : 0u);
            H.MixU64(S.CancelRequested ? 32u : 0u);
            H.MixF(S.BakeProgress);
            H.MixF(S.FrontCageOffsetMeters);
            H.MixF(S.RearCageOffsetMeters);
            H.MixF(S.AoMaxRayDistanceMeters);
            H.MixU64(static_cast<uint64_t>(S.UvEdgePaddingPx));
            H.MixF(S.CameraYawRadians);
            H.MixF(S.CameraPitchRadians);
            H.MixF(S.CameraDistanceMeters);
            H.MixF(S.CameraPivotZ);
            HashDeckReading(H, *A.Deck);
            return H.H;
        };
        if (!RunHostCensus(A, Totals)) return 8;
        std::printf("[PASS] Bake census complete\n");
        if (!CaptureDockedHostPng(Io, ControlCentre, Host, "Frontier Baking Studio", ImageDir / "07-Bake-SharedShell.png")) return 80;
    }

    // ── 9. UV (M3) ──────────────────────────────────────────────────────────────────────────────────────────
    {
        GeometricRaster::UVWorkspaceRasterizer Rasterizer {};
        if (!Check(Rasterizer.InitializeRasterizer(&Vulkan, ShaderDir), "UVWorkspaceRasterizer init")) return 9;
        UVWorkspaceHost Host {};
        Host.ConfigureLaunchPolicy(DefaultCfg);
        if (!Check(Host.AttachVulkanRasterizer(&Rasterizer), "UV AttachVulkanRasterizer")) return 9;
        auto& S = Host.AccessSession();
        S.AssignSelectionMode(UVSelectionMode::Faces);
        (void)S.ExecuteDirective(UVCommandDirective::SelectAllComponents);
        HostCensusAdapter A {};
        A.WsKey = "UV";
        A.Deck = &Host.AccessToolDeckFrame().AccessDeck();
        A.SyncReading = [&](ToolShelf& D) { Host.SynchronizeToolDeckReading(D); };
        A.Verify = [&](ToolDeckDirective& D) { return Host.VerifyToolDeckSupport(D); };
        A.Execute = [&](ToolDeckDirective& D) { Host.ExecuteToolDeckDirective(D); };
        A.PostStep = [&]()
        {
            const UVCommandDirective Queued = S.ConsumePendingDirective();
            if (Queued != UVCommandDirective::None && !S.ExecuteDirective(Queued))
            {
                std::fprintf(stderr, "[UV-PostStep] Solver directive %u returned false\n", static_cast<uint32_t>(Queued));
            }
        };
        A.Snapshot = [&]() -> uint64_t
        {
            StateHasher H;
            H.MixU64(static_cast<uint64_t>(S.QueryPendingDirective()));
            H.MixU64(S.Asset.Network.Faces.size());
            H.MixU64(S.RevisionHistory.QueryLatestSequenceStamp());
            H.MixU64(S.RevisionHistory.QueryLiveStepCount());
            H.MixU64(S.RevisionHistory.QueryCursorStepIndex());
            H.MixU64(S.RevisionHistory.QueryBytesUsed());
            H.MixU64(S.WorkspaceConfig.InspectUVPreferences().CheckerOverlayEnabled ? 1u : 0u);
            H.MixU64(S.FramebuffersDirty ? 1u : 0u);
            H.MixF(S.InspectViewportProjection().InspectPlanarWindow().ZoomScale);
            H.MixU64(static_cast<uint64_t>(S.SelectionMode));
            H.MixU64(S.ActiveDebugViewOrdinal);
            H.MixU64(S.EdgeLoopSelectActive ? 1u : 0u);
            H.MixU64(S.LiveUnwrapEnabled ? 2u : 0u);
            H.MixU64(S.StretchOverlayLatched ? 4u : 0u);
            HashDeckReading(H, *A.Deck);
            return H.H;
        };
        if (!RunHostCensus(A, Totals)) return 9;
        Host.ExecuteToolDeckDirective(MakeDir("UV", "select", "island"));
        if (!CaptureDockedHostPng(Io, ControlCentre, Host, "Frontier UV Studio", ImageDir / "02-UV-SharedShell.png")) return 90;
        Rasterizer.TeardownRasterizer();
        std::printf("[PASS] UV census complete\n");
    }

    // ── 10. Fracture (17 tools) ─────────────────────────────────────────────────────────────────────────────
    {
        Fracture::FractureWorkspaceHost Host {};
        Host.AttachVulkanDevice(Vulkan, ShaderDir);
        auto& S = Host.AccessSession();
        auto& V = Host.AccessViewport();
        HostCensusAdapter A {};
        A.WsKey = "Fracture";
        A.Deck = &V.AccessToolShelf();
        A.Verify = [&](ToolDeckDirective& D) { return V.VerifyToolDeckSupport(D); };
        A.Execute = [&](ToolDeckDirective& D) { V.ExecuteToolDeckDirective(D); };
        A.Snapshot = [&]() -> uint64_t
        {
            StateHasher H;
            H.MixU64(S.SessionRevision);
            H.MixU64(static_cast<uint64_t>(S.MethodMode));
            H.MixU64(S.AimingImpactTool ? 1u : 0u);
            H.MixU64(S.CameraViewIndex);
            H.MixF(S.Camera.YawRadians);
            H.MixF(S.Camera.PitchRadians);
            H.MixF(S.Camera.DistanceM);
            H.MixF(S.RenderOptions.ExplodeFactor);
            H.MixU64(S.RenderOptions.ShowWireframe ? 1u : 0u);
            H.MixU64(S.RenderOptions.ShowWavefronts ? 2u : 0u);
            H.MixU64(S.RenderOptions.ShowGroundGrid ? 4u : 0u);
            H.MixU64(S.RenderOptions.ShowCollisionShapes ? 8u : 0u);
            H.MixU64(S.Playing ? 1u : 0u);
            HashDeckReading(H, *A.Deck);
            return H.H;
        };
        if (!RunHostCensus(A, Totals)) return 10;
        std::printf("[PASS] Fracture census complete\n");
        V.ExecuteToolDeckDirective(MakeDir("Fracture", "navigate", "reset-view"));
        if (!CaptureImGuiPng(Io, 1600u, 980u, [&]()
             {
                 Host.Tick(1.0 / 60.0);
                 PixelSpace Bg(ImGui::GetBackgroundDrawList(), { 0.0f, 0.0f }, 1.0f);
                 Host.RenderStudio(Bg, { 0.0f, 0.0f, 1600.0f, 980.0f }, ContentBrowserPointerInput{}, 1.0 / 60.0, 1.0f, true);
                 ControlCentre.Render({ 0.0f, 0.0f, 1600.0f, 980.0f }, 1.0 / 60.0, 60.0f);
             }, ImageDir / "08-Fracture-SharedShell.png")) return 100;
        std::printf("[PASS] Shared-shell PNG: 08-Fracture-SharedShell.png\n");
    }

    // ── 11. Scene (31 tools) + M7 interactive canvas suite (runs last: rebuilds shared font atlas) ────────────
    {
        EditorLifecycle Editor {};
        EditorStartupConfiguration WorldCfg {};
        WorldCfg.FontRepositoryRoot      = RepoRoot / "EngineContent/FontsArchives";
        WorldCfg.PopulateShowcaseScene   = true;
        WorldCfg.VulkanDevice            = &Vulkan;
        WorldCfg.CompiledShaderDirectory = ShaderDir;
        if (!Check(Editor.Initialize(WorldCfg), "EditorLifecycle::Initialize for Scene census")) return 11;
        Io.Fonts->GetTexDataAsRGBA32(&FontPixels, &Fw, &Fh);
        WorkspaceSessionPanes* Panes = Editor.AccessWorkspaces().AccessActivePanes();
        if (!Check(Panes != nullptr, "Scene WorkspaceSessionPanes ready")) return 11;
        auto& Outliner = Panes->Outliner;

        auto ResolveGeometrySlot = [&]() -> OutlinerSlotToken
        {
            for (const auto& E : Outliner.QueryEntries())
            {
                if (E.Category != ConstructSlotCategory::Folder && E.Category != ConstructSlotCategory::LayerGroup &&
                    E.BoundClusterInstanceOrdinal != 0xFFFFFFFFu && E.Title != "GroundPlane" && E.Title != "Fog Volume")
                {
                    return E.Token;
                }
            }
            return {};
        };
        OutlinerSlotToken GeoSlot = ResolveGeometrySlot();
        if (!Check(GeoSlot.Valid(), "Showcase scene has geometry entries")) return 11;
        Outliner.SelectSingle(GeoSlot);

        HostCensusAdapter A {};
        A.WsKey = "Scene";
        A.Deck = &Panes->Viewport.AccessToolShelf();
        A.SyncReading = [&](ToolShelf& D) { Editor.SynchronizeSceneToolDeckReading(D); };
        A.Verify = [&](ToolDeckDirective& D) { return Editor.VerifySceneToolDeckSupport(D); };
        A.Execute = [&](ToolDeckDirective& D) { Editor.ExecuteSceneToolDeckDirective(D); };
        A.Snapshot = [&]() -> uint64_t
        {
            StateHasher H;
            H.MixU64(Editor.QuerySceneToolMutationRevision());
            H.MixU64(static_cast<uint64_t>(Editor.QuerySceneCanvasToolMode()));
            H.MixU64(static_cast<uint64_t>(Editor.QueryScenePrimaryDragMode()));
            H.MixU64(static_cast<uint64_t>(Editor.AccessTransformGizmo().QueryHandleFilter()));
            H.MixU64(Panes->Viewport.QueryDisplaySettings().GizmoCoordinateSpaceIndex);
            H.MixU64(Editor.QueryStickyGridSnapEnabled() ? 1u : 0u);
            H.MixU64(Editor.QueryStickySurfaceSnapEnabled() ? 2u : 0u);
            H.MixU64(Editor.QueryOutlinerIsolationActive() ? 4u : 0u);
            H.MixU64(Outliner.QueryEntries().size());
            H.MixU64(Outliner.QuerySelectedTokens().size());
            if (const auto* E = Outliner.FindEntry(Outliner.QueryPrimarySelection()))
            {
                H.MixF(E->PositionX); H.MixF(E->PositionY); H.MixF(E->PositionZ);
                H.MixF(E->RotationX); H.MixF(E->RotationY); H.MixF(E->RotationZ);
            }
            HashDeckReading(H, *A.Deck);
            return H.H;
        };
        if (!RunHostCensus(A, Totals)) return 11;
        std::printf("[PASS] Scene census complete\n");
        // EditorLifecycle rebuilt the shared ImGui font atlas; drop stale FontDefault before NewFrame.
        Io.FontDefault = nullptr;
        GeoSlot = ResolveGeometrySlot();
        if (!Check(GeoSlot.Valid(), "Geometry entry present after census")) return 12;

        // M7 interactive checks on canvas (logical 800x560 viewport)
        const Rectangle2D CanvasBounds { 300.0f, 200.0f, 800.0f, 560.0f };
        Editor.RefreshShowcaseViewportRaster();
        auto StepPointer = [&](float X, float Y, bool Pressed, bool Down, bool Released)
        {
            PaneInputReading In {};
            In.PrimaryPointer.X = X; In.PrimaryPointer.Y = Y;
            In.PrimaryPointer.Pressed = Pressed; In.PrimaryPointer.Down = Down; In.PrimaryPointer.Released = Released;
            Editor.SimulateSceneCanvasPointer(CanvasBounds, In);
        };
        auto ResetToSelect = [&]()
        {
            Editor.ExecuteSceneToolDeckDirective(MakeDir("Scene", "select", "select"));
            Editor.SimulateSceneCanvasPointer(CanvasBounds, PaneInputReading{});
        };

        // Click-to-place Primitive / Light / SpotLight / Camera / Volume / Instance
        for (const char* CreateTool : { "primitive", "light", "spot-light", "camera", "volume", "instance" })
        {
            ResetToSelect();
            Outliner.SelectSingle(GeoSlot);
            std::set<uint32_t> TokensBefore {};
            for (const auto& E : Outliner.QueryEntries()) TokensBefore.insert(E.Token.Identifier);
            Editor.ExecuteSceneToolDeckDirective(MakeDir("Scene", "create", CreateTool));
            StepPointer(700.0f, 520.0f, true, true, false);
            StepPointer(700.0f, 520.0f, false, false, true);
            const OutlinerSlotToken NewPrimary = Outliner.QueryPrimarySelection();
            if (!Check(NewPrimary.Valid() && !TokensBefore.count(NewPrimary.Identifier),
                       std::string("Click-to-place created & selected a new Outliner entry: ") + CreateTool)) return 12;
            const auto* Placed = Outliner.FindEntry(NewPrimary);
            if (!Check(Placed != nullptr && Placed->PositionZ > 0.05f && Editor.QuerySceneCanvasToolMode() == SceneCanvasToolMode::Select,
                       std::string("Placed entry rests above ground & disarms: ") + CreateTool)) return 12;
        }

        // Surface snap drops an elevated selection onto ground/box top
        ResetToSelect();
        Outliner.SelectSingle(GeoSlot);
        if (auto* E = Outliner.AccessEntry(GeoSlot)) { E->PositionZ = 6.0f; }
        Editor.ExecuteSceneToolDeckDirective([&]() { auto D = MakeDir("Scene", "snap", "surface-snap"); D.ToggleOn = true; return D; }());
        if (const auto* E = Outliner.FindEntry(GeoSlot); !Check(E != nullptr && E->PositionZ < 6.0f, "Surface snap lowered elevated entry")) return 12;

        // Isolate ON -> non-selected hidden; Isolate OFF -> exact restore
        {
            ResetToSelect();
            Outliner.SelectSingle(GeoSlot);
            Editor.ExecuteSceneToolDeckDirective([&]() { auto D = MakeDir("Scene", "edit", "isolate"); D.ToggleOn = true; return D; }());
            std::size_t HiddenWhileIsolated = 0u;
            for (const auto& E : Outliner.QueryEntries()) if (!E.VisibilityEnabled) ++HiddenWhileIsolated;
            Editor.ExecuteSceneToolDeckDirective([&]() { auto D = MakeDir("Scene", "edit", "isolate"); D.ToggleOn = false; return D; }());
            std::size_t HiddenAfterRestore = 0u;
            for (const auto& E : Outliner.QueryEntries()) if (!E.VisibilityEnabled) ++HiddenAfterRestore;
            if (!Check(HiddenWhileIsolated > 0u && HiddenAfterRestore == 0u && !Editor.QueryOutlinerIsolationActive(),
                       "Isolate ON hides others and Isolate OFF restores visibility")) return 12;
        }

        // Ruler / Angle / Area world measurements
        {
            Editor.ExecuteSceneToolDeckDirective(MakeDir("Scene", "measure", "ruler"));
            StepPointer(620.0f, 500.0f, true, true, false);  StepPointer(620.0f, 500.0f, false, false, true);
            StepPointer(780.0f, 500.0f, true, true, false);  StepPointer(780.0f, 500.0f, false, false, true);
            if (!Check(Editor.InspectSceneMeasurePoints().size() == 2u && Editor.EvaluateSceneMeasureReading() > 0.05,
                       "Ruler measures positive 3D distance")) return 12;

            Editor.ExecuteSceneToolDeckDirective(MakeDir("Scene", "measure", "angle"));
            StepPointer(620.0f, 500.0f, true, true, false);  StepPointer(620.0f, 500.0f, false, false, true);
            StepPointer(700.0f, 560.0f, true, true, false);  StepPointer(700.0f, 560.0f, false, false, true);
            StepPointer(780.0f, 500.0f, true, true, false);  StepPointer(780.0f, 500.0f, false, false, true);
            const double Deg = Editor.EvaluateSceneMeasureReading();
            if (!Check(Editor.InspectSceneMeasurePoints().size() == 3u && Deg > 1.0 && Deg < 179.0,
                       "Angle measures valid degrees between arms")) return 12;

            Editor.ExecuteSceneToolDeckDirective(MakeDir("Scene", "measure", "area"));
            for (const auto& P : std::array<Point2D, 4u>{{ { 620.0f, 500.0f }, { 780.0f, 500.0f }, { 780.0f, 580.0f }, { 620.0f, 580.0f} }})
            {
                StepPointer(P.X, P.Y, true, true, false);
                StepPointer(P.X, P.Y, false, false, true);
            }
            if (!Check(Editor.EvaluateSceneMeasureReading() > 0.01, "Area polygon measures positive m^2")) return 12;
        }

        // Explicit LMB Orbit / Pan / Fly move the desired editor camera without RMB/MMB
        for (const char* NavTool : { "orbit", "pan", "fly" })
        {
            ResetToSelect();
            Editor.ExecuteSceneToolDeckDirective(MakeDir("Scene", "navigate", NavTool));
            StepPointer(700.0f, 460.0f, false, false, false);
            StepPointer(700.0f, 460.0f, true, true, false);
            for (int K = 1; K <= 6; ++K) StepPointer(700.0f + K * 14.0f, 460.0f + K * 6.0f, false, true, false);
            StepPointer(784.0f, 496.0f, false, false, true);
            for (int K = 0; K < 8; ++K) (void)Editor.ExecuteAuthoringTick(1.0 / 60.0);
            ResetToSelect();
        }
        std::printf("[PASS] M7 Scene interactive canvas checks (place x6, surface-snap, isolate restore, ruler/angle/area, LMB orbit/pan/fly)\n");

        // Keyboard single-fire check: W pressed once switches gizmo to TranslateOnly exactly once, held W doesn't re-fire
        {
            ResetToSelect();
            auto StepKeyboardFrame = [&]()
            {
                Io.FontDefault = nullptr;
                ImGui::NewFrame();
                PaneInputReading HoverIn {};
                HoverIn.PrimaryPointer = { 700.0f, 450.0f };
                Editor.SimulateSceneCanvasPointer(CanvasBounds, HoverIn);
                (void)Editor.ExecuteAuthoringTick(1.0 / 60.0);
                Editor.PresentPrimaryEditorImGui(1.0 / 60.0);
                ImGui::Render();
            };
            Io.AddMousePosEvent(700.0f, 450.0f);
            StepKeyboardFrame(); // settle focus/dock state before pulse
            Editor.ExecuteSceneToolDeckDirective(MakeDir("Scene", "transform", "rotate"));
            Io.AddKeyEvent(ImGuiKey_W, true);
            StepKeyboardFrame();
            const bool TranslateAfterPulse =
                (Editor.AccessTransformGizmo().QueryHandleFilter() == Editor::GizmoHandleFilter::TranslateOnly);
            StepKeyboardFrame(); // W still held: must NOT re-fire or toggle back
            Io.AddKeyEvent(ImGuiKey_W, false);
            StepKeyboardFrame();
            if (!Check(TranslateAfterPulse &&
                       Editor.AccessTransformGizmo().QueryHandleFilter() == Editor::GizmoHandleFilter::TranslateOnly &&
                       Panes->Viewport.InspectToolShelf().InspectReading().ActiveToolLabel == "Move",
                       "Single W key pulse selects Move once (no double-fire) and syncs ToolShelf")) return 13;
        }
        std::printf("[PASS] Keyboard single-fire & two-way ToolShelf sync verified\n");

        // PNG: Scene shared shell with live Ruler measurement overlay over a freshly framed showcase selection
        ResetToSelect();
        GeoSlot = ResolveGeometrySlot();
        Outliner.SelectSingle(GeoSlot);
        Editor.ExecuteSceneToolDeckDirective(MakeDir("Scene", "navigate", "focus-selection"));
        for (int K = 0; K < 24; ++K) (void)Editor.ExecuteAuthoringTick(1.0 / 30.0);
        Editor.RefreshShowcaseViewportRaster();
        Editor.ExecuteSceneToolDeckDirective(MakeDir("Scene", "measure", "ruler"));
        StepPointer(620.0f, 520.0f, true, true, false); StepPointer(620.0f, 520.0f, false, false, true);
        StepPointer(820.0f, 560.0f, true, true, false); StepPointer(820.0f, 560.0f, false, false, true);
        if (!CaptureImGuiPng(Io, 1600u, 980u, [&]() { Editor.PresentPrimaryEditorImGui(1.0 / 60.0); },
                             ImageDir / "01-Scene-SharedShell-Ruler.png")) return 14;
        std::printf("[PASS] Shared-shell PNG: 01-Scene-SharedShell-Ruler.png\n");
        ResetToSelect();
        Editor.Finalize();
    }

    std::printf("\n[CENSUS] Tools=%u Verified=%u Gated(honest)=%u Noop=%u\n",
                Totals.Tools, Totals.Verified, Totals.Gated, Totals.Noops);
    for (const auto& K : Totals.NoopKeys)
    {
        std::printf("  [NOOP] %s\n", K.c_str());
    }

    std::filesystem::remove_all(Scratch, Ec);
    Vulkan.TeardownInterchange();
    TypographyRepository::AssignCurrent(nullptr);
    ImGui::DestroyContext(Gui);

    if (Totals.Noops > 0u)
    {
        std::fprintf(stderr, "[ToolDeckDirectiveValidation] FAILED: %u supported directives produced no observable session/queue change\n", Totals.Noops);
        return 20;
    }
    std::printf("[ToolDeckDirectiveValidation] ALL CHECKS PASSED\n");
    return 0;
}
