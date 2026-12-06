# 🧩 EOS Authentication Configuration & Photon Realtime Plan

> **TL;DR**: Synced `unassignedinbox/Frontier@arena/a2523367-frontier` (`43e4841`) onto active branch `arena/51f3c38f-frontier` (`c9caeb4`) and audited `Engine/NetworkingSpace/` for Phase 1 (**EOS Login Configuration**) followed by Phase 2 (**Photon Realtime 6.0 Adapter**). **Google Drive (`google_drive`) is currently `disconnected` in this session** — connect Google Drive in Arena so we can pull `EOS Flattened` (`1.19.2.1`), any local EOS credential file (`ProjectSettings.local.toml` / `Charge.local.ini`), and the Photon `6.0.0-preview-347` package into git-ignored `ExternalPackages/`.

---

## 🔍 1. Baseline Audit (`arena/51f3c38f-frontier`)

| Component | Current Status | Findings in Imported Workspace (`43e4841`) |
| :--- | :---: | :--- |
| **Workspace Clone (`unassignedinbox/Frontier@arena/a2523367-frontier`)** | 🟢 | `2,926` files imported, committed, and pushed to `origin/arena/51f3c38f-frontier` (`c9caeb4`). |
| **Google Drive Connector (`google_drive`)** | 🔴 | `list_connector_tools` returned `status: "disconnected"`. Required to retrieve `EOS Flattened` (`1.19.2.1`), local EOS credentials, and Photon `6.0.0-preview-347`. |
| **CMake EOS SDK Target (`FRONTIER_ENABLE_EOS_SDK`)** | 🟢 | Configured in root `CMakeLists.txt` (`eos_sdk.h`, `libEOSSDK-Linux-Shipping.so` / `EOSSDK-Win64-Shipping.{lib,dll}`, `FrontierEOSSDK` imported target). |
| **`EpicOnlineTransport.{h,cpp}` (`Engine/NetworkingSpace/Transports/`)** | 🚧 | Implements `EOS_Initialize`, `EOS_Platform_Create`, `EOS_LCT_AccountPortal` 4-scope login, `EOS_Connect` 180s continuance consent, `EOS_P2P`, and `EOS_Sessions`, but lacks runtime `.toml`/`.ini`/env credential loading, `PersistentAuth` auto-login fallback, `Developer` auth mode, `EOS_UserInfo` signed-in profile query, classified `EOS_Logging` refusal diagnostics, and non-destructive `EOS_Auth_Logout` sign-out. |
| **`PhotonRealtimeTransport.{h,cpp}` (`FRONTIER_ENABLE_PHOTON_SDK`)** | 🚧 | CMake `RealtimeCore::Matchmaking` link gate and Epic JWT verification/redaction exist, while live Photon client connect, room join/create, and event datagram routing remain stubbed pending the Drive SDK package. |

---

## 🏆 2. Decision Table — Local EOS Credential & Configuration Intake (Phase 1)

*Legend — Security Hygiene & Portability: 🔴 = highest/best · Complexity/Risk: ✔️ = lowest/best · Overall Fit: ⭐ (`⭐`–`⭐⭐⭐⭐⭐`)*

| Rank | Configuration Mechanism | Security Hygiene | Cross-Platform Portability | Complexity / Risk | Fit | Verdict |
| :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| 🏆 🥇 | **Layered Runtime Loader (`ProjectConfiguration` non-secrets + git-ignored `ProjectSettings.local.toml` / `Charge.local.ini` + `FRONTIER_EOS_*` overrides)** | 🔴 | 🔴 | ✔️ | ⭐⭐⭐⭐⭐ | **Recommended**: Keeps `ProductIdentifier`, `SandboxIdentifier`, and `DeploymentIdentifier` separate from git-ignored `ClientSecret` and 64-hex `EncryptionHexKey`, supports existing `Charge.local.ini` and `.secrets.toml` files from Drive, and scrubs secret buffers via `ZeroSensitiveBytes` immediately after `EOS_Platform_Create`. |
| 🥈 | **Environment Variables Only (`FRONTIER_EOS_*`)** | 🔴 | 🚩 | ✔️ | ⭐⭐⭐ | Valid override tier for headless validation and CI, awkward for standalone desktop launches (`Frontier` / `AutoSpace`). |
| 🥉 | **OS Vault Only (`WinCred` / `libsecret`)** | 🔴 | ✔️ | 🚩 | ⭐⭐⭐ | Platform-specific dependencies; lacks portable file drop-in parity across Linux, Windows, and sandbox verification. |
| — | **Plaintext Secrets Inside Tracked `.ProjectSpace` / `.NetworkSpace`** | ✔️ | 🔴 | 🔴 | ⭐ | 🔴 **Rejected**: Violates `.gitignore` and `AuthenticationScopePolicy` secret-exclusion invariants. |

---

## 🧩 3. Phase 1 Architecture — EOS Login Configuration Sequence (Execute First)

```
  [ProjectSettings.local.toml / Charge.local.ini / FRONTIER_EOS_*]
                                │
                                ▼ (Validate ASCII <= 64 chars & 64-hex key)
                EpicCredentialLoader (Engine/NetworkingSpace/)
                                │
                                ▼
             EOS_Initialize + EOS_Logging_SetCallback (Redacted)
                                │
                                ▼
       EOS_Platform_Create (Scrub ClientSecret & EncryptionHexKey in RAM)
                                │
         ┌──────────────────────┼──────────────────────┐
         ▼ (AutoLogin=true)     ▼ (Portal Default)     ▼ (Headless/Local)
  EOS_LCT_PersistentAuth  EOS_LCT_AccountPortal   EOS_LCT_Developer
         │                      │                      │
         └───► (Fallback on ────┘                      │
               InvalidAuth)                            │
                                │◄─────────────────────┘
                                ▼
         EOS_Auth_Login (BasicProfile | FriendsList | Presence | Country)
                                │
                                ▼
             EOS_Auth_CopyIdToken ──► EOS_Connect_Login (Epic JWT)
                                │
                 ┌──────────────┴──────────────┐
                 ▼ (Existing ProductUserId)    ▼ (EOS_InvalidUser + ContinuanceToken)
          Authenticated                 ProductUserConsentRequired (<= 180 s)
                 │                             │
                 │◄─── Explicit User Approval ─┘ (ResolveProductUserConsent)
                 ▼
       EOS_UserInfo Query (DisplayName, Country, Language) + EOS JWT Ready for Photon
```

---

## 🏁 4. Ordered Execution Steps Once Google Drive Is Connected

| Step | Scope | Concrete Deliverables & Verification |
| :---: | :--- | :--- |
| **0 (Blocking)** | **Connect Google Drive (`google_drive`)** | Connect Google Drive in Arena so we can inspect Drive and pull: **(a)** `EOS Flattened/` (`Include/`, `Bin/libEOSSDK-Linux-Shipping.so`, Win64 `Lib/` & `Bin/`) into git-ignored `ExternalPackages/EOSSDK/` (SHA-256 verified), **(b)** your EOS configuration/secret file (`ProjectSettings.local.toml` / `Charge.local.ini`), and **(c)** Photon `6.0.0-preview-347` archives. |
| **1 (EOS First)** | **EOS Credential Loader & Login Lifecycle Completion** | Add strict bounded parser (`ProjectSettings.local.toml`, `*.secrets.toml`, `Charge.local.ini`, `FRONTIER_EOS_*`), configure `EOS_Platform_Options` persistent storage directory, add `PersistentAuth` → `AccountPortal` fallback + `DeletePersistentAuth` + `Developer` auth mode, fix `SignOut()` to invoke `EOS_Auth_Logout` without destroying `EOS_HPlatform` after secret scrubbing, add redacted `EOS_Logging` refusal categories, and query `EOS_UserInfo` post-Connect. |
| **2 (EOS Verify)** | **SDK-Enabled Build & Validation Exhibit** | Compile `FrontierEngine` + `NetworkingSpaceValidation` with `-DFRONTIER_ENABLE_EOS_SDK=ON -DFRONTIER_EOS_SDK_ROOT=ExternalPackages/EOSSDK`, verify real `libEOSSDK-Linux-Shipping.so` initialization, platform creation/refusal diagnostics, credential bounds/redaction, and emit updated `.png` visual validation into `Exhibits/Images/NetworkingSpace/`. |
| **3 (Photon Next)** | **Photon Realtime `6.0` C++ Adapter & Failover** | Stage Photon `6.0.0-preview-347` into `ExternalPackages/PhotonSDK/`, wire `PhotonRealtimeTransport.cpp` (`RealtimeCore::Matchmaking`, Epic JWT custom auth, regional cloud room join/create, `'FP1'` datagram events, automatic failover to `EpicOnlineTransport`), and verify end-to-end. |
