# EOS Login Configuration Report

> **TL;DR**: EOS sign-in now uses a stored refresh token first and falls back to the Epic Account Portal. Identifiers come from `Configuration/EpicOnlineIdentity.toml`; the client secret comes from the Git-ignored `EpicOnlineIdentity.secrets.toml`. `FrontierEpicSignIn` runs the whole flow from a console. The SDK path compiles and links against the EOS 1.20.1 headers, and 27 / 27 checks pass against a scripted EOS mock. A **live Windows x64 login has not run**: the 1.19.2.1 SDK binaries are still in Google Drive, and Drive is not connected to this session.

**Date:** 2026-12-06 · **Branch:** `arena/57f84000-frontier` · **Target:** Windows x64

---

## 1. Status

| Item | Status | Evidence |
| :--- | :---: | :--- |
| Workspace cloned from `unassignedinbox/Frontier@arena/a2523367-frontier` (full history) | 🟢 | Merge commit `112684c`, pushed |
| SDK path compile errors fixed (`SelectedAccountId`, `JoinSessionCallbackInfo::SessionName`) | 🟢 | `g++ -std=c++20 -Wall -Wextra -Wpedantic` with zero warnings against the EOS 1.20.1 headers |
| Refresh token, then Account Portal fallback | 🟢 | Mock flow checks ① and ⑤ to ⑧ |
| Connect token hourly refresh (`EOS_Connect_AddNotifyAuthExpiration`) | 🟢 | Mock flow check ② |
| Sign out, then log in again without the client secret (platform kept) | 🟢 | Mock flow check ③ |
| Forget device (`EOS_Auth_DeletePersistentAuth`) | 🟢 | Mock flow check ④ |
| TOML identity documents with secret-leak guards | 🟢 | 10 / 10 decoder checks; 6 checks added to `NetworkingSpaceValidation` |
| `FrontierEpicSignIn` console tool | 🟢 | Stub build exits `2` with a reconfigure hint; SDK build has only `EOS_*` symbols unresolved |
| Live Windows x64 login against the real EOS backend | 🔴 | SDK binaries not staged (Drive not connected) |
| Full CMake / CTest build | 🔴 | CMake is not installed in this sandbox; only the networking translation units were compiled |

## 2. Login Sequence

```text
BeginEpicPersistentLogin()
 └─ EOS_Auth_Login(EOS_LCT_PersistentAuth)            route = PersistentRefreshToken
     ├─ Success ──────────────────────────────────────┐
     ├─ EOS_NotFound (first run) ──► AccountPortal ───┤
     ├─ NoConnection / TimedOut ──► Failed (no portal while offline)
     └─ other (stale/revoked) ──► DeletePersistentAuth ──► AccountPortal
                                                       ▼
                        EOS_Connect_Login(EPIC_ID_TOKEN)
                         ├─ Success ──► Authenticated (+ expiry and status notifications)
                         └─ InvalidUser ──► ProductUserConsentRequired (180 s window)
                              ├─ ResolveProductUserConsent(true)  ──► EOS_Connect_CreateUser ──► Authenticated
                              └─ ResolveProductUserConsent(false) ──► Failed (no product user created)
```

| Event while `Authenticated` | Behaviour |
| :--- | :--- |
| Connect auth expiry (about 10 minutes before the 1 h limit) | Copies a fresh ID token and calls Connect login again; the phase stays `Authenticated` |
| Epic account signed out externally | Releases the identity, sets the phase to `PlatformReady`, diagnostic `eos=epic_account_signed_out_externally` |
| `SignOut()` | Logs out of Connect and Auth; the platform stays alive; the refresh token stays in the OS keychain |
| `InvalidatePersistentLogin()` | Deletes the keychain refresh token, then signs out |

## 3. Configuration Documents

| File | Tracked | Keys |
| :--- | :---: | :--- |
| `Configuration/EpicOnlineIdentity.toml` | Yes | `[EpicOnlineIdentity]` `ProductName`, `ProductVersion`, `ProductIdentifier`, `SandboxIdentifier`, `DeploymentIdentifier`, `ClientIdentifier` |
| `Configuration/EpicOnlineIdentity.secrets.example.toml` | Yes | Template only |
| `Configuration/EpicOnlineIdentity.secrets.toml` | **No** (`**/*.secrets.toml`) | `[EpicOnlineSecrets]` `ClientSecret`, optional `EncryptionHexKey` (64 hex characters) |

| Guard | Outcome |
| :--- | :--- |
| `ClientSecret` or `EncryptionHexKey` found in the tracked document | `SecretInIdentityDocument`: refuses to run and asks you to rotate the secret |
| Secret file name does not end in `.secrets.toml` | `SecretDocumentNameRejected` |
| TOML syntax error in the secret file | Reports the line and column only, never the token text |
| Every diagnostic | Contains no secret text; `client_secret=redacted` |

## 4. Windows x64 Bring-Up Steps

1. Stage the SDK outside Git, for example `C:\EOS\SDK` containing `Include\`, `Lib\EOSSDK-Win64-Shipping.lib`, and `Bin\EOSSDK-Win64-Shipping.dll`. This is the `EOS Flattened` folder in Drive.
2. Fill in `Configuration/EpicOnlineIdentity.toml`. Copy the `.secrets.example.toml` file to `EpicOnlineIdentity.secrets.toml` and add `ClientSecret`.
3. In the EOS Developer Portal, the client policy must allow **Auth, Connect, P2P, and Sessions**. The application must request the scopes **Basic Profile, Friends List, Presence, and Country**. The Epic Account Services application must be linked to the product.
4. Install the EOS overlay runtime: `EpicOnlineServicesInstaller.exe` from the SDK `Tools`. On Windows the Account Portal is shown inside the overlay.
5. `cmake -S . -B build -DFRONTIER_ENABLE_EOS_SDK=ON -DFRONTIER_EOS_SDK_ROOT=C:/EOS/SDK`, then `cmake --build build --target FrontierEpicSignIn --config Release`.
6. Run `build\...\FrontierEpicSignIn.exe`. The first run opens the portal and asks for product-user consent. The second run signs in silently. `--forget` removes the stored token and `--portal` forces the portal.

| Exit code | Meaning |
| :---: | :--- |
| `0` | Authenticated (or `--forget` succeeded) |
| `1` | Identity or secret documents rejected, or platform creation failed |
| `2` | Built without `FRONTIER_ENABLE_EOS_SDK` |
| `3` | Auth, Connect, or consent failed or was declined |
| `4` | Timed out (`--timeout`, default 300 s) |

## 5. Verification Notes

- **Headers:** EOS SDK **1.20.1** public headers from `EOS-Contrib/eos_plugin_for_unity`, used only in `/tmp` for compile checks and **not committed**. The Drive SDK is **1.19.2.1**; every field and function used here exists in both.
- **Mock:** a local scripted EOS mock queues callbacks and fires them on `EOS_Platform_Tick`, the same threading contract as the real SDK. It ran under ASan + UBSan: **27 / 27** flow checks passed. It is not committed and does not replace a live login.
- **Not run:** a real EOS backend call, the Windows MSVC build, the EOS overlay, and the full `NetworkingSpaceValidation` exhibit (needs the full engine build).

## 6. Next Steps

| Order | Step | Blocker |
| :---: | :--- | :--- |
| 1 | Connect Google Drive, stage `EOS Flattened` locally (Git-ignored), run the SDK build plus `FrontierEpicSignIn` | Drive connection |
| 2 | Wire `BeginEpicPersistentLogin` plus a consent dialog into the editor / Project Browser startup (HTML parity gate §2.1) | Step 1 |
| 3 | Photon Realtime: port the legacy `PhotonTransport.cpp` client (Epic-token auth, join-or-create room, events) into `PhotonRealtimeTransport.cpp` using `CopyEpicIdentityJwt()` | Photon 6.0.0-preview-347 ZIP (193 MB) from Drive |
