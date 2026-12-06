/*============================================================================================================================================
                                                            EPICSIGNINCONSOLE.CPP
============================================================================================================================================*/
// 🧩 Console EOS sign-in: decodes Configuration/EpicOnlineIdentity*.toml, then refresh-token login with Account Portal fallback

//------------------------------------------------------------------------------------------------------------------------
//                                                       INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/NetworkingSpace/Transports/EpicIdentityDocumentDecoder.h"
#include "Engine/NetworkingSpace/Transports/EpicOnlineTransport.h"

#include <chrono>
#include <cstdio>
#include <filesystem>
#include <iostream>
#include <string>
#include <string_view>
#include <thread>

using namespace Frontier::NetworkingSpace;

namespace
{

//------------------------------------------------------------------------------------------------------------------------
//                                                      CONSTANTS
//------------------------------------------------------------------------------------------------------------------------

constexpr int    ExitAuthenticated      = 0; // [-] - Product user authenticated
constexpr int    ExitConfigurationError = 1; // [-] - Identity/secret documents rejected
constexpr int    ExitSdkUnavailable     = 2; // [-] - Built without FRONTIER_ENABLE_EOS_SDK
constexpr int    ExitLoginFailed        = 3; // [-] - Auth, Connect, or consent failed/declined
constexpr int    ExitLoginTimedOut      = 4; // [-] - No terminal phase before --timeout
constexpr double TickIntervalSeconds    = 1.0 / 60.0; // [s] - EOS_Platform_Tick period

//------------------------------------------------------------------------------------------------------------------------
//                                                  CONSOLE ARGUMENTS
//------------------------------------------------------------------------------------------------------------------------

struct SignInConsoleOptions
{
    std::filesystem::path RepositoryRoot        {};    // [-] - Root holding Configuration/
    std::filesystem::path IdentityDocumentPath  {};    // [-] - Optional override of the public identity TOML
    std::filesystem::path SecretDocumentPath    {};    // [-] - Optional override of the local .secrets.toml
    double                TimeoutSeconds        = 300.0; // [s] - Abort when no terminal phase is reached
    bool                  AccountPortalForced   = false; // [-] - Skip the stored refresh token
    bool                  PersistentLoginErased = false; // [-] - Delete the stored refresh token, then exit
};

[[nodiscard]] std::string_view ExtractArgumentText(std::string_view Argument, std::string_view Prefix) noexcept
{
    return Argument.substr(0u, Prefix.size()) == Prefix ? Argument.substr(Prefix.size()) : std::string_view{};
}

[[nodiscard]] bool InterpretArguments(int ArgumentCount, char** Arguments, SignInConsoleOptions& OutOptions)
{
#if defined(FRONTIER_REPO_ROOT_DIR)
    OutOptions.RepositoryRoot = FRONTIER_REPO_ROOT_DIR;
#else
    OutOptions.RepositoryRoot = std::filesystem::current_path();
#endif
    for (int Index = 1; Index < ArgumentCount; ++Index)
    {
        const std::string_view Argument(Arguments[Index]);
        if (Argument == "--portal")                                         OutOptions.AccountPortalForced = true;
        else if (Argument == "--forget")                                    OutOptions.PersistentLoginErased = true;
        else if (!ExtractArgumentText(Argument, "--repo-root=").empty())    OutOptions.RepositoryRoot = std::string(ExtractArgumentText(Argument, "--repo-root="));
        else if (!ExtractArgumentText(Argument, "--identity=").empty())     OutOptions.IdentityDocumentPath = std::string(ExtractArgumentText(Argument, "--identity="));
        else if (!ExtractArgumentText(Argument, "--secrets=").empty())      OutOptions.SecretDocumentPath = std::string(ExtractArgumentText(Argument, "--secrets="));
        else if (!ExtractArgumentText(Argument, "--timeout=").empty())      OutOptions.TimeoutSeconds = std::stod(std::string(ExtractArgumentText(Argument, "--timeout=")));
        else
        {
            std::fprintf(stderr,
                "Usage: FrontierEpicSignIn [--repo-root=<dir>] [--identity=<file.toml>] [--secrets=<file.secrets.toml>]\n"
                "                          [--portal] [--forget] [--timeout=<seconds>]\n");
            return false;
        }
    }
    return OutOptions.TimeoutSeconds > 0.0;
}

[[nodiscard]] std::string_view DescribeIdentityPhase(EpicIdentityPhase Phase) noexcept
{
    switch (Phase)
    {
    case EpicIdentityPhase::Unconfigured:               return "Unconfigured";
    case EpicIdentityPhase::PlatformReady:              return "PlatformReady";
    case EpicIdentityPhase::AuthPending:                return "AuthPending";
    case EpicIdentityPhase::ConnectPending:             return "ConnectPending";
    case EpicIdentityPhase::ProductUserConsentRequired: return "ProductUserConsentRequired";
    case EpicIdentityPhase::Authenticated:              return "Authenticated";
    case EpicIdentityPhase::Failed:                     return "Failed";
    }
    return "Unknown";
}

[[nodiscard]] std::string_view DescribeLoginRoute(EpicLoginRoute Route) noexcept
{
    switch (Route)
    {
    case EpicLoginRoute::None:                   return "none";
    case EpicLoginRoute::PersistentRefreshToken: return "persistent refresh token";
    case EpicLoginRoute::AccountPortal:          return "Epic Account Portal";
    }
    return "unknown";
}

// 🔴 Product-user creation needs an explicit yes from the player; there is deliberately no flag that auto-approves it.
[[nodiscard]] bool QueryConsoleConsent()
{
    std::printf("\nThis Epic account has no Frontier product user yet.\n"
                "Create one now? EOS stores your Epic account ID against this game. [y/N]: ");
    std::fflush(stdout);
    std::string Answer{};
    if (!std::getline(std::cin, Answer))
        return false;
    return Answer == "y" || Answer == "Y" || Answer == "yes" || Answer == "YES";
}

void TickPlatform(EpicOnlineTransport& Transport)
{
    Transport.AdvanceChannel(TickIntervalSeconds);
    std::this_thread::sleep_for(std::chrono::duration<double>(TickIntervalSeconds));
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                                     ENTRY POINT
//------------------------------------------------------------------------------------------------------------------------

int main(int ArgumentCount, char** Arguments)
{
    SignInConsoleOptions Options{};
    if (!InterpretArguments(ArgumentCount, Arguments, Options))
        return ExitConfigurationError;
    if (!EpicOnlineTransport::QuerySdkCompiled())
    {
        std::fprintf(stderr, "EOS SDK not compiled. Reconfigure with -DFRONTIER_ENABLE_EOS_SDK=ON -DFRONTIER_EOS_SDK_ROOT=<SDK root>.\n");
        return ExitSdkUnavailable;
    }

    // ① Decode identifiers + secret (diagnostics never contain secret text)
    EpicIdentityDocumentPaths Paths = ResolveDefaultEpicIdentityDocumentPaths(Options.RepositoryRoot);
    if (!Options.IdentityDocumentPath.empty()) Paths.IdentityDocumentPath = Options.IdentityDocumentPath;
    if (!Options.SecretDocumentPath.empty())   Paths.SecretDocumentPath = Options.SecretDocumentPath;
    EpicSessionCredentials Credentials{};
    std::string Diagnostic{};
    const EpicIdentityDocumentOutcome Outcome = DecodeEpicIdentityDocuments(Paths, Credentials, Diagnostic);
    std::printf("[eos] identity documents: %s (%s)\n", DescribeEpicIdentityDocumentOutcome(Outcome).data(), Diagnostic.c_str());
    if (Outcome != EpicIdentityDocumentOutcome::Decoded)
        return ExitConfigurationError;

    // ② Configure + create the EOS platform (client secret scrubbed immediately afterwards)
    EpicOnlineTransport Transport{};
    const bool Configured = Transport.ConfigureCredentials(Credentials);
    ZeroSensitiveBytes(std::span<char>(Credentials.ClientSecret.data(), Credentials.ClientSecret.size()));
    ZeroSensitiveBytes(std::span<char>(Credentials.EncryptionHexKey.data(), Credentials.EncryptionHexKey.size()));
    if (!Configured || !Transport.InitializeSdk())
    {
        std::fprintf(stderr, "[eos] platform creation failed: %s\n", Transport.InspectRedactedDiagnostic().data());
        return ExitConfigurationError;
    }

    if (Options.PersistentLoginErased)
    {
        const bool Erased = Transport.InvalidatePersistentLogin();
        for (int Tick = 0; Tick < 60; ++Tick)
            TickPlatform(Transport); // Let the async keychain deletion complete
        std::printf("[eos] stored refresh token %s\n", Erased ? "deleted" : "could not be deleted");
        return Erased ? ExitAuthenticated : ExitLoginFailed;
    }

    // ③ Login: stored refresh token first, Account Portal fallback (or portal only with --portal)
    const bool LoginIssued = Options.AccountPortalForced ? Transport.BeginEpicAccountPortalLogin() : Transport.BeginEpicPersistentLogin();
    if (!LoginIssued)
    {
        std::fprintf(stderr, "[eos] login could not start: %s\n", Transport.InspectRedactedDiagnostic().data());
        return ExitLoginFailed;
    }

    EpicIdentityPhase ReportedPhase = EpicIdentityPhase::Unconfigured;
    EpicLoginRoute    ReportedRoute = EpicLoginRoute::None;
    for (double Elapsed = 0.0; Elapsed < Options.TimeoutSeconds; Elapsed += TickIntervalSeconds)
    {
        TickPlatform(Transport);
        const EpicIdentityPhase Phase = Transport.QueryIdentityPhase();
        const EpicLoginRoute    Route = Transport.QueryLoginRoute();
        if (Phase != ReportedPhase || Route != ReportedRoute)
        {
            std::printf("[eos] %-27s via %-25s %s\n", DescribeIdentityPhase(Phase).data(), DescribeLoginRoute(Route).data(),
                        Transport.InspectRedactedDiagnostic().data());
            ReportedPhase = Phase;
            ReportedRoute = Route;
        }
        if (Phase == EpicIdentityPhase::ProductUserConsentRequired)
        {
            if (!Transport.ResolveProductUserConsent(QueryConsoleConsent()))
                break;
        }
        else if (Phase == EpicIdentityPhase::Authenticated)
        {
            std::printf("[eos] signed in. ProductUserId=%s (identity token redacted)\n",
                        std::string(Transport.QueryProductUserIdentifier()).c_str());
            std::printf("[eos] the refresh token is kept in the OS keychain; the next run signs in without the portal "
                        "(use --forget to remove it).\n");
            Transport.SignOut();
            for (int Tick = 0; Tick < 30; ++Tick)
                TickPlatform(Transport); // Deliver Auth/Connect logout before the platform is released
            return ExitAuthenticated;
        }
        else if (Phase == EpicIdentityPhase::Failed)
        {
            std::fprintf(stderr, "[eos] login failed: %s\n", Transport.InspectRedactedDiagnostic().data());
            return ExitLoginFailed;
        }
    }
    if (Transport.QueryIdentityPhase() == EpicIdentityPhase::Failed)
    {
        std::fprintf(stderr, "[eos] login failed: %s\n", Transport.InspectRedactedDiagnostic().data());
        return ExitLoginFailed;
    }
    std::fprintf(stderr, "[eos] login timed out after %.0f s (phase %s)\n", Options.TimeoutSeconds,
                 DescribeIdentityPhase(Transport.QueryIdentityPhase()).data());
    return ExitLoginTimedOut;
}
