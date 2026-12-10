/*============================================================================================================================================
                                                            EPICSTUBTRANSPORT.CPP
============================================================================================================================================*/
// 🧩 Open-source zero-SDK EOS stub validating credential bounds/scopes/redaction without claiming live cloud authentication

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/NetworkingSpace/Transports/EpicOnlineTransport.h"

namespace Frontier::NetworkingSpace
{

struct EpicOnlineTransport::SdkRuntimeInstance {};

EpicOnlineTransport::EpicOnlineTransport() = default;

EpicOnlineTransport::~EpicOnlineTransport() noexcept
{
    CloseChannel();
    ScrubSensitiveCredentials();
}

bool EpicOnlineTransport::QuerySdkCompiled() noexcept
{
    return false;
}

void EpicOnlineTransport::ClearSignedInProfileReading() noexcept
{
    for (std::string* PersonalField : {
        &SignedInProfile.SanitizedDisplayName,
        &SignedInProfile.IsoCountryCode,
        &SignedInProfile.PreferredLanguageTag
    })
    {
        if (!PersonalField->empty())
        {
            ZeroSensitiveBytes(std::span<char>(PersonalField->data(), PersonalField->size()));
            PersonalField->clear();
        }
    }
    SignedInProfile = EpicSignedInProfileReading{};
}

bool EpicOnlineTransport::ConfigureCredentials(const EpicSessionCredentials& Candidate)
{
    ScrubSensitiveCredentials();

    const bool ClientPairAbsent = Candidate.ClientIdentifier.empty() && Candidate.ClientSecret.empty();
    const bool ClientPairValid  = VerifyAsciiCredentialToken(Candidate.ClientIdentifier) &&
                                  VerifyAsciiCredentialToken(Candidate.ClientSecret);
    const bool DeveloperValid   = (Candidate.LoginMethod != EpicLoginCredentialMethod::DeveloperToolEndpoint) ||
                                  (VerifyDeveloperEndpointAddress(Candidate.DeveloperToolHost) &&
                                   VerifyAsciiCredentialToken(Candidate.DeveloperCredentialName));

    if (!VerifyAsciiCredentialToken(Candidate.ProductIdentifier) ||
        !VerifyAsciiCredentialToken(Candidate.SandboxIdentifier) ||
        !VerifyAsciiCredentialToken(Candidate.DeploymentIdentifier) ||
        (!ClientPairAbsent && !ClientPairValid) ||
        !DeveloperValid ||
        !VerifyMandatoryIdentityScopes(Candidate.RequestedScopeMask) ||
        (!Candidate.EncryptionHexKey.empty() && !VerifyHexStorageKeyFormat(Candidate.EncryptionHexKey)))
    {
        IdentityPhase      = EpicIdentityPhase::Failed;
        RedactedDiagnostic = "eos=stub_rejected_invalid_configuration";
        return false;
    }

    Credentials        = Candidate;
    CredentialsValid   = true;
    IdentityPhase      = EpicIdentityPhase::PlatformReady;
    RedactedDiagnostic = "eos=sdk_not_compiled; cloud_login_unavailable";
    return true;
}

bool EpicOnlineTransport::ConfigureFromPortableSpecification(const PortableCredentialSpecification& Specification)
{
    EpicSessionCredentials Mapped{};
    Mapped.ProductIdentifier       = Specification.ProductIdentifier;
    Mapped.SandboxIdentifier       = Specification.SandboxIdentifier;
    Mapped.DeploymentIdentifier    = Specification.DeploymentIdentifier;
    Mapped.ClientIdentifier        = Specification.ClientIdentifier;
    Mapped.ClientSecret            = Specification.ClientSecret;
    Mapped.EncryptionHexKey        = Specification.EncryptionHexKey;
    Mapped.DeveloperToolHost       = Specification.DeveloperToolHost;
    Mapped.DeveloperCredentialName = Specification.DeveloperCredentialName;
    Mapped.LoginMethod             = Specification.LoginMethod;
    Mapped.ExplicitCreationOptIn   = Specification.ExplicitCreationOptIn;
    const bool ConfiguredOk        = ConfigureCredentials(Mapped);
    if (!Mapped.ClientSecret.empty())
    {
        ZeroSensitiveBytes(std::span<char>(Mapped.ClientSecret.data(), Mapped.ClientSecret.size()));
    }
    if (!Mapped.EncryptionHexKey.empty())
    {
        ZeroSensitiveBytes(std::span<char>(Mapped.EncryptionHexKey.data(), Mapped.EncryptionHexKey.size()));
    }
    return ConfiguredOk;
}

bool EpicOnlineTransport::InitializeSdk() noexcept { return false; }
bool EpicOnlineTransport::BeginEpicAuthentication() noexcept { return false; }
bool EpicOnlineTransport::BeginEpicAccountPortalLogin() noexcept { return false; }
bool EpicOnlineTransport::BeginEpicExchangeCodeLogin([[maybe_unused]] std::string_view OneTimeExchangeCode) { return false; }
bool EpicOnlineTransport::ResolveProductUserConsent([[maybe_unused]] bool CreateNewProductUser) noexcept { return false; }
bool EpicOnlineTransport::RevokePersistentAuthentication() noexcept { return false; }
bool EpicOnlineTransport::RefreshSignedInProfileReading() noexcept { return false; }

void EpicOnlineTransport::SignOut() noexcept
{
    ChannelOpen = false;
    ClearSignedInProfileReading();
    if (!SimulatedIdentityJwt.empty())
    {
        ZeroSensitiveBytes(std::span<char>(SimulatedIdentityJwt.data(), SimulatedIdentityJwt.size()));
        SimulatedIdentityJwt.clear();
    }
    ProductUserIdentifier.clear();
    IdentityPhase = CredentialsValid ? EpicIdentityPhase::PlatformReady : EpicIdentityPhase::Unconfigured;
}

std::string EpicOnlineTransport::CopyEpicIdentityJwt() const
{
    return (SimulatedBridge != nullptr) ? SimulatedIdentityJwt : std::string{};
}
bool EpicOnlineTransport::RegisterPeer([[maybe_unused]] uint32_t EndpointIdentifier, [[maybe_unused]] std::string_view RemoteProductUserText) { return false; }
void EpicOnlineTransport::UnregisterPeer([[maybe_unused]] uint32_t EndpointIdentifier) noexcept {}
bool EpicOnlineTransport::CreateMatchSession([[maybe_unused]] std::string_view SessionName, [[maybe_unused]] std::string_view BucketIdentifier, [[maybe_unused]] uint32_t MaxPlayers) noexcept { return false; }
bool EpicOnlineTransport::StartMatchSession() noexcept { return false; }
bool EpicOnlineTransport::SearchMatchSessions([[maybe_unused]] std::string_view BucketIdentifier, [[maybe_unused]] uint32_t MaxResults) noexcept { return false; }
bool EpicOnlineTransport::JoinMatchSession([[maybe_unused]] uint32_t SearchResultIndex, [[maybe_unused]] std::string_view LocalSessionName) noexcept { return false; }
bool EpicOnlineTransport::LeaveMatchSession() noexcept { return false; }

void EpicOnlineTransport::AttachSimulatedBridgeSwitch(LoopbackPacketSwitch* BridgeSwitch, uint32_t LocalEndpointIdentifier) noexcept
{
    SimulatedBridge = BridgeSwitch;
    LocalEndpoint   = (LocalEndpointIdentifier != 0u) ? LocalEndpointIdentifier : 1u;
}

bool EpicOnlineTransport::InjectSimulatedAuthenticatedIdentity(
    std::string_view SimulatedProductUserId,
    std::string_view SimulatedJwtToken,
    std::string_view SimulatedDisplayName)
{
    if (SimulatedBridge == nullptr || !CredentialsValid || SimulatedProductUserId.empty() || !VerifyJwtTokenCharacters(SimulatedJwtToken))
    {
        return false;
    }
    if (!SimulatedIdentityJwt.empty())
    {
        ZeroSensitiveBytes(std::span<char>(SimulatedIdentityJwt.data(), SimulatedIdentityJwt.size()));
    }
    ProductUserIdentifier                = std::string(SimulatedProductUserId);
    SimulatedIdentityJwt                 = std::string(SimulatedJwtToken);
    SignedInProfile.SanitizedDisplayName = std::string(SimulatedDisplayName);
    SignedInProfile.ReadingAvailable     = true;
    IdentityPhase                        = EpicIdentityPhase::Authenticated;
    RedactedDiagnostic                   = "eos=simulated_authenticated";
    return true;
}

void EpicOnlineTransport::ScrubSensitiveCredentials() noexcept
{
    ClearSignedInProfileReading();
    for (std::string* SecretField : {
        &Credentials.ClientSecret,
        &Credentials.EncryptionHexKey,
        &Credentials.DeveloperCredentialName,
        &Credentials.LauncherExchangeCode,
        &SimulatedIdentityJwt
    })
    {
        if (!SecretField->empty())
        {
            ZeroSensitiveBytes(std::span<char>(SecretField->data(), SecretField->size()));
            SecretField->clear();
        }
    }
    CredentialsValid = false;
    if (IdentityPhase != EpicIdentityPhase::Failed)
    {
        IdentityPhase = EpicIdentityPhase::Unconfigured;
    }
}

bool EpicOnlineTransport::OpenChannel() noexcept
{
    if (SimulatedBridge == nullptr || !CredentialsValid)
    {
        return false;
    }
    ChannelOpen = true;
    return true;
}

void EpicOnlineTransport::CloseChannel() noexcept { ChannelOpen = false; }
void EpicOnlineTransport::AdvanceChannel([[maybe_unused]] double Δt) noexcept {}

bool EpicOnlineTransport::TransmitDatagram(uint32_t Target, DeliveryChannel Channel, std::span<const uint8_t> Bytes)
{
    return ChannelOpen && SimulatedBridge != nullptr && SimulatedBridge->EnqueueFlightDatagram(LocalEndpoint, Target, Channel, Bytes);
}

bool EpicOnlineTransport::ReceiveDatagram(PacketDatagram& OutDatagram)
{
    return ChannelOpen && SimulatedBridge != nullptr && SimulatedBridge->PopArrivedDatagram(LocalEndpoint, OutDatagram);
}

bool EpicOnlineTransport::QueryChannelReady() const noexcept
{
    return CredentialsValid && (SimulatedBridge != nullptr);
}

} // namespace Frontier::NetworkingSpace
