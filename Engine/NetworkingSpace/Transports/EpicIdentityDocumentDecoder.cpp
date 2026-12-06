/*============================================================================================================================================
                                                       EPICIDENTITYDOCUMENTDECODER.CPP
============================================================================================================================================*/
// 🧩 EOS identity TOML decoding with tracked-secret rejection, .secrets.toml suffix enforcement, and secret-free diagnostics

//------------------------------------------------------------------------------------------------------------------------
//                                                       INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/NetworkingSpace/Transports/EpicIdentityDocumentDecoder.h"

#include <toml++/toml.hpp>

#include <algorithm>
#include <array>
#include <fstream>
#include <iterator>
#include <optional>
#include <sstream>
#include <system_error>

namespace Frontier::NetworkingSpace
{
namespace
{

//------------------------------------------------------------------------------------------------------------------------
//                                               IDENTIFIER VERIFICATION
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] bool VerifyPrintableCredential(std::string_view Candidate) noexcept
{
    return !Candidate.empty() && Candidate.size() <= EpicIdentifierMaximumCharacters &&
           std::all_of(Candidate.begin(), Candidate.end(), [](unsigned char Character) { return Character > 32u && Character < 127u; });
}

[[nodiscard]] std::optional<toml::table> ParseTomlText(std::string_view Text, std::string& OutLocation)
{
    try
    {
        return toml::parse(Text);
    }
    catch (const toml::parse_error& Failure)
    {
        // 🔴 Only the source position is reported: the description can quote the offending token, which may be secret text.
        std::ostringstream Location;
        Location << "line " << Failure.source().begin.line << ", column " << Failure.source().begin.column;
        OutLocation = Location.str();
        return std::nullopt;
    }
}

[[nodiscard]] bool ReadDocumentText(const std::filesystem::path& Path, std::string& OutText)
{
    std::ifstream Stream(Path, std::ios::binary);
    if (!Stream)
        return false;
    OutText.assign(std::istreambuf_iterator<char>(Stream), std::istreambuf_iterator<char>());
    return true;
}

void ScrubText(std::string& Text) noexcept
{
    if (!Text.empty())
    {
        ZeroSensitiveBytes(std::span<char>(Text.data(), Text.size()));
        Text.clear();
    }
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                                   PATH RESOLUTION
//------------------------------------------------------------------------------------------------------------------------

EpicIdentityDocumentPaths ResolveDefaultEpicIdentityDocumentPaths(const std::filesystem::path& RepositoryRoot)
{
    EpicIdentityDocumentPaths Paths{};
    Paths.IdentityDocumentPath = RepositoryRoot / "Configuration" / std::string(EpicIdentityDocumentName);
    Paths.SecretDocumentPath   = RepositoryRoot / "Configuration" / std::string(EpicSecretDocumentName);
    return Paths;
}

//------------------------------------------------------------------------------------------------------------------------
//                                                  DOCUMENT DECODING
//------------------------------------------------------------------------------------------------------------------------

EpicIdentityDocumentOutcome DecodeEpicIdentityText(
    std::string_view        IdentityTomlText,
    std::string_view        SecretTomlText,
    EpicSessionCredentials& OutCredentials,
    std::string&            OutDiagnostic)
{
    OutCredentials = EpicSessionCredentials{};
    std::string Location{};

    // ① Public identifiers (tracked document)
    const std::optional<toml::table> IdentityRoot = ParseTomlText(IdentityTomlText, Location);
    if (!IdentityRoot)
    {
        OutDiagnostic = "eos_identity: public document is not valid TOML (" + Location + ")";
        return EpicIdentityDocumentOutcome::IdentityDocumentMalformed;
    }
    const toml::table* IdentitySection = (*IdentityRoot)[EpicIdentityTomlSection].as_table();
    if (IdentitySection == nullptr)
    {
        OutDiagnostic = "eos_identity: public document lacks the [EpicOnlineIdentity] section";
        return EpicIdentityDocumentOutcome::IdentityDocumentMalformed;
    }

    // 🔴 A secret in the tracked document would be pushed to Git: refuse to run rather than silently use it.
    if (IdentityRoot->contains(EpicSecretTomlSection) || IdentitySection->contains("ClientSecret") ||
        IdentitySection->contains("EncryptionHexKey"))
    {
        OutDiagnostic = "eos_identity: ClientSecret/EncryptionHexKey found in the tracked public document; move them to " +
                        std::string(EpicSecretDocumentName) + " and rotate the client secret in the EOS Developer Portal";
        return EpicIdentityDocumentOutcome::SecretInIdentityDocument;
    }

    OutCredentials.ProductName          = (*IdentitySection)["ProductName"].value_or(std::string{"Frontier"});
    OutCredentials.ProductVersion       = (*IdentitySection)["ProductVersion"].value_or(std::string{"1.0.0"});
    OutCredentials.ProductIdentifier    = (*IdentitySection)["ProductIdentifier"].value_or(std::string{});
    OutCredentials.SandboxIdentifier    = (*IdentitySection)["SandboxIdentifier"].value_or(std::string{});
    OutCredentials.DeploymentIdentifier = (*IdentitySection)["DeploymentIdentifier"].value_or(std::string{});
    OutCredentials.ClientIdentifier     = (*IdentitySection)["ClientIdentifier"].value_or(std::string{});

    const std::array<std::pair<std::string_view, const std::string*>, 4u> RequiredIdentifiers{{
        {"ProductIdentifier",    &OutCredentials.ProductIdentifier},
        {"SandboxIdentifier",    &OutCredentials.SandboxIdentifier},
        {"DeploymentIdentifier", &OutCredentials.DeploymentIdentifier},
        {"ClientIdentifier",     &OutCredentials.ClientIdentifier},
    }};
    for (const auto& [KeyName, Identifier] : RequiredIdentifiers)
    {
        if (!VerifyPrintableCredential(*Identifier))
        {
            OutDiagnostic = "eos_identity: [EpicOnlineIdentity] " + std::string(KeyName) +
                            " is empty or not printable ASCII (copy it from the EOS Developer Portal)";
            return EpicIdentityDocumentOutcome::IdentifierMissing;
        }
    }
    if (OutCredentials.ProductName.empty() || OutCredentials.ProductVersion.empty())
    {
        OutDiagnostic = "eos_identity: [EpicOnlineIdentity] ProductName/ProductVersion must not be empty";
        return EpicIdentityDocumentOutcome::IdentifierMissing;
    }

    // ② Client secret (Git-ignored document)
    const std::optional<toml::table> SecretRoot = ParseTomlText(SecretTomlText, Location);
    if (!SecretRoot)
    {
        OutDiagnostic = "eos_identity: secret document is not valid TOML (" + Location + ")";
        return EpicIdentityDocumentOutcome::SecretDocumentMalformed;
    }
    const toml::table* SecretSection = (*SecretRoot)[EpicSecretTomlSection].as_table();
    if (SecretSection == nullptr)
    {
        OutDiagnostic = "eos_identity: secret document lacks the [EpicOnlineSecrets] section";
        return EpicIdentityDocumentOutcome::SecretDocumentMalformed;
    }
    OutCredentials.ClientSecret     = (*SecretSection)["ClientSecret"].value_or(std::string{});
    OutCredentials.EncryptionHexKey = (*SecretSection)["EncryptionHexKey"].value_or(std::string{});
    if (!VerifyPrintableCredential(OutCredentials.ClientSecret))
    {
        ScrubText(OutCredentials.ClientSecret);
        ScrubText(OutCredentials.EncryptionHexKey);
        OutDiagnostic = "eos_identity: [EpicOnlineSecrets] ClientSecret is empty or not printable ASCII";
        return EpicIdentityDocumentOutcome::ClientSecretMissing;
    }
    if (!OutCredentials.EncryptionHexKey.empty() && !VerifyHexStorageKeyFormat(OutCredentials.EncryptionHexKey))
    {
        ScrubText(OutCredentials.ClientSecret);
        ScrubText(OutCredentials.EncryptionHexKey);
        OutDiagnostic = "eos_identity: [EpicOnlineSecrets] EncryptionHexKey must be empty or exactly 64 hexadecimal characters";
        return EpicIdentityDocumentOutcome::EncryptionKeyMalformed;
    }

    OutDiagnostic = "eos_identity: decoded; client_secret=redacted";
    return EpicIdentityDocumentOutcome::Decoded;
}

EpicIdentityDocumentOutcome DecodeEpicIdentityDocuments(
    const EpicIdentityDocumentPaths& Paths,
    EpicSessionCredentials&          OutCredentials,
    std::string&                     OutDiagnostic)
{
    OutCredentials = EpicSessionCredentials{};
    const std::string SecretFileName = Paths.SecretDocumentPath.filename().string();
    if (SecretFileName.size() <= EpicSecretDocumentSuffix.size() ||
        SecretFileName.compare(SecretFileName.size() - EpicSecretDocumentSuffix.size(), EpicSecretDocumentSuffix.size(),
                               EpicSecretDocumentSuffix) != 0)
    {
        OutDiagnostic = "eos_identity: secret document name must end in .secrets.toml so .gitignore keeps it out of Git";
        return EpicIdentityDocumentOutcome::SecretDocumentNameRejected;
    }

    std::string IdentityText{};
    if (!ReadDocumentText(Paths.IdentityDocumentPath, IdentityText))
    {
        OutDiagnostic = "eos_identity: public document not found at " + Paths.IdentityDocumentPath.string();
        return EpicIdentityDocumentOutcome::IdentityDocumentMissing;
    }
    std::string SecretText{};
    if (!ReadDocumentText(Paths.SecretDocumentPath, SecretText))
    {
        OutDiagnostic = "eos_identity: secret document not found at " + Paths.SecretDocumentPath.string() +
                        " (copy EpicOnlineIdentity.secrets.example.toml and fill in ClientSecret)";
        return EpicIdentityDocumentOutcome::SecretDocumentMissing;
    }

    const EpicIdentityDocumentOutcome Outcome = DecodeEpicIdentityText(IdentityText, SecretText, OutCredentials, OutDiagnostic);
    ScrubText(SecretText);
    return Outcome;
}

std::string_view DescribeEpicIdentityDocumentOutcome(EpicIdentityDocumentOutcome Outcome) noexcept
{
    switch (Outcome)
    {
    case EpicIdentityDocumentOutcome::Decoded:                    return "Decoded";
    case EpicIdentityDocumentOutcome::IdentityDocumentMissing:    return "IdentityDocumentMissing";
    case EpicIdentityDocumentOutcome::IdentityDocumentMalformed:  return "IdentityDocumentMalformed";
    case EpicIdentityDocumentOutcome::IdentifierMissing:          return "IdentifierMissing";
    case EpicIdentityDocumentOutcome::SecretInIdentityDocument:   return "SecretInIdentityDocument";
    case EpicIdentityDocumentOutcome::SecretDocumentNameRejected: return "SecretDocumentNameRejected";
    case EpicIdentityDocumentOutcome::SecretDocumentMissing:      return "SecretDocumentMissing";
    case EpicIdentityDocumentOutcome::SecretDocumentMalformed:    return "SecretDocumentMalformed";
    case EpicIdentityDocumentOutcome::ClientSecretMissing:        return "ClientSecretMissing";
    case EpicIdentityDocumentOutcome::EncryptionKeyMalformed:     return "EncryptionKeyMalformed";
    }
    return "Unknown";
}

} // namespace Frontier::NetworkingSpace
