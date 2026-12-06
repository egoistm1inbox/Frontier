/*============================================================================================================================================
                                                        EPICIDENTITYDOCUMENTDECODER.H
============================================================================================================================================*/
// 🧩 EOS identity TOML decoding: public product identifiers from Configuration/, client secret from a Git-ignored .secrets.toml

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                       INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/NetworkingSpace/Transports/EpicOnlineTransport.h"

#include <cstdint>
#include <filesystem>
#include <string>
#include <string_view>

namespace Frontier::NetworkingSpace
{

//------------------------------------------------------------------------------------------------------------------------
//                                                      CONSTANTS
//------------------------------------------------------------------------------------------------------------------------

inline constexpr std::string_view EpicIdentityDocumentName       = "EpicOnlineIdentity.toml";         // [-] - Public identifiers (tracked)
inline constexpr std::string_view EpicSecretDocumentName         = "EpicOnlineIdentity.secrets.toml"; // [-] - Client secret (Git-ignored)
inline constexpr std::string_view EpicSecretDocumentSuffix       = ".secrets.toml";                   // [-] - Suffix matched by .gitignore
inline constexpr std::string_view EpicIdentityTomlSection        = "EpicOnlineIdentity";              // [-] - Public TOML section
inline constexpr std::string_view EpicSecretTomlSection          = "EpicOnlineSecrets";               // [-] - Secret TOML section
inline constexpr size_t           EpicIdentifierMaximumCharacters = 64u;                              // [count] - EOS identifier length cap

//------------------------------------------------------------------------------------------------------------------------
//                                                     ENUMERATIONS
//------------------------------------------------------------------------------------------------------------------------

enum class EpicIdentityDocumentOutcome : uint8_t
{
    Decoded,                    // Credentials populated; ready for EpicOnlineTransport::ConfigureCredentials
    IdentityDocumentMissing,    // Configuration/EpicOnlineIdentity.toml absent
    IdentityDocumentMalformed,  // Public document is not valid TOML or lacks the [EpicOnlineIdentity] section
    IdentifierMissing,          // Product, sandbox, deployment, or client identifier empty or not printable ASCII
    SecretInIdentityDocument,   // A client secret or encryption key was found in the tracked public document
    SecretDocumentNameRejected, // Secret document name does not end in ".secrets.toml", so Git would track it
    SecretDocumentMissing,      // Local secret document absent
    SecretDocumentMalformed,    // Secret document is not valid TOML or lacks the [EpicOnlineSecrets] section
    ClientSecretMissing,        // ClientSecret empty or not printable ASCII
    EncryptionKeyMalformed,     // EncryptionHexKey present but not exactly 64 hexadecimal characters
};

//------------------------------------------------------------------------------------------------------------------------
//                                                      STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct EpicIdentityDocumentPaths
{
    std::filesystem::path IdentityDocumentPath {}; // [-] - Tracked TOML with product/sandbox/deployment/client identifiers
    std::filesystem::path SecretDocumentPath   {}; // [-] - Git-ignored TOML holding ClientSecret (+ optional EncryptionHexKey)
};

//------------------------------------------------------------------------------------------------------------------------
//                                                 FUNCTION PROTOTYPES
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] EpicIdentityDocumentPaths   ResolveDefaultEpicIdentityDocumentPaths(const std::filesystem::path& RepositoryRoot);

// Secret text never reaches OutDiagnostic: failures name the TOML key or the line/column only.
[[nodiscard]] EpicIdentityDocumentOutcome DecodeEpicIdentityText(
    std::string_view        IdentityTomlText,
    std::string_view        SecretTomlText,
    EpicSessionCredentials& OutCredentials,
    std::string&            OutDiagnostic);

[[nodiscard]] EpicIdentityDocumentOutcome DecodeEpicIdentityDocuments(
    const EpicIdentityDocumentPaths& Paths,
    EpicSessionCredentials&          OutCredentials,
    std::string&                     OutDiagnostic);

[[nodiscard]] std::string_view            DescribeEpicIdentityDocumentOutcome(EpicIdentityDocumentOutcome Outcome) noexcept;

} // namespace Frontier::NetworkingSpace
