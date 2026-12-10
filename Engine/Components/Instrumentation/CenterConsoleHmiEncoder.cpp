/*============================================================================================================================================
                                                CENTERCONSOLEHMIENCODER.CPP
============================================================================================================================================*/
// 🧠 FrontierOS v3.7.2 "Graphite" Surface 3 center-console environment: 1920×1080 design → 1280×720 2:3 scale, 17 routed
//    application pages + Control Shade & Lock Screen overlays, the reordered Android navigation dock (Apps | Back | Home |
//    Recents), a favorites launcher with the 7×2 All-Apps drawer, and the full HmiTouchCommand reverse-scan router whose
//    FrontierOS commands span 148u (ToggleControlShade) … 255u (ExchangeExecuteSwap).

#include "Engine/Components/Instrumentation/CenterConsoleHmiEncoder.h"
#include "Engine/Components/Instrumentation/GraphicalInterfaceWidgets.h"
#include "Engine/Components/Instrumentation/ModularGaugeComponents.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstring>

namespace Frontier::Components::Instrumentation
{

namespace
{

//------------------------------------------------------------------------------------------------------------------------
//                                         MATH CONSTANTS + SEED CHAIN
//------------------------------------------------------------------------------------------------------------------------

constexpr float PiConst = 3.14159265359f;

uint32_t AdvanceLinearCongruentialSeed(uint32_t Seed) noexcept
{
    return Seed * 1664525u + 1013904223u;
}

//------------------------------------------------------------------------------------------------------------------------
//                                     LOCAL SURFACE PRIMITIVE HELPERS
//------------------------------------------------------------------------------------------------------------------------

void AppendFilledDisc(
    InstrumentPrimitiveBuffer& OutBuffer,
    float                      CenterX,
    float                      CenterY,
    float                      RadiusPx,
    RgbaColor                  PrimaryTint)
{
    PanelBoxParameters Disc {};
    Disc.CenterX        = CenterX;
    Disc.CenterY        = CenterY;
    Disc.WidthPx        = RadiusPx * 2.0f;
    Disc.HeightPx       = RadiusPx * 2.0f;
    Disc.CornerRadiusPx = RadiusPx;
    Disc.PrimaryColor   = PrimaryTint;
    Disc.SecondaryColor = PrimaryTint;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Disc);
}

void AppendRingStroke(
    InstrumentPrimitiveBuffer& OutBuffer,
    float                      CenterX,
    float                      CenterY,
    float                      RadiusPx,
    float                      ThicknessPx,
    RgbaColor                  Tint)
{
    RadialArcParameters Ring {};
    Ring.CenterX          = CenterX;
    Ring.CenterY          = CenterY;
    Ring.InnerRadiusPx    = std::max(0.5f, RadiusPx - ThicknessPx * 0.5f);
    Ring.OuterRadiusPx    = RadiusPx + ThicknessPx * 0.5f;
    Ring.StartAngleRad    = 0.0f;
    Ring.SweepAngleRad    = 6.2830f;
    Ring.RoundCapsEnabled = true;
    Ring.StartColor       = Tint;
    Ring.EndColor         = Tint;
    ModularGaugeComponents::AppendRadialArc(OutBuffer, Ring);
}

void AppendMessengerAvatarDisc(
    InstrumentPrimitiveBuffer& OutBuffer,
    float                      CenterX,
    float                      CenterY,
    float                      RadiusPx,
    RgbaColor                  RingTint,
    RgbaColor                  FillTint)
{
    AppendRingStroke(OutBuffer, CenterX, CenterY, RadiusPx + 2.0f, 2.4f, RingTint);
    AppendFilledDisc(OutBuffer, CenterX, CenterY, RadiusPx, FillTint);
}

//------------------------------------------------------------------------------------------------------------------------
//                                          FRONTIEROS METADATA TABLES
//------------------------------------------------------------------------------------------------------------------------

struct DrawerApplicationEntry
{
    const char*          Caption;
    FrontierAppIconKind  IconKind;
    HmiTouchCommand      LaunchCommand;
};

// 7×2 All-Apps grid — row-major: index 0 = Paint (col 0, row 0), index 7 = Lighting (col 0, row 1) per launcher row layout.
constexpr std::array<DrawerApplicationEntry, 14u> kDrawerApplications {{
    { "Paint",      FrontierAppIconKind::Paint,      HmiTouchCommand::LaunchCarCustomizerApp },
    { "Tune",       FrontierAppIconKind::Tune,       HmiTouchCommand::SelectPageDynamics },
    { "Cockpit",    FrontierAppIconKind::Cockpit,    HmiTouchCommand::LaunchCockpitClusterApp },
    { "Energy",     FrontierAppIconKind::Energy,     HmiTouchCommand::LaunchEnergyPowertrainApp },
    { "Connect",    FrontierAppIconKind::Connect,    HmiTouchCommand::SelectPageNavigation },
    { "Wallet",     FrontierAppIconKind::Wallet,     HmiTouchCommand::LaunchWalletFinanceApp },
    { "Exchange",   FrontierAppIconKind::Exchange,   HmiTouchCommand::LaunchEditorialFeedApp },
    { "Lighting",   FrontierAppIconKind::Lighting,   HmiTouchCommand::SelectPageClimate },
    { "Telemetry",  FrontierAppIconKind::Telemetry,  HmiTouchCommand::SelectPageCamera },
    { "Team Radio", FrontierAppIconKind::TeamRadio,  HmiTouchCommand::TogglePushToTalk },
    { "Gallery",    FrontierAppIconKind::Gallery,    HmiTouchCommand::LaunchStorageFilesApp },
    { "Market",     FrontierAppIconKind::Marketplace,HmiTouchCommand::LaunchApplicationMarket },
    { "Settings",   FrontierAppIconKind::Settings,   HmiTouchCommand::LaunchAppearanceApp },
    { "Messages",   FrontierAppIconKind::Messages,   HmiTouchCommand::LaunchMessagingApp },
}};

struct MarketplaceSlotEntry
{
    const char* Title;
    const char* Publisher;
    const char* SizeTag;
    const char* PriceTag;
};

constexpr std::array<MarketplaceSlotEntry, 6u> kMarketplaceSlots {{
    { "Neon Drift Turbo",   "Apex Studios",      "1.2 GB", "Free"      },
    { "Tidal Lossless HiFi","Tidal Labs",        "84 MB",  "$9.99/mo"  },
    { "Aero Weave Paint",   "Frontier Labs",     "210 MB", "$4.99"     },
    { "Convoy Crew Chat",   "Sector Nine",       "66 MB",  "Free"      },
    { "Pipa Lumina Runner", "Rayman Forge",      "340 MB", "$2.99"     },
    { "Hyper Warp Tunnel",  "Warp Foundry",      "188 MB", "$1.99"     },
}};

struct PaintSwatchEntry
{
    RgbaColor Tint;
};

constexpr std::array<PaintSwatchEntry, 10u> kPaintSwatches {{
    { { 0.847f, 0.867f, 0.890f, 1.0f } }, // 0  Glacier White
    { { 0.106f, 0.114f, 0.129f, 1.0f } }, // 1  Obsidian
    { { 0.243f, 0.569f, 1.000f, 1.0f } }, // 2  Cobalt
    { { 0.239f, 0.863f, 0.518f, 1.0f } }, // 3  Emerald
    { { 1.000f, 0.824f, 0.247f, 1.0f } }, // 4  Solar Amber
    { { 1.000f, 0.231f, 0.306f, 1.0f } }, // 5  Crimson
    { { 0.612f, 0.361f, 0.925f, 1.0f } }, // 6  Ultraviolet
    { { 0.055f, 0.651f, 0.910f, 1.0f } }, // 7  Electric Cyan
    { { 0.549f, 0.361f, 0.220f, 1.0f } }, // 8  Bronze Spice
    { { 0.557f, 0.576f, 0.604f, 1.0f } }, // 9  Titanium
}};

struct MessengerThreadEntry
{
    const char* Name;
    const char* Preview;
    const char* TimeTag;
};

constexpr std::array<MessengerThreadEntry, 12u> kMessengerThreads {{
    { "Apex Convoy Crew",   "Sector 2 clear, apex line open",   "10:12" },
    { "Mara Voss",          "Suspension map uploaded - check it","10:04" },
    { "Pit Wall",           "Box call in 3 laps, fuel verified", "09:58" },
    { "Alamos Apartment",   "Door code is 4471, see you soon",   "09:41" },
    { "Weekend Touge",      "Meet at the ridge lot at dawn",    "09:12" },
    { "Niko & Rae",         "Brake pads arrived, torque to 140", "08:47" },
    { "Grid Life Weekly",   "Issue 42: aero weave deep dive",    "08:20" },
    { "Charging Collective","Ultra 800V bay 3 is finally open",  "Yesterday" },
    { "Sim Lab",            "New tyre model drops on Thursday",  "Yesterday" },
    { "Aurum Concierge",    "Your Iridium card ships Monday",    "Mon" },
    { "Crew Chief Okafor",  "Telemetry looks clean, send laps",  "Mon" },
    { "Lumina Fan Club",    "Pipa speedrun record broken again", "Sun" },
}};

constexpr std::array<const char*, 4u> kQuickReplyLines {{
    "On my way",
    "Copy that",
    "Sending telemetry now",
    "10-4, hold position",
}};

} // namespace

void CenterConsoleHmiEncoder::Initialize() noexcept
{
    PageSlideMotion_    = {};
    ArcadeLaneMotion_   = {};
    ArcadeLaneMotion_.Position = 1.0f;
    ArcadeLaneMotion_.Seeded   = true;
    HitRegions_.clear();
    SampleAccumSeconds_ = 0.0;
    RingSamples_.fill(0.5f);
    WaveformTexelsRgba8_.assign(WaveformSampleCount * WaveformChannelCount * 4u, 128u);
}

void CenterConsoleHmiEncoder::AdvanceWaveformSamples(const VehicleInstrumentReading& Reading) noexcept
{
    SampleAccumSeconds_ += static_cast<double>(std::max(0.0f, Reading.DeltaSeconds));
    if (SampleAccumSeconds_ < (1.0 / 30.0))
    {
        return;
    }
    SampleAccumSeconds_ = 0.0;

    for (uint32_t Row = 0u; Row < WaveformChannelCount; ++Row)
    {
        for (uint32_t Col = 0u; Col + 1u < WaveformSampleCount; ++Col)
        {
            RingSamples_[Row * WaveformSampleCount + Col] = RingSamples_[Row * WaveformSampleCount + Col + 1u];
        }
    }

    const float Rpm01   = std::clamp(Reading.EngineRpm / std::max(1000.0f, Reading.MaximumRpm), 0.0f, 1.0f);
    const float Speed01 = std::clamp(Reading.SpeedKph / 280.0f, 0.0f, 1.0f);
    const float LatG01  = std::clamp(0.5f + 0.35f * Reading.LateralG, 0.05f, 0.95f);
    const float Thr01   = std::clamp(Reading.Throttle01, 0.0f, 1.0f);

    const uint32_t LastCol = WaveformSampleCount - 1u;
    RingSamples_[0u * WaveformSampleCount + LastCol] = std::clamp(0.12f + 0.80f * Rpm01, 0.04f, 0.96f);
    RingSamples_[1u * WaveformSampleCount + LastCol] = std::clamp(0.10f + 0.82f * Speed01, 0.04f, 0.96f);
    RingSamples_[2u * WaveformSampleCount + LastCol] = LatG01;
    RingSamples_[3u * WaveformSampleCount + LastCol] = std::clamp(0.10f + 0.82f * Thr01, 0.04f, 0.96f);

    if (WaveformTexelsRgba8_.size() != WaveformSampleCount * WaveformChannelCount * 4u)
    {
        WaveformTexelsRgba8_.assign(WaveformSampleCount * WaveformChannelCount * 4u, 128u);
    }

    for (uint32_t Row = 0u; Row < WaveformChannelCount; ++Row)
    {
        for (uint32_t Col = 0u; Col < WaveformSampleCount; ++Col)
        {
            const uint8_t ByteSample = static_cast<uint8_t>(
                std::lround(std::clamp(RingSamples_[Row * WaveformSampleCount + Col], 0.0f, 1.0f) * 255.0f));
            const size_t Base = static_cast<size_t>((Row * WaveformSampleCount + Col) * 4u);
            WaveformTexelsRgba8_[Base + 0u] = ByteSample;
            WaveformTexelsRgba8_[Base + 1u] = ByteSample;
            WaveformTexelsRgba8_[Base + 2u] = ByteSample;
            WaveformTexelsRgba8_[Base + 3u] = 255u;
        }
    }
}

void CenterConsoleHmiEncoder::AdvanceApplicationTimeline(
    float                        DeltaSeconds,
    HmiInteractiveConfiguration& InOutConfiguration) noexcept
{
    const float Dt = std::clamp(DeltaSeconds, 0.0f, 0.10f);

    if (InOutConfiguration.TouchPulse01 > 0.0f)
    {
        InOutConfiguration.TouchPulse01 = std::max(0.0f, InOutConfiguration.TouchPulse01 - Dt * 3.2f);
    }

    // Live Play Store package download progression
    if (InOutConfiguration.MarketDownloadingSlot >= 0 && InOutConfiguration.MarketDownloadingSlot < 6)
    {
        InOutConfiguration.MarketDownloadProgress01 += Dt * 0.95f;
        const uint8_t Bit = static_cast<uint8_t>(1u << static_cast<uint8_t>(InOutConfiguration.MarketDownloadingSlot));
        if (InOutConfiguration.MarketDownloadProgress01 >= 1.0f)
        {
            InOutConfiguration.MarketInstalledMask     |= Bit;
            InOutConfiguration.MarketDownloadingSlot    = -1;
            InOutConfiguration.MarketDownloadProgress01 = 0.0f;
        }
    }

    if (InOutConfiguration.MessengerVoiceCallActive || InOutConfiguration.MessengerVideoCallActive)
    {
        InOutConfiguration.MessengerCallTimerSec += Dt;
    }

    // Live Pneumatic Air Suspension Heave & Active Bounce Demonstration
    {
        const float TargetLiftM = (InOutConfiguration.RideHeightMillimeters / 45.0f) * 0.21f;
        float GoalHeaveM = TargetLiftM;
        if (InOutConfiguration.SuspensionBounceDemoActive)
        {
            InOutConfiguration.SuspensionBouncePhaseRad += Dt * 3.8f;
            if (InOutConfiguration.SuspensionBouncePhaseRad > 62.831853f)
            {
                InOutConfiguration.SuspensionBouncePhaseRad -= 62.831853f;
            }
            const float Ph = InOutConfiguration.SuspensionBouncePhaseRad;
            GoalHeaveM += 0.145f * std::sin(Ph) + 0.032f * std::sin(Ph * 2.0f);
            InOutConfiguration.SuspensionPitchRad = 0.028f * std::cos(Ph);
        }
        else
        {
            const float Diff = GoalHeaveM - InOutConfiguration.SuspensionHeaveMeters;
            InOutConfiguration.SuspensionPitchRad = std::clamp(Diff * 0.22f, -0.045f, 0.045f);
        }
        const float Blend = std::min(1.0f, Dt * 7.5f);
        InOutConfiguration.SuspensionHeaveMeters += (GoalHeaveM - InOutConfiguration.SuspensionHeaveMeters) * Blend;
    }

    // Live 60-FPS 3-Game 3D ControlVehicle Motorsport Arcade Suite
    if (InOutConfiguration.ActivePage == HmiPageCategory::ArcadeRacerApp && !InOutConfiguration.ArcadeRoundOver)
    {
        if (InOutConfiguration.ArcadeBoostRemainingSec > 0.0f)
        {
            InOutConfiguration.ArcadeBoostRemainingSec = std::max(0.0f, InOutConfiguration.ArcadeBoostRemainingSec - Dt);
        }
        if (InOutConfiguration.ArcadeHitCooldownSec > 0.0f)
        {
            InOutConfiguration.ArcadeHitCooldownSec = std::max(0.0f, InOutConfiguration.ArcadeHitCooldownSec - Dt);
        }
        if (InOutConfiguration.ArcadeNearMissFlashSec > 0.0f)
        {
            InOutConfiguration.ArcadeNearMissFlashSec = std::max(0.0f, InOutConfiguration.ArcadeNearMissFlashSec - Dt);
        }
        if (InOutConfiguration.ArcadeComboTimerSec > 0.0f)
        {
            InOutConfiguration.ArcadeComboTimerSec = std::max(0.0f, InOutConfiguration.ArcadeComboTimerSec - Dt);
            if (InOutConfiguration.ArcadeComboTimerSec <= 0.0f)
            {
                InOutConfiguration.ArcadeComboMultiplier = 1u;
            }
        }

        if (InOutConfiguration.ArcadeSelectedGame == ArcadeGameSelection::HighwayOutrun)
        {
            const float TargetY  = -(static_cast<float>(InOutConfiguration.ArcadePlayerLane) - 1.0f) * 3.35f;
            InOutConfiguration.ArcadeLateralMeters += (TargetY - InOutConfiguration.ArcadeLateralMeters) * std::min(1.0f, Dt * 14.0f);

            const float SpeedMul = (InOutConfiguration.ArcadeBoostRemainingSec > 0.0f) ? 1.85f : 1.0f;
            const uint32_t Combo = std::max<uint32_t>(1u, InOutConfiguration.ArcadeComboMultiplier);
            InOutConfiguration.ArcadeRoadScroll01 = std::fmod(InOutConfiguration.ArcadeRoadScroll01 + Dt * 2.1f * SpeedMul, 1.0f);
            InOutConfiguration.ArcadeScorePoints += static_cast<uint32_t>(std::max(1.0f, std::round(Dt * 90.0f * SpeedMul * static_cast<float>(Combo))));
            InOutConfiguration.ArcadeBestPoints   = std::max(InOutConfiguration.ArcadeBestPoints, InOutConfiguration.ArcadeScorePoints);

            // Bonus Nitro Crystal
            InOutConfiguration.ArcadeBonusOrbProgress01 += Dt * 0.52f * SpeedMul;
            if (InOutConfiguration.ArcadeBonusOrbProgress01 >= 0.84f && InOutConfiguration.ArcadeBonusOrbProgress01 <= 0.96f)
            {
                if (static_cast<int8_t>(InOutConfiguration.ArcadeBonusOrbLane) == InOutConfiguration.ArcadePlayerLane)
                {
                    InOutConfiguration.ArcadeScorePoints        += 200u * Combo;
                    InOutConfiguration.ArcadeBoostRemainingSec   = std::min(3.0f, InOutConfiguration.ArcadeBoostRemainingSec + 1.4f);
                    InOutConfiguration.ArcadeBestPoints          = std::max(InOutConfiguration.ArcadeBestPoints, InOutConfiguration.ArcadeScorePoints);
                    InOutConfiguration.ArcadeBonusOrbProgress01  = 1.15f;
                }
            }
            if (InOutConfiguration.ArcadeBonusOrbProgress01 > 1.06f)
            {
                InOutConfiguration.ArcadeBonusOrbProgress01 = 0.0f;
                InOutConfiguration.ArcadeSpawnSeed          = AdvanceLinearCongruentialSeed(InOutConfiguration.ArcadeSpawnSeed);
                InOutConfiguration.ArcadeBonusOrbLane       = static_cast<uint8_t>((InOutConfiguration.ArcadeSpawnSeed >> 16u) % 3u);
            }

            // Traffic Rivals + Near-Miss Slipstream Detection
            for (size_t Idx = 0u; Idx < 3u; ++Idx)
            {
                const float PrevProg = InOutConfiguration.ArcadeTrafficProgress01[Idx];
                const float LaneRate = (0.46f + 0.07f * static_cast<float>(Idx)) * SpeedMul;
                InOutConfiguration.ArcadeTrafficProgress01[Idx] += Dt * LaneRate;
                const float Prog = InOutConfiguration.ArcadeTrafficProgress01[Idx];

                if (Prog >= 0.82f && Prog <= 0.95f && InOutConfiguration.ArcadeHitCooldownSec <= 0.0f)
                {
                    const int LaneDiff = std::abs(static_cast<int>(InOutConfiguration.ArcadeTrafficLane[Idx]) - static_cast<int>(InOutConfiguration.ArcadePlayerLane));
                    if (LaneDiff == 0)
                    {
                        if (InOutConfiguration.ArcadeBoostRemainingSec > 0.0f)
                        {
                            InOutConfiguration.ArcadeScorePoints += 180u * Combo;
                            InOutConfiguration.ArcadeTrafficProgress01[Idx] = 1.15f;
                        }
                        else
                        {
                            InOutConfiguration.ArcadeHitCooldownSec  = 0.85f;
                            InOutConfiguration.ArcadeComboMultiplier = 1u;
                            if (InOutConfiguration.ArcadeShieldCount > 0u) --InOutConfiguration.ArcadeShieldCount;
                            if (InOutConfiguration.ArcadeShieldCount == 0u) InOutConfiguration.ArcadeRoundOver = true;
                        }
                    }
                    else if (LaneDiff == 1 && PrevProg < 0.88f && Prog >= 0.88f)
                    {
                        // Near-Miss Slipstream!
                        InOutConfiguration.ArcadeComboMultiplier  = std::min<uint8_t>(8u, static_cast<uint8_t>(InOutConfiguration.ArcadeComboMultiplier + 1u));
                        InOutConfiguration.ArcadeComboTimerSec    = 3.8f;
                        InOutConfiguration.ArcadeNearMissFlashSec = 0.75f;
                        InOutConfiguration.ArcadeScorePoints     += 250u * InOutConfiguration.ArcadeComboMultiplier;
                        InOutConfiguration.ArcadeBestPoints       = std::max(InOutConfiguration.ArcadeBestPoints, InOutConfiguration.ArcadeScorePoints);
                    }
                }

                if (InOutConfiguration.ArcadeTrafficProgress01[Idx] > 1.08f)
                {
                    InOutConfiguration.ArcadeTrafficProgress01[Idx] = 0.0f;
                    InOutConfiguration.ArcadeSpawnSeed              = AdvanceLinearCongruentialSeed(InOutConfiguration.ArcadeSpawnSeed);
                    InOutConfiguration.ArcadeTrafficLane[Idx]       = static_cast<uint8_t>((InOutConfiguration.ArcadeSpawnSeed >> 12u) % 3u);
                }
            }
        }
        else if (InOutConfiguration.ArcadeSelectedGame == ArcadeGameSelection::TougeDriftArena)
        {
            // Real 2D Slip-Angle Touge Drift Gymkhana around 4 Apex Clipping Zones!
            InOutConfiguration.ArcadeRoadScroll01 = std::fmod(InOutConfiguration.ArcadeRoadScroll01 + Dt * 1.4f, 1.0f);
            const float CurRadius = std::max(3.5f, std::hypot(InOutConfiguration.ArcadeDriftPosX, InOutConfiguration.ArcadeDriftPosY));
            const float CurTheta  = std::atan2(InOutConfiguration.ArcadeDriftPosY, InOutConfiguration.ArcadeDriftPosX);
            const float SteerCmd  = static_cast<float>(InOutConfiguration.ArcadePlayerLane - 1); // -1=Tighten Inward, 0=Hold Drift, +1=Swing Wide
            const float TargetR   = std::clamp(10.6f + SteerCmd * 2.8f, 6.8f, 14.2f);
            const float NextR     = CurRadius + (TargetR - CurRadius) * std::min(1.0f, Dt * 4.5f);
            const float Omega     = (InOutConfiguration.ArcadeBoostRemainingSec > 0.0f) ? 1.48f : 1.08f;
            const float NextTheta = CurTheta + Dt * Omega;

            const float NextX = NextR * std::cos(NextTheta);
            const float NextY = NextR * std::sin(NextTheta);
            InOutConfiguration.ArcadeDriftVelX = (NextX - InOutConfiguration.ArcadeDriftPosX) / std::max(Dt, 1.0e-3f);
            InOutConfiguration.ArcadeDriftVelY = (NextY - InOutConfiguration.ArcadeDriftPosY) / std::max(Dt, 1.0e-3f);
            InOutConfiguration.ArcadeDriftPosX = NextX;
            InOutConfiguration.ArcadeDriftPosY = NextY;

            const float VelHeading = std::atan2(InOutConfiguration.ArcadeDriftVelY, InOutConfiguration.ArcadeDriftVelX);
            const float SlipKick   = ((InOutConfiguration.ArcadeBoostRemainingSec > 0.0f) ? 0.72f : 0.48f) - SteerCmd * 0.16f;
            InOutConfiguration.ArcadeDriftHeadingRad = VelHeading + SlipKick;
            InOutConfiguration.ArcadeDriftSlipDeg    = std::fabs(SlipKick) * (180.0f / PiConst);

            // Continuous drift angle score + Apex Clipping Zone hits (zones at 0, 90, 180, 270 deg)
            const uint32_t Combo = std::max<uint32_t>(1u, InOutConfiguration.ArcadeComboMultiplier);
            if (InOutConfiguration.ArcadeDriftSlipDeg > 14.0f)
            {
                InOutConfiguration.ArcadeScorePoints += static_cast<uint32_t>(std::max(1.0f, std::round(Dt * InOutConfiguration.ArcadeDriftSlipDeg * 3.4f * static_cast<float>(Combo))));
            }
            const float ZoneAng = static_cast<float>(InOutConfiguration.ArcadeDriftTargetZone % 4u) * (0.5f * PiConst);
            const float ZoneX   = 10.6f * std::cos(ZoneAng);
            const float ZoneY   = 10.6f * std::sin(ZoneAng);
            if (std::hypot(NextX - ZoneX, NextY - ZoneY) < 3.4f)
            {
                InOutConfiguration.ArcadeDriftTargetZone  = static_cast<uint8_t>((InOutConfiguration.ArcadeDriftTargetZone + 1u) % 4u);
                InOutConfiguration.ArcadeComboMultiplier  = std::min<uint8_t>(8u, static_cast<uint8_t>(InOutConfiguration.ArcadeComboMultiplier + 1u));
                InOutConfiguration.ArcadeComboTimerSec    = 4.5f;
                InOutConfiguration.ArcadeNearMissFlashSec = 0.80f;
                InOutConfiguration.ArcadeScorePoints     += 350u * InOutConfiguration.ArcadeComboMultiplier;
            }
            InOutConfiguration.ArcadeBestPoints = std::max(InOutConfiguration.ArcadeBestPoints, InOutConfiguration.ArcadeScorePoints);
        }
        else if (InOutConfiguration.ArcadeSelectedGame == ArcadeGameSelection::ParktronicSlalom)
        {
            // Game 2: Parktronic Slalom & Precision Bay Challenge (Ultrasonic Proximity Radar!)
            const float GearSign   = InOutConfiguration.ArcadeSlalomReverseGear ? -1.0f : 1.0f;
            const float TargetSpd  = GearSign * ((InOutConfiguration.ArcadeBoostRemainingSec > 0.0f) ? 8.2f : 5.4f);
            InOutConfiguration.ArcadeSlalomSpeedMps += (TargetSpd - InOutConfiguration.ArcadeSlalomSpeedMps) * std::min(1.0f, Dt * 6.0f);

            const float SteerNorm  = -static_cast<float>(InOutConfiguration.ArcadePlayerLane - 1); // Left=+1, Center=0, Right=-1
            InOutConfiguration.ArcadeSlalomHeadingRad += SteerNorm * (InOutConfiguration.ArcadeSlalomSpeedMps * 0.14f) * Dt;
            InOutConfiguration.ArcadeSlalomPosX       += std::cos(InOutConfiguration.ArcadeSlalomHeadingRad) * InOutConfiguration.ArcadeSlalomSpeedMps * Dt;
            InOutConfiguration.ArcadeSlalomPosY       += std::sin(InOutConfiguration.ArcadeSlalomHeadingRad) * InOutConfiguration.ArcadeSlalomSpeedMps * Dt;
            InOutConfiguration.ArcadeSlalomPosY        = std::clamp(InOutConfiguration.ArcadeSlalomPosY, -6.2f, 6.2f);
            InOutConfiguration.ArcadeRoadScroll01      = std::fmod(InOutConfiguration.ArcadeRoadScroll01 + Dt * 0.9f, 1.0f);

            // Evaluate live ultrasonic front & rear proximity to slalom pylons
            const float StageShift = static_cast<float>(InOutConfiguration.ArcadeSlalomStageIndex % 3u) * 0.85f;
            const std::array<std::pair<float, float>, 3u> Pylons {{
                { -5.0f,  2.1f - StageShift },
                {  1.2f, -2.2f + StageShift },
                {  7.2f,  1.9f - StageShift * 0.5f },
            }};
            const float Ch = std::cos(InOutConfiguration.ArcadeSlalomHeadingRad);
            const float Sh = std::sin(InOutConfiguration.ArcadeSlalomHeadingRad);
            const float Fx = InOutConfiguration.ArcadeSlalomPosX + Ch * 2.8f;
            const float Fy = InOutConfiguration.ArcadeSlalomPosY + Sh * 2.8f;
            const float Rx = InOutConfiguration.ArcadeSlalomPosX - Ch * 2.8f;
            const float Ry = InOutConfiguration.ArcadeSlalomPosY - Sh * 2.8f;

            float MinFront = 12.0f;
            float MinRear  = 12.0f;
            for (const auto& Pyl : Pylons)
            {
                const float Df = std::hypot(Fx - Pyl.first, Fy - Pyl.second);
                const float Dr = std::hypot(Rx - Pyl.first, Ry - Pyl.second);
                MinFront = std::min(MinFront, Df);
                MinRear  = std::min(MinRear,  Dr);
                if (std::min(Df, Dr) < 1.35f && InOutConfiguration.ArcadeHitCooldownSec <= 0.0f)
                {
                    InOutConfiguration.ArcadeHitCooldownSec  = 0.95f;
                    InOutConfiguration.ArcadeComboMultiplier = 1u;
                    if (InOutConfiguration.ArcadeShieldCount > 0u) --InOutConfiguration.ArcadeShieldCount;
                    if (InOutConfiguration.ArcadeShieldCount == 0u) InOutConfiguration.ArcadeRoundOver = true;
                }
            }
            InOutConfiguration.ArcadeSlalomFrontProx01 = std::clamp(1.0f - (MinFront - 1.4f) / 6.5f, 0.08f, 1.0f);
            InOutConfiguration.ArcadeSlalomRearProx01  = std::clamp(1.0f - (MinRear  - 1.4f) / 6.5f, 0.08f, 1.0f);

            // Check Target Bay Arrival at (12.8, 0.0)
            if (std::hypot(InOutConfiguration.ArcadeSlalomPosX - 12.8f, InOutConfiguration.ArcadeSlalomPosY) < 2.8f)
            {
                InOutConfiguration.ArcadeComboMultiplier  = std::min<uint8_t>(8u, static_cast<uint8_t>(InOutConfiguration.ArcadeComboMultiplier + 1u));
                InOutConfiguration.ArcadeComboTimerSec    = 6.0f;
                InOutConfiguration.ArcadeNearMissFlashSec = 1.0f;
                InOutConfiguration.ArcadeScorePoints     += 1000u * InOutConfiguration.ArcadeComboMultiplier;
                InOutConfiguration.ArcadeBestPoints       = std::max(InOutConfiguration.ArcadeBestPoints, InOutConfiguration.ArcadeScorePoints);
                InOutConfiguration.ArcadeSlalomStageIndex = static_cast<uint8_t>((InOutConfiguration.ArcadeSlalomStageIndex + 1u) % 3u);
                InOutConfiguration.ArcadeSlalomPosX       = -13.0f;
                InOutConfiguration.ArcadeSlalomPosY       = (InOutConfiguration.ArcadeSlalomStageIndex == 1u) ? 2.6f : -2.6f;
                InOutConfiguration.ArcadeSlalomHeadingRad = 0.0f;
            }
        }
        else if (InOutConfiguration.ArcadeSelectedGame == ArcadeGameSelection::LuminaSprints25D)
        {
            // Game 3: LUMINA SPRINTS 2.5D — Rayman-Origins-style 3D-in-2D platformer starring Pipa the Lantern-Sprite!
            if (InOutConfiguration.ArcadeLuminaDashSec > 0.0f)
                InOutConfiguration.ArcadeLuminaDashSec = std::max(0.0f, InOutConfiguration.ArcadeLuminaDashSec - Dt);

            const float LaneSpeedBias = (InOutConfiguration.ArcadePlayerLane == 0) ? 4.4f
                : ((InOutConfiguration.ArcadePlayerLane == 2) ? 9.2f : 6.8f);
            const float DashBoost = (InOutConfiguration.ArcadeLuminaDashSec > 0.0f) ? 6.5f : 0.0f;
            const float TargetSpd = LaneSpeedBias + DashBoost;
            InOutConfiguration.ArcadeLuminaSpeedX += (TargetSpd - InOutConfiguration.ArcadeLuminaSpeedX) * std::min(1.0f, Dt * 7.5f);

            const float PrevScroll = InOutConfiguration.ArcadeLuminaScrollX;
            InOutConfiguration.ArcadeLuminaScrollX += InOutConfiguration.ArcadeLuminaSpeedX * Dt;
            InOutConfiguration.ArcadeLuminaAnimPhase += Dt * (InOutConfiguration.ArcadeLuminaSpeedX * 1.45f);
            InOutConfiguration.ArcadeScorePoints += static_cast<uint32_t>(Dt * InOutConfiguration.ArcadeLuminaSpeedX * 4.0f);

            const float Period = 48.0f;
            const int PrevCycle = static_cast<int>(std::floor(PrevScroll / Period));
            const int CurCycle  = static_cast<int>(std::floor(InOutConfiguration.ArcadeLuminaScrollX / Period));
            if (CurCycle != PrevCycle)
            {
                InOutConfiguration.ArcadeLuminaChimeMask  = 0u;
                InOutConfiguration.ArcadeLuminaBeetleMask = 0u;
            }
            const float LocalX = std::fmod(InOutConfiguration.ArcadeLuminaScrollX, Period);

            // 5 Beveled Mossy-Jade Floating Platforms in Sunglass Canopy (x0, x1, topZ)
            struct LumPlatform { float X0, X1, Z; };
            static constexpr std::array<LumPlatform, 5u> kPlats {{
                {  0.0f, 10.6f, 1.4f },
                { 12.2f, 20.2f, 2.4f },
                { 21.8f, 28.8f, 3.6f },
                { 30.4f, 39.2f, 2.0f },
                { 40.8f, 47.4f, 1.5f },
            }};

            // Gravity (gentle helicopter leaf-rotor glide when Gliding & descending!)
            const float Gravity = (InOutConfiguration.ArcadeLuminaGliding && InOutConfiguration.ArcadeLuminaVelZ < 0.0f) ? -5.8f : -28.0f;
            const float PrevZ   = InOutConfiguration.ArcadeLuminaPlayerZ;
            InOutConfiguration.ArcadeLuminaVelZ    += Gravity * Dt;
            if (InOutConfiguration.ArcadeLuminaGliding && InOutConfiguration.ArcadeLuminaVelZ < -2.6f)
                InOutConfiguration.ArcadeLuminaVelZ = -2.6f;
            InOutConfiguration.ArcadeLuminaPlayerZ += InOutConfiguration.ArcadeLuminaVelZ * Dt;
            InOutConfiguration.ArcadeLuminaGrounded = false;

            for (const auto& P : kPlats)
            {
                if (LocalX >= P.X0 - 0.35f && LocalX <= P.X1 + 0.35f)
                {
                    if (PrevZ >= P.Z - 0.15f && InOutConfiguration.ArcadeLuminaPlayerZ <= P.Z + 0.05f && InOutConfiguration.ArcadeLuminaVelZ <= 0.0f)
                    {
                        InOutConfiguration.ArcadeLuminaPlayerZ  = P.Z;
                        InOutConfiguration.ArcadeLuminaVelZ     = 0.0f;
                        InOutConfiguration.ArcadeLuminaGrounded = true;
                        InOutConfiguration.ArcadeLuminaGliding  = false;
                    }
                }
            }

            // 2 Bouncy Crimson Mushroom-Drum Trampolines
            static constexpr std::array<std::pair<float, float>, 2u> kMushrooms {{ { 18.6f, 2.4f }, { 37.8f, 2.0f } }};
            for (const auto& M : kMushrooms)
            {
                if (std::fabs(LocalX - M.first) < 1.05f && std::fabs(InOutConfiguration.ArcadeLuminaPlayerZ - M.second) < 0.85f && InOutConfiguration.ArcadeLuminaVelZ <= 1.0f)
                {
                    InOutConfiguration.ArcadeLuminaVelZ         = 14.6f;
                    InOutConfiguration.ArcadeLuminaGrounded     = false;
                    InOutConfiguration.ArcadeLuminaGliding      = false;
                    InOutConfiguration.ArcadeNearMissFlashSec   = 0.65f;
                    InOutConfiguration.ArcadeScorePoints       += 150u * InOutConfiguration.ArcadeComboMultiplier;
                }
            }

            // 12 Floating Golden Sun-Chimes (Rayman-style Lum jump arcs!)
            static constexpr std::array<std::pair<float, float>, 12u> kChimes {{
                {  4.0f, 2.6f }, {  6.0f, 3.1f }, {  8.0f, 2.6f },
                { 11.4f, 4.2f }, { 14.8f, 3.6f }, { 16.8f, 4.0f },
                { 20.8f, 5.4f }, { 25.0f, 4.9f }, { 29.6f, 4.5f },
                { 33.8f, 3.2f }, { 39.8f, 4.8f }, { 44.2f, 2.8f },
            }};
            const float CollectR = (InOutConfiguration.ArcadeLuminaDashSec > 0.0f) ? 2.4f : 1.45f;
            for (uint16_t Ci = 0u; Ci < 12u; ++Ci)
            {
                const uint16_t Bit = static_cast<uint16_t>(1u << Ci);
                if ((InOutConfiguration.ArcadeLuminaChimeMask & Bit) != 0u) continue;
                if (std::hypot(LocalX - kChimes[Ci].first, (InOutConfiguration.ArcadeLuminaPlayerZ + 0.75f) - kChimes[Ci].second) < CollectR)
                {
                    InOutConfiguration.ArcadeLuminaChimeMask  |= Bit;
                    InOutConfiguration.ArcadeLuminaChimesTotal += 1u;
                    InOutConfiguration.ArcadeComboMultiplier   = std::min<uint8_t>(8u, static_cast<uint8_t>(InOutConfiguration.ArcadeComboMultiplier + 1u));
                    InOutConfiguration.ArcadeComboTimerSec     = 4.2f;
                    InOutConfiguration.ArcadeScorePoints      += 100u * InOutConfiguration.ArcadeComboMultiplier;
                }
            }

            // 3 Patrolling Obsidian Bramble-Beetles (Stomp or Dash-Smack to defeat!)
            static constexpr std::array<std::pair<float, float>, 3u> kBeetles {{ { 7.6f, 1.4f }, { 15.8f, 2.4f }, { 34.6f, 2.0f } }};
            for (uint8_t Bi = 0u; Bi < 3u; ++Bi)
            {
                const uint8_t Bit = static_cast<uint8_t>(1u << Bi);
                if ((InOutConfiguration.ArcadeLuminaBeetleMask & Bit) != 0u) continue;
                const float Bx = kBeetles[Bi].first + std::sin(InOutConfiguration.ArcadeLuminaAnimPhase * 0.45f + Bi * 2.1f) * 1.4f;
                const float Bz = kBeetles[Bi].second + 0.45f;
                if (std::hypot(LocalX - Bx, (InOutConfiguration.ArcadeLuminaPlayerZ + 0.65f) - Bz) < 1.25f)
                {
                    if (InOutConfiguration.ArcadeLuminaDashSec > 0.0f || InOutConfiguration.ArcadeLuminaVelZ < -1.5f)
                    {
                        InOutConfiguration.ArcadeLuminaBeetleMask  |= Bit;
                        InOutConfiguration.ArcadeLuminaVelZ         = std::max(InOutConfiguration.ArcadeLuminaVelZ, 10.5f);
                        InOutConfiguration.ArcadeNearMissFlashSec   = 0.80f;
                        InOutConfiguration.ArcadeComboMultiplier    = std::min<uint8_t>(8u, static_cast<uint8_t>(InOutConfiguration.ArcadeComboMultiplier + 1u));
                        InOutConfiguration.ArcadeComboTimerSec      = 4.8f;
                        InOutConfiguration.ArcadeScorePoints       += 300u * InOutConfiguration.ArcadeComboMultiplier;
                    }
                    else if (InOutConfiguration.ArcadeHitCooldownSec <= 0.0f)
                    {
                        InOutConfiguration.ArcadeHitCooldownSec  = 1.15f;
                        InOutConfiguration.ArcadeComboMultiplier = 1u;
                        if (InOutConfiguration.ArcadeShieldCount > 0u) --InOutConfiguration.ArcadeShieldCount;
                        if (InOutConfiguration.ArcadeShieldCount == 0u) InOutConfiguration.ArcadeRoundOver = true;
                    }
                }
            }

            // Chasm recovery bubble bounce (classic Rayman friendly bounce-back if falling below -2.5m)
            if (InOutConfiguration.ArcadeLuminaPlayerZ < -2.6f)
            {
                InOutConfiguration.ArcadeLuminaPlayerZ = 4.6f;
                InOutConfiguration.ArcadeLuminaVelZ    = 2.0f;
                InOutConfiguration.ArcadeLuminaGliding = true;
                if (InOutConfiguration.ArcadeHitCooldownSec <= 0.0f)
                {
                    InOutConfiguration.ArcadeHitCooldownSec  = 1.2f;
                    InOutConfiguration.ArcadeComboMultiplier = 1u;
                    if (InOutConfiguration.ArcadeShieldCount > 0u) --InOutConfiguration.ArcadeShieldCount;
                    if (InOutConfiguration.ArcadeShieldCount == 0u) InOutConfiguration.ArcadeRoundOver = true;
                }
            }
            InOutConfiguration.ArcadeBestPoints = std::max(InOutConfiguration.ArcadeBestPoints, InOutConfiguration.ArcadeScorePoints);
        }
        else if (InOutConfiguration.ArcadeSelectedGame == ArcadeGameSelection::HyperWarpTube)
        {
            // Game 4: HYPER WARP TUBE — 3D Octagonal Neon Tunnel Reflex Runner!
            if (InOutConfiguration.ArcadeWarpPhaseSec > 0.0f)
                InOutConfiguration.ArcadeWarpPhaseSec = std::max(0.0f, InOutConfiguration.ArcadeWarpPhaseSec - Dt);

            const float TargetVel = static_cast<float>(InOutConfiguration.ArcadePlayerLane - 1) * 2.8f;
            InOutConfiguration.ArcadeWarpVelRad   += (TargetVel - InOutConfiguration.ArcadeWarpVelRad) * std::min(1.0f, Dt * 9.0f);
            InOutConfiguration.ArcadeWarpAngleRad += InOutConfiguration.ArcadeWarpVelRad * Dt;
            const float WarpSpd = (InOutConfiguration.ArcadeWarpPhaseSec > 0.0f) ? 38.0f : 23.0f;
            InOutConfiguration.ArcadeWarpDepth    += WarpSpd * Dt;
            InOutConfiguration.ArcadeScorePoints  += static_cast<uint32_t>(Dt * WarpSpd * 3.5f * InOutConfiguration.ArcadeComboMultiplier);

            const float Pi2 = 6.2831853f;
            float NormAng = std::fmod(InOutConfiguration.ArcadeWarpAngleRad, Pi2);
            if (NormAng < 0.0f) NormAng += Pi2;
            const uint8_t PlayerSector = static_cast<uint8_t>(std::floor((NormAng / Pi2) * 8.0f)) % 8u;

            for (size_t Ri = 0u; Ri < 4u; ++Ri)
            {
                InOutConfiguration.ArcadeWarpRingZ[Ri] -= WarpSpd * Dt;
                if (InOutConfiguration.ArcadeWarpRingZ[Ri] < 0.5f)
                {
                    const uint8_t Gap = InOutConfiguration.ArcadeWarpGapSector[Ri] % 8u;
                    const uint8_t Gap2 = static_cast<uint8_t>((Gap + 1u) % 8u);
                    const bool Safe = (PlayerSector == Gap || PlayerSector == Gap2 || InOutConfiguration.ArcadeWarpPhaseSec > 0.0f);
                    if (Safe)
                    {
                        InOutConfiguration.ArcadeComboMultiplier  = std::min<uint8_t>(8u, static_cast<uint8_t>(InOutConfiguration.ArcadeComboMultiplier + 1u));
                        InOutConfiguration.ArcadeComboTimerSec    = 4.0f;
                        InOutConfiguration.ArcadeNearMissFlashSec = 0.55f;
                        InOutConfiguration.ArcadeScorePoints     += 200u * InOutConfiguration.ArcadeComboMultiplier;
                    }
                    else if (InOutConfiguration.ArcadeHitCooldownSec <= 0.0f)
                    {
                        InOutConfiguration.ArcadeHitCooldownSec  = 0.90f;
                        InOutConfiguration.ArcadeComboMultiplier = 1u;
                        if (InOutConfiguration.ArcadeShieldCount > 0u) --InOutConfiguration.ArcadeShieldCount;
                        if (InOutConfiguration.ArcadeShieldCount == 0u) InOutConfiguration.ArcadeRoundOver = true;
                    }
                    InOutConfiguration.ArcadeWarpRingZ[Ri]      += 48.0f;
                    InOutConfiguration.ArcadeSpawnSeed           = InOutConfiguration.ArcadeSpawnSeed * 1664525u + 1013904223u;
                    InOutConfiguration.ArcadeWarpGapSector[Ri]   = static_cast<uint8_t>((InOutConfiguration.ArcadeSpawnSeed >> 16u) % 8u);
                }
            }
            InOutConfiguration.ArcadeBestPoints = std::max(InOutConfiguration.ArcadeBestPoints, InOutConfiguration.ArcadeScorePoints);
        }
        else
        {
            // Game 5: ORBIT PRISM BREAKER — 3D Isometric Neon Crystal Brick Breaker!
            const float TargetPadX = static_cast<float>(InOutConfiguration.ArcadePlayerLane - 1) * 3.8f;
            InOutConfiguration.ArcadePrismPaddleX += (TargetPadX - InOutConfiguration.ArcadePrismPaddleX) * std::min(1.0f, Dt * 11.0f);
            InOutConfiguration.ArcadePrismPaddleX  = std::clamp(InOutConfiguration.ArcadePrismPaddleX, -5.2f, 5.2f);

            const float SpdMul = (InOutConfiguration.ArcadeBoostRemainingSec > 0.0f) ? 1.35f : 1.0f;
            InOutConfiguration.ArcadePrismBallX += InOutConfiguration.ArcadePrismBallVx * SpdMul * Dt;
            InOutConfiguration.ArcadePrismBallY += InOutConfiguration.ArcadePrismBallVy * SpdMul * Dt;

            if (InOutConfiguration.ArcadePrismBallX < -6.2f) { InOutConfiguration.ArcadePrismBallX = -6.2f; InOutConfiguration.ArcadePrismBallVx =  std::fabs(InOutConfiguration.ArcadePrismBallVx); }
            if (InOutConfiguration.ArcadePrismBallX >  6.2f) { InOutConfiguration.ArcadePrismBallX =  6.2f; InOutConfiguration.ArcadePrismBallVx = -std::fabs(InOutConfiguration.ArcadePrismBallVx); }
            if (InOutConfiguration.ArcadePrismBallY >  6.4f) { InOutConfiguration.ArcadePrismBallY =  6.4f; InOutConfiguration.ArcadePrismBallVy = -std::fabs(InOutConfiguration.ArcadePrismBallVy); }

            // Paddle bounce at Y = -5.2
            if (InOutConfiguration.ArcadePrismBallY < -4.9f && InOutConfiguration.ArcadePrismBallY > -5.7f && InOutConfiguration.ArcadePrismBallVy < 0.0f)
            {
                const float Offset = InOutConfiguration.ArcadePrismBallX - InOutConfiguration.ArcadePrismPaddleX;
                if (std::fabs(Offset) < 2.25f)
                {
                    InOutConfiguration.ArcadePrismBallY  = -4.9f;
                    InOutConfiguration.ArcadePrismBallVy =  std::fabs(InOutConfiguration.ArcadePrismBallVy);
                    InOutConfiguration.ArcadePrismBallVx =  std::clamp(Offset * 3.1f, -7.2f, 7.2f);
                }
            }

            // 24 Destructible 3D Crystal Prism Blocks (4 rows x 6 cols)
            for (uint32_t Rw = 0u; Rw < 4u; ++Rw)
            {
                for (uint32_t Cl = 0u; Cl < 6u; ++Cl)
                {
                    const uint32_t Bit = 1u << (Rw * 6u + Cl);
                    if ((InOutConfiguration.ArcadePrismBrickMask & Bit) == 0u) continue;
                    const float Bx = -5.0f + static_cast<float>(Cl) * 2.0f;
                    const float By =  1.4f + static_cast<float>(Rw) * 1.25f;
                    if (std::fabs(InOutConfiguration.ArcadePrismBallX - Bx) < 1.05f && std::fabs(InOutConfiguration.ArcadePrismBallY - By) < 0.68f)
                    {
                        InOutConfiguration.ArcadePrismBrickMask   &= ~Bit;
                        InOutConfiguration.ArcadePrismBallVy       = -InOutConfiguration.ArcadePrismBallVy;
                        InOutConfiguration.ArcadeComboMultiplier   = std::min<uint8_t>(8u, static_cast<uint8_t>(InOutConfiguration.ArcadeComboMultiplier + 1u));
                        InOutConfiguration.ArcadeComboTimerSec     = 4.5f;
                        InOutConfiguration.ArcadeNearMissFlashSec  = 0.45f;
                        InOutConfiguration.ArcadeScorePoints      += 150u * InOutConfiguration.ArcadeComboMultiplier;
                    }
                }
            }
            if (InOutConfiguration.ArcadePrismBrickMask == 0u)
            {
                InOutConfiguration.ArcadePrismBrickMask = 0x00FFFFFFu;
                InOutConfiguration.ArcadeScorePoints   += 1000u;
            }
            if (InOutConfiguration.ArcadePrismBallY < -6.6f)
            {
                InOutConfiguration.ArcadePrismBallX  = InOutConfiguration.ArcadePrismPaddleX;
                InOutConfiguration.ArcadePrismBallY  = -3.8f;
                InOutConfiguration.ArcadePrismBallVy = 6.8f;
                InOutConfiguration.ArcadeComboMultiplier = 1u;
                if (InOutConfiguration.ArcadeShieldCount > 0u) --InOutConfiguration.ArcadeShieldCount;
                if (InOutConfiguration.ArcadeShieldCount == 0u) InOutConfiguration.ArcadeRoundOver = true;
            }
            InOutConfiguration.ArcadeBestPoints = std::max(InOutConfiguration.ArcadeBestPoints, InOutConfiguration.ArcadeScorePoints);
        }
    }
}

namespace
{

//------------------------------------------------------------------------------------------------------------------------
//                                     LOCAL COMPOSITION HELPERS (GRAPHITE WIDGET LAYER)
//------------------------------------------------------------------------------------------------------------------------

void AppendLocalPanel(
    InstrumentPrimitiveBuffer& OutBuffer,
    float                      CenterX,
    float                      CenterY,
    float                      WidthPx,
    float                      HeightPx,
    float                      CornerRadiusPx,
    RgbaColor                  FillTint,
    RgbaColor                  BorderTint,
    float                      OutlineWidthPx = 1.0f)
{
    PanelBoxParameters Panel {};
    Panel.CenterX           = CenterX;
    Panel.CenterY           = CenterY;
    Panel.WidthPx           = WidthPx;
    Panel.HeightPx          = HeightPx;
    Panel.CornerRadiusPx    = CornerRadiusPx;
    Panel.BorderThicknessPx = OutlineWidthPx;
    Panel.PrimaryColor      = FillTint;
    Panel.SecondaryColor    = BorderTint;
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Panel);
}

void AppendLocalText(
    InstrumentPrimitiveBuffer&     OutBuffer,
    const ProceduralTypefaceSheet& Typeface,
    float                          OriginX,
    float                          CenterY,
    float                          CapHeightPx,
    std::string_view               Text,
    RgbaColor                      InkTint,
    TextHorizontalAlign            Alignment = TextHorizontalAlign::Left,
    float                          LetterSpacing = 0.04f)
{
    ModularGaugeComponents::AppendCharacterRun(
        OutBuffer, Typeface, Text, OriginX, CenterY, CapHeightPx, InkTint, Alignment, LetterSpacing);
}

void AppendLocalSettingRow(
    InstrumentPrimitiveBuffer&     OutBuffer,
    std::vector<TouchHitRegion>&   OutHitRegions,
    const ProceduralTypefaceSheet& Typeface,
    const FrontierThemeScheme&     Theme,
    float                          CenterX,
    float                          CenterY,
    float                          WidthPx,
    std::string_view               TitleText,
    std::string_view               DetailText,
    HmiTouchCommand                Command,
    bool                           SwitchEngaged,
    bool                           SwitchPresent,
    HmiTouchCommand                SwitchCommand,
    RgbaColor                      AccentTint)
{
    AppendLocalPanel(
        OutBuffer, CenterX, CenterY, WidthPx, 58.0f, 14.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.10f, 0.105f, 0.122f, 0.96f },
        Theme.BorderHairline);
    GraphicalInterfaceWidgets::RegisterInteractiveZone(
        &OutHitRegions, Command, CenterX - WidthPx * 0.16f, CenterY, WidthPx * 0.62f, 58.0f);
    AppendLocalText(OutBuffer, Typeface, CenterX - WidthPx * 0.5f + 18.0f, CenterY - 9.0f, 12.0f, TitleText, Theme.TextPrimary);
    if (!DetailText.empty())
    {
        AppendLocalText(OutBuffer, Typeface, CenterX - WidthPx * 0.5f + 18.0f, CenterY + 12.0f, 9.4f, DetailText, Theme.TextMuted);
    }
    if (SwitchPresent)
    {
        GraphicalInterfaceWidgets::AppendSwitchControl(
            OutBuffer, &OutHitRegions, Theme, SwitchCommand, CenterX + WidthPx * 0.5f - 34.0f, CenterY, SwitchEngaged, false);
    }
    else
    {
        AppendLocalText(OutBuffer, Typeface, CenterX + WidthPx * 0.5f - 16.0f, CenterY, 12.0f, DetailText, AccentTint, TextHorizontalAlign::Right);
    }
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                            SURFACE CANVAS & PAGE DISPATCH
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeSurface(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const VehicleInstrumentReading&    Reading,
    const HmiInteractiveConfiguration& Configuration)
{
    OutBuffer.ResetEntries();
    HitRegions_.clear();

    LastWidthPx_  = OutBuffer.QueryWidthPx();
    LastHeightPx_ = OutBuffer.QueryHeightPx();
    const float WidthPx  = static_cast<float>(LastWidthPx_);
    const float HeightPx = static_cast<float>(LastHeightPx_);
    const float DeltaSeconds = std::clamp(Reading.DeltaSeconds, 0.0f, 0.1f);

    AdvanceWaveformSamples(Reading);
    PageSlideMotion_.AdvanceMotion(0.0f, 20.0f, 0.88f, DeltaSeconds);
    ArcadeLaneMotion_.AdvanceMotion(static_cast<float>(Configuration.ArcadePlayerLane), 22.0f, 0.86f, DeltaSeconds);

    const FrontierThemeScheme Theme = GraphicalInterfaceWidgets::QueryThemeScheme(
        Configuration.FrontierThemeMode, Configuration.NightAmberTintActive);

    // Full-bleed backdrop plate
    AppendLocalPanel(OutBuffer, WidthPx * 0.5f, HeightPx * 0.5f, WidthPx, HeightPx, 0.0f, Theme.BackdropTint, Theme.BackdropTint, 0.0f);

    switch (Configuration.ActivePage)
    {
        case HmiPageCategory::RouteNavigation:
            EncodeConnectPortalPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::VehicleDynamics:
            EncodeTuneBenchPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::CabinClimate:
            EncodeLightingBenchPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::CameraTelemetry:
            EncodeTelemetryDashboardPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::MediaAcoustics:
            EncodeTeamRadioPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::AppLauncherHome:
            EncodeHomeLauncherPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::VehicleCustomizerApp:
            EncodePaintBenchPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::EditorialFeedApp:
            EncodeExchangeConverterPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::ApplicationMarketApp:
            EncodeMarketplacePage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::ArcadeRacerApp:
            EncodeArcadeRacerPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::AppearanceThemeApp:
            EncodeSettingsPreferencesPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::TelemetryStorageApp:
            EncodeGalleryViewerPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::RecentAppsOverview:
            EncodeRecentOverviewPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::MessagingChatApp:
            EncodeMessagesThreadPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::CockpitClusterApp:
            EncodeCockpitClusterPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::EnergyPowertrainApp:
            EncodeEnergyPowertrainPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        case HmiPageCategory::WalletFinanceApp:
            EncodeWalletFinancePage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
        default:
            EncodeHomeLauncherPage(OutBuffer, Typeface, Theme, Reading, Configuration);
            break;
    }

    // Heads-up notification banner (dismissed through its own zone)
    if (Configuration.WelcomeBannerVisible && !Configuration.LockOverlayEngaged && !Configuration.DoNotDisturbActive)
    {
        GraphicalInterfaceWidgets::AppendHeadsUpBanner(
            OutBuffer, HitRegions_, Typeface, Theme, WidthPx * 0.5f, 74.0f,
            FrontierAppIconKind::Energy, "FrontierOS", "Graphite 3.7.2 is ready",
            "Night amber tint and new launcher applied", HmiTouchCommand::DismissHeadsUpBanner);
    }

    // Status ribbon + navigation dock register AFTER page content so the reverse scan favors them
    GraphicalInterfaceWidgets::AppendStatusRibbon(
        OutBuffer, HitRegions_, Typeface, Theme, WidthPx,
        "10:24", "Graphite 3.7.2",
        static_cast<uint32_t>(std::lround(std::clamp(Reading.FuelFraction01, 0.0f, 1.0f) * 100.0f)),
        Configuration.CloudSyncEnabled || Configuration.OnlineServerSelection != 0u,
        Configuration.ControlShadeVisible || Configuration.ActivePage != HmiPageCategory::AppLauncherHome);

    GraphicalInterfaceWidgets::AppendNavigationDock(
        OutBuffer, HitRegions_, Typeface, Theme, WidthPx, HeightPx,
        Configuration.LauncherAllAppsOpen,
        Configuration.ActivePage == HmiPageCategory::RecentAppsOverview,
        Configuration.PushToTalkTransmitting,
        Configuration.MasterVolumePercent,
        Configuration.HoveredCommand);

    // Transient overlays sit above every page zone
    if (Configuration.ControlShadeVisible && !Configuration.LockOverlayEngaged)
    {
        EncodeControlShadeOverlay(OutBuffer, Typeface, Theme, Reading, Configuration);
    }
    if (Configuration.LockOverlayEngaged)
    {
        EncodeLockScreenOverlay(OutBuffer, Typeface, Theme, Reading, Configuration);
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                              1. ANDROID HOME + ALL-APPS DRAWER (FAVORITES ROW)
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeHomeLauncherPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    Reading,
    const HmiInteractiveConfiguration& Configuration)
{
    const RgbaColor Accent = GraphicalInterfaceWidgets::QueryAmbientAccentTint(Configuration.CabinAmbientColorIndex);

    if (Configuration.LauncherAllAppsOpen)
    {
        // --- SCREEN B: UNCLUTTERED FULL-SCREEN ALL-APPS DRAWER, 7x2 CIRCULAR GRID ---
        AppendLocalText(OutBuffer, Typeface, 640.0f, 56.0f, 15.0f, "All Applications", Theme.TextPrimary, TextHorizontalAlign::Center, 0.10f);

        // Search field capsule -> Marketplace search
        GraphicalInterfaceWidgets::RegisterInteractiveZone(
            &HitRegions_, HmiTouchCommand::LaunchApplicationMarket, 640.0f, 84.0f, 440.0f, 44.0f);
        AppendLocalPanel(
            OutBuffer, 640.0f, 84.0f, 440.0f, 44.0f, 22.0f,
            Theme.LightAppearance ? RgbaColor{ 0.93f, 0.94f, 0.96f, 1.0f } : RgbaColor{ 0.075f, 0.080f, 0.094f, 1.0f },
            Theme.BorderHairline);
        AppendLocalText(OutBuffer, Typeface, 640.0f, 84.0f, 11.0f, "Search applications", Theme.TextMuted, TextHorizontalAlign::Center, 0.04f);

        for (std::size_t Idx = 0u; Idx < kDrawerApplications.size(); ++Idx)
        {
            const std::size_t Col = Idx % 7u;
            const std::size_t Row = Idx / 7u;
            const float IconCx = 140.0f + static_cast<float>(Col) * 176.0f;
            const float IconCy = 236.0f + static_cast<float>(Row) * 200.0f;

            // Wide manual zone (>=140 px) so caption rows stay comfortably tappable
            GraphicalInterfaceWidgets::RegisterInteractiveZone(
                &HitRegions_, kDrawerApplications[Idx].LaunchCommand, IconCx, IconCy + 10.0f, 140.0f, 130.0f);

            CircularIconDescriptor Icon {};
            Icon.CenterX    = IconCx;
            Icon.CenterY    = IconCy;
            Icon.DiameterPx = 84.0f;
            Icon.IconKind   = kDrawerApplications[Idx].IconKind;
            Icon.CaptionText = kDrawerApplications[Idx].Caption;
            Icon.HoveredFocus = (Configuration.HoveredCommand == kDrawerApplications[Idx].LaunchCommand);
            GraphicalInterfaceWidgets::AppendCircularAppIcon(
                OutBuffer, nullptr, Typeface, Theme, kDrawerApplications[Idx].LaunchCommand, Icon);
        }

        // Interactive page indicator dots above the navigation dock
        GraphicalInterfaceWidgets::RegisterInteractiveZone(
            &HitRegions_, HmiTouchCommand::OpenAndroidHomeScreen, 624.0f, 616.0f, 32.0f, 24.0f);
        GraphicalInterfaceWidgets::RegisterInteractiveZone(
            &HitRegions_, HmiTouchCommand::OpenAllAppsDrawer, 656.0f, 616.0f, 32.0f, 24.0f);
        AppendLocalPanel(OutBuffer, 626.0f, 616.0f, 7.0f, 7.0f, 3.5f, { 0.52f, 0.62f, 0.78f, 0.72f }, { 0.52f, 0.62f, 0.78f, 0.72f });
        AppendLocalPanel(OutBuffer, 650.0f, 616.0f, 22.0f, 6.0f, 3.0f, { 0.94f, 0.97f, 1.00f, 0.96f }, { 0.94f, 0.97f, 1.00f, 0.96f });
        return;
    }

    // --- SCREEN A: OBSIDIAN HOME WITH 3D CONTROLVEHICLE CENTERPIECE ---
    if (Configuration.CarHomeWallpaperActive)
    {
        PanelBoxParameters Wallpaper {};
        Wallpaper.CenterX        = 640.0f;
        Wallpaper.CenterY        = 268.0f;
        Wallpaper.WidthPx        = 1280.0f;
        Wallpaper.HeightPx       = 464.0f;
        Wallpaper.CornerRadiusPx = 0.0f;
        Wallpaper.Gradient       = BoxGradientDirection::VerticalLinear;
        Wallpaper.PrimaryColor   = { 0.075f, 0.105f, 0.180f, 1.0f };
        Wallpaper.SecondaryColor = { 0.165f, 0.120f, 0.230f, 1.0f };
        ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Wallpaper);
    }

    ModularGaugeComponents::AppendStudioMeshViewport(
        OutBuffer, 640.0f, 294.0f, 1040.0f, 412.0f, 0.0f, true, 0.0f);

    // Top-left clock + barometric/elevation telemetry line
    AppendLocalText(OutBuffer, Typeface, 46.0f, 74.0f, 34.0f, "10:24", { 0.96f, 0.97f, 0.99f, 1.0f }, TextHorizontalAlign::Left, 0.04f);
    AppendLocalText(
        OutBuffer, Typeface, 48.0f, 104.0f, 10.2f, "Mon, Nov 30  |  97.5 kPa  |  36.4 M",
        { 0.58f, 0.60f, 0.66f, 0.90f }, TextHorizontalAlign::Left, 0.04f);

    // Top-right 2x2 Tyre TPMS & thermal telemetry plate (tap -> Tune bench)
    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::SelectPageDynamics, 1114.0f, 146.0f, 282.0f, 180.0f);
    AppendLocalPanel(
        OutBuffer, 1114.0f, 146.0f, 282.0f, 180.0f, 18.0f,
        { 0.070f, 0.082f, 0.105f, 0.86f }, { 0.30f, 0.36f, 0.46f, 0.35f });
    AppendLocalText(OutBuffer, Typeface, 1000.0f, 84.0f, 11.5f, "Tyre TPMS", { 0.86f, 0.90f, 0.96f, 0.96f }, TextHorizontalAlign::Left, 0.08f);
    AppendLocalText(OutBuffer, Typeface, 1244.0f, 84.0f, 10.0f, "AWD", Theme.AccentSecondary, TextHorizontalAlign::Right, 0.10f);
    static constexpr std::array<const char*, 4u> kTpmsTags {{ "FL  2.4 bar", "FR  2.4 bar", "RL  2.3 bar", "RR  2.5 bar" }};
    static constexpr std::array<float, 4u> kTpmsCx {{ 1058.0f, 1170.0f, 1058.0f, 1170.0f }};
    static constexpr std::array<float, 4u> kTpmsCy {{ 128.0f, 128.0f, 176.0f, 176.0f }};
    for (std::size_t Wheel = 0u; Wheel < 4u; ++Wheel)
    {
        AppendLocalPanel(
            OutBuffer, kTpmsCx[Wheel], kTpmsCy[Wheel], 96.0f, 40.0f, 10.0f,
            { 0.055f, 0.062f, 0.080f, 0.92f }, { 0.24f, 0.30f, 0.40f, 0.30f });
        AppendLocalText(OutBuffer, Typeface, kTpmsCx[Wheel], kTpmsCy[Wheel] - 7.0f, 10.5f, kTpmsTags[Wheel], { 0.82f, 0.88f, 0.95f, 0.95f }, TextHorizontalAlign::Center, 0.04f);
        AppendLocalText(OutBuffer, Typeface, kTpmsCx[Wheel], kTpmsCy[Wheel] + 9.0f, 8.6f, "36 C  |  OK", Theme.PositiveTint, TextHorizontalAlign::Center, 0.04f);
    }

    // Minimal obsidian quick pills below the 3D ControlVehicle viewport
    static constexpr std::array<const char*, 4u> kBeamShort {{
        "Lights: Off", "Lights: Low", "Lights: Matrix", "Lights: Laser"
    }};
    CapsuleButtonDescriptor LightPill {};
    LightPill.CenterX      = 190.0f;
    LightPill.CenterY      = 498.0f;
    LightPill.WidthPx      = 136.0f;
    LightPill.HeightPx     = 30.0f;
    LightPill.LabelText    = kBeamShort[static_cast<std::size_t>(Configuration.HeadlampMode) % 4u];
    LightPill.VisualStyle  = (Configuration.HeadlampMode != ExteriorHeadlampMode::Off)
        ? CapsuleVisualStyle::TintedAccent : CapsuleVisualStyle::SubtleOutline;
    LightPill.HoveredFocus = (Configuration.HoveredCommand == HmiTouchCommand::CycleHeadlampMode);
    LightPill.AccentTint   = Accent;
    LightPill.CapHeightPx  = 10.0f;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::CycleHeadlampMode, LightPill);

    CapsuleButtonDescriptor ChassisPill {};
    ChassisPill.CenterX      = 336.0f;
    ChassisPill.CenterY      = 498.0f;
    ChassisPill.WidthPx      = 136.0f;
    ChassisPill.HeightPx     = 30.0f;
    ChassisPill.LabelText    = "3D Wireframe";
    ChassisPill.VisualStyle  = CapsuleVisualStyle::SubtleOutline;
    ChassisPill.HoveredFocus = (Configuration.HoveredCommand == HmiTouchCommand::SelectPageDynamics);
    ChassisPill.AccentTint   = Accent;
    ChassisPill.CapHeightPx  = 10.0f;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::SelectPageDynamics, ChassisPill);

    char StageCaption[64] {};
    if (Reading.SpeedKph < 0.5f && Reading.ActiveGear == 0)
    {
        std::snprintf(StageCaption, sizeof(StageCaption), "ControlVehicle GT  |  Neutral  |  Drag 360 deg");
    }
    else
    {
        std::snprintf(
            StageCaption, sizeof(StageCaption), "ControlVehicle GT  |  %d km/h  |  %d rpm",
            static_cast<int>(std::lround(Reading.SpeedKph)),
            static_cast<int>(std::lround(Reading.EngineRpm)));
    }
    AppendLocalText(OutBuffer, Typeface, 640.0f, 498.0f, 10.0f, StageCaption, { 0.58f, 0.60f, 0.66f, 0.88f }, TextHorizontalAlign::Center, 0.04f);

    char ClimateMiniLabel[48] {};
    std::snprintf(
        ClimateMiniLabel, sizeof(ClimateMiniLabel), "Thermal  |  %.1f / %.1f C",
        Configuration.DriverTempCelsius,
        Configuration.PassengerTempCelsius);

    CapsuleButtonDescriptor ClimatePill {};
    ClimatePill.CenterX      = 1056.0f;
    ClimatePill.CenterY      = 498.0f;
    ClimatePill.WidthPx      = 196.0f;
    ClimatePill.HeightPx     = 30.0f;
    ClimatePill.LabelText    = ClimateMiniLabel;
    ClimatePill.VisualStyle  = CapsuleVisualStyle::SubtleOutline;
    ClimatePill.HoveredFocus = (Configuration.HoveredCommand == HmiTouchCommand::SelectPageClimate);
    ClimatePill.AccentTint   = Accent;
    ClimatePill.CapHeightPx  = 9.8f;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::SelectPageClimate, ClimatePill);

    // Interactive Home / All-Apps page indicator dots (y = 538)
    GraphicalInterfaceWidgets::RegisterInteractiveZone(
        &HitRegions_, HmiTouchCommand::OpenAndroidHomeScreen, 624.0f, 538.0f, 32.0f, 24.0f);
    GraphicalInterfaceWidgets::RegisterInteractiveZone(
        &HitRegions_, HmiTouchCommand::OpenAllAppsDrawer, 656.0f, 538.0f, 32.0f, 24.0f);
    AppendLocalPanel(OutBuffer, 628.0f, 538.0f, 22.0f, 6.0f, 3.0f, { 0.94f, 0.97f, 1.00f, 0.96f }, { 0.94f, 0.97f, 1.00f, 0.96f });
    AppendLocalPanel(OutBuffer, 652.0f, 538.0f, 7.0f, 7.0f, 3.5f, { 0.52f, 0.62f, 0.78f, 0.72f }, { 0.52f, 0.62f, 0.78f, 0.72f });

    // Frosted favorites tray (5 favorite apps + 9-dot All-Apps launcher button)
    PanelBoxParameters DockTray {};
    DockTray.CenterX        = 640.0f;
    DockTray.CenterY        = 602.0f;
    DockTray.WidthPx        = 616.0f;
    DockTray.HeightPx       = 84.0f;
    DockTray.CornerRadiusPx = 30.0f;
    DockTray.BorderThicknessPx = 1.0f;
    DockTray.Gradient       = BoxGradientDirection::VerticalLinear;
    DockTray.PrimaryColor   = { 0.092f, 0.114f, 0.168f, 0.78f };
    DockTray.SecondaryColor = { 0.064f, 0.080f, 0.124f, 0.86f };
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, DockTray);

    struct DockEntry
    {
        FrontierAppIconKind IconKind;
        HmiTouchCommand     Command;
        float               CenterX;
        bool                Notify;
    };
    static constexpr std::array<DockEntry, 6u> kDockEntries {{
        { FrontierAppIconKind::Connect,     HmiTouchCommand::SelectPageNavigation,    392.0f, false },
        { FrontierAppIconKind::Tune,        HmiTouchCommand::SelectPageDynamics,      482.0f, false },
        { FrontierAppIconKind::Paint,       HmiTouchCommand::LaunchCarCustomizerApp,  572.0f, false },
        { FrontierAppIconKind::Messages,    HmiTouchCommand::LaunchMessagingApp,      662.0f, true  },
        { FrontierAppIconKind::Telemetry,   HmiTouchCommand::SelectPageCamera,        752.0f, false },
        { FrontierAppIconKind::Marketplace, HmiTouchCommand::OpenAllAppsDrawer,       876.0f, false },
    }};

    // Subtle dock divider before the All-Apps drawer button
    ModularGaugeComponents::AppendOrientedBar(
        OutBuffer, 816.0f, 578.0f, 816.0f, 626.0f, 1.0f, { 0.42f, 0.52f, 0.68f, 0.36f }, 0.0f);

    for (const DockEntry& Entry : kDockEntries)
    {
        CircularIconDescriptor DockIcon {};
        DockIcon.CenterX       = Entry.CenterX;
        DockIcon.CenterY       = 602.0f;
        DockIcon.DiameterPx    = 58.0f;
        DockIcon.IconKind      = Entry.IconKind;
        DockIcon.HoveredFocus  = (Configuration.HoveredCommand == Entry.Command);
        DockIcon.UpdateDotActive = Entry.Notify;
        GraphicalInterfaceWidgets::AppendCircularAppIcon(
            OutBuffer, &HitRegions_, Typeface, Theme, Entry.Command, DockIcon);
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                              2. CONTROL CENTRE PULL-DOWN SHADE OVERLAY
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeControlShadeOverlay(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    /*Reading*/,
    const HmiInteractiveConfiguration& Configuration)
{
    const RgbaColor Accent = GraphicalInterfaceWidgets::QueryAmbientAccentTint(Configuration.CabinAmbientColorIndex);

    // Full-surface dismiss layer (registered first so every panel control wins the reverse scan)
    GraphicalInterfaceWidgets::RegisterInteractiveZone(
        &HitRegions_, HmiTouchCommand::ToggleControlShade, 640.0f, 360.0f, 1280.0f, 720.0f);
    AppendLocalPanel(OutBuffer, 640.0f, 360.0f, 1280.0f, 720.0f, 0.0f, { 0.0f, 0.0f, 0.0f, 0.55f }, { 0.0f, 0.0f, 0.0f, 0.0f }, 0.0f);

    AppendLocalPanel(
        OutBuffer, 640.0f, 300.0f, 1160.0f, 470.0f, 34.0f,
        Theme.LightAppearance ? RgbaColor{ 0.97f, 0.975f, 0.985f, 0.985f } : RgbaColor{ 0.075f, 0.080f, 0.095f, 0.985f },
        Theme.BorderHairline);

    AppendLocalText(OutBuffer, Typeface, 100.0f, 108.0f, 17.0f, "Control Centre", Theme.TextPrimary, TextHorizontalAlign::Left, 0.08f);
    AppendLocalText(OutBuffer, Typeface, 100.0f, 134.0f, 10.0f, "Graphite 3.7.2  |  Live vehicle link", Theme.TextMuted, TextHorizontalAlign::Left, 0.04f);

    CapsuleButtonDescriptor ClosePill {};
    ClosePill.CenterX      = 1120.0f;
    ClosePill.CenterY      = 114.0f;
    ClosePill.WidthPx      = 120.0f;
    ClosePill.HeightPx     = 36.0f;
    ClosePill.LabelText    = "Close";
    ClosePill.VisualStyle  = CapsuleVisualStyle::SubtleOutline;
    ClosePill.HoveredFocus = (Configuration.HoveredCommand == HmiTouchCommand::ToggleControlShade);
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::ToggleControlShade, ClosePill);

    struct ShadeToggle
    {
        float           CenterX;
        float           CenterY;
        const char*     Title;
        const char*     Detail;
        HmiTouchCommand Command;
        bool            Engaged;
    };
    const std::array<ShadeToggle, 8u> kShadeToggles {{
        { 240.0f, 196.0f, "Night Amber",    "Glare reduction",  HmiTouchCommand::ToggleDaytimeSignature, Configuration.NightAmberTintActive },
        { 520.0f, 196.0f, "Windshield HUD", "Speed projected",  HmiTouchCommand::ToggleWindshieldHud,   Configuration.WindshieldHudEnabled },
        { 800.0f, 196.0f, "Media Mute",     "All outputs",      HmiTouchCommand::ToggleMediaMute,       Configuration.MediaMuted },
        { 1080.0f,196.0f, "Shuffle",        "Queue order",      HmiTouchCommand::ToggleMediaShuffle,    Configuration.MediaShuffleEnabled },
        { 240.0f, 272.0f, "Repeat",         "Loop current",     HmiTouchCommand::ToggleMediaRepeat,     Configuration.MediaRepeatEnabled },
        { 520.0f, 272.0f, "Welcome Carpet", "Arrival glow",     HmiTouchCommand::ToggleWelcomeCarpet,   Configuration.WelcomeLightCarpetActive },
        { 800.0f, 272.0f, "Seat Heat L",    "Level cycle",      HmiTouchCommand::ToggleSeatHeatLeft,    Configuration.LeftSeatHeatLevel > 0u },
        { 1080.0f,272.0f, "Seat Heat R",    "Level cycle",      HmiTouchCommand::ToggleSeatHeatRight,   Configuration.RightSeatHeatLevel > 0u },
    }};
    for (const ShadeToggle& Toggle : kShadeToggles)
    {
        AppendLocalSettingRow(
            OutBuffer, HitRegions_, Typeface, Theme,
            Toggle.CenterX, Toggle.CenterY, 260.0f,
            Toggle.Title, Toggle.Detail, Toggle.Command,
            Toggle.Engaged, true, Toggle.Command, Accent);
    }

    // Theme quick picker: Graphite / Black OLED / Light Day
    AppendLocalText(OutBuffer, Typeface, 100.0f, 336.0f, 11.0f, "Theme", Theme.TextSecondary, TextHorizontalAlign::Left, 0.08f);
    static constexpr std::array<SegmentedOptionEntry, 3u> kThemeOptions {{
        { "Graphite", HmiTouchCommand::SelectAmbientSwatch0 },
        { "Black",    HmiTouchCommand::SelectAmbientSwatch1 },
        { "Light",    HmiTouchCommand::SelectAmbientSwatch2 },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 400.0f, 336.0f, 520.0f, 32.0f,
        kThemeOptions.data(), kThemeOptions.size(),
        std::min<std::size_t>(Configuration.FrontierThemeMode, 2u), Configuration.HoveredCommand);

    // Ambient accent swatch row (5 tint presets)
    AppendLocalText(OutBuffer, Typeface, 716.0f, 336.0f, 11.0f, "Ambient", Theme.TextSecondary, TextHorizontalAlign::Left, 0.08f);
    for (uint32_t Swatch = 0u; Swatch < 5u; ++Swatch)
    {
        const float SwatchCx = 830.0f + static_cast<float>(Swatch) * 58.0f;
        const HmiTouchCommand SwatchCommand = static_cast<HmiTouchCommand>(
            static_cast<uint32_t>(HmiTouchCommand::SelectAmbientSwatch0) + Swatch);
        GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, SwatchCommand, SwatchCx, 336.0f, 52.0f, 52.0f);
        const RgbaColor AccentTint = GraphicalInterfaceWidgets::QueryAmbientAccentTint(Swatch);
        AppendFilledDisc(OutBuffer, SwatchCx, 336.0f, 15.0f, AccentTint);
        if (Configuration.CabinAmbientColorIndex == static_cast<uint8_t>(Swatch))
        {
            AppendRingStroke(OutBuffer, SwatchCx, 336.0f, 21.0f, 2.0f, Theme.TextPrimary);
        }
    }

    // Master volume slider
    AppendLocalText(OutBuffer, Typeface, 100.0f, 406.0f, 11.0f, "Master Volume", Theme.TextSecondary, TextHorizontalAlign::Left, 0.08f);
    char VolumeReadout[8] {};
    std::snprintf(VolumeReadout, sizeof(VolumeReadout), "%u", Configuration.MasterVolumePercent);
    GraphicalInterfaceWidgets::AppendLabeledSlider(
        OutBuffer, &HitRegions_, Typeface, Theme,
        HmiTouchCommand::StepVolumeDown, HmiTouchCommand::StepVolumeUp,
        100.0f, 436.0f, 640.0f, VolumeReadout, "%",
        static_cast<float>(Configuration.MasterVolumePercent) / 100.0f, Accent);

    // Screen brightness readout (visual only, no step commands in the router)
    AppendLocalText(OutBuffer, Typeface, 800.0f, 406.0f, 11.0f, "Screen Brightness", Theme.TextSecondary, TextHorizontalAlign::Left, 0.08f);
    char BrightnessReadout[16] {};
    std::snprintf(BrightnessReadout, sizeof(BrightnessReadout), "%u %%", Configuration.ScreenBrightnessPercent);
    GraphicalInterfaceWidgets::AppendLabeledSlider(
        OutBuffer, nullptr, Typeface, Theme,
        HmiTouchCommand::None, HmiTouchCommand::None,
        800.0f, 436.0f, 380.0f, BrightnessReadout, "",
        static_cast<float>(Configuration.ScreenBrightnessPercent) / 100.0f, Theme.TextPrimary);

    // Bottom row: lock, clear notifications, push-to-talk
    CapsuleButtonDescriptor LockPill {};
    LockPill.CenterX      = 240.0f;
    LockPill.CenterY      = 500.0f;
    LockPill.WidthPx      = 220.0f;
    LockPill.HeightPx     = 44.0f;
    LockPill.LabelText    = "Lock Screen";
    LockPill.VisualStyle  = CapsuleVisualStyle::ElevatedSurface;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::EngageLockScreen, LockPill);

    CapsuleButtonDescriptor ClearPill {};
    ClearPill.CenterX      = 520.0f;
    ClearPill.CenterY      = 500.0f;
    ClearPill.WidthPx      = 280.0f;
    ClearPill.HeightPx     = 44.0f;
    ClearPill.LabelText    = "Clear Notifications";
    ClearPill.VisualStyle  = CapsuleVisualStyle::ElevatedSurface;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::ClearNotificationList, ClearPill);

    CapsuleButtonDescriptor PttPill {};
    PttPill.CenterX      = 860.0f;
    PttPill.CenterY      = 500.0f;
    PttPill.WidthPx      = 240.0f;
    PttPill.HeightPx     = 44.0f;
    PttPill.LabelText    = Configuration.PushToTalkTransmitting ? "Transmitting..." : "Push To Talk";
    PttPill.VisualStyle  = Configuration.PushToTalkTransmitting
        ? CapsuleVisualStyle::TintedAccent : CapsuleVisualStyle::ElevatedSurface;
    PttPill.AccentTint   = Theme.PositiveTint;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::TogglePushToTalk, PttPill);

    AppendLocalText(
        OutBuffer, Typeface, 640.0f, 545.0f, 9.6f,
        "Tap the dimmed surface or Close to dismiss", Theme.TextMuted, TextHorizontalAlign::Center, 0.04f);
}

//------------------------------------------------------------------------------------------------------------------------
//                                       3. FRONTIEROS LOCK SCREEN OVERLAY
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeLockScreenOverlay(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    Reading,
    const HmiInteractiveConfiguration& Configuration)
{
    GraphicalInterfaceWidgets::RegisterInteractiveZone(
        &HitRegions_, HmiTouchCommand::DismissLockScreen, 640.0f, 360.0f, 1280.0f, 720.0f);
    AppendLocalPanel(OutBuffer, 640.0f, 360.0f, 1280.0f, 720.0f, 0.0f, { 0.012f, 0.013f, 0.017f, 0.985f }, { 0.0f, 0.0f, 0.0f, 0.0f }, 0.0f);

    AppendLocalText(OutBuffer, Typeface, 640.0f, 240.0f, 96.0f, "10:24", { 0.97f, 0.98f, 1.00f, 1.0f }, TextHorizontalAlign::Center, 0.02f);
    AppendLocalText(OutBuffer, Typeface, 640.0f, 320.0f, 16.0f, "Monday, November 30", { 0.78f, 0.81f, 0.87f, 0.95f }, TextHorizontalAlign::Center, 0.10f);

    char LockTelemetry[96] {};
    std::snprintf(
        LockTelemetry, sizeof(LockTelemetry), "Range %d km  |  Cabin %.1f C  |  Parked lock armed",
        static_cast<int>(std::lround(Reading.EstimatedRangeKm)),
        Configuration.DriverTempCelsius);
    AppendLocalText(OutBuffer, Typeface, 640.0f, 366.0f, 11.0f, LockTelemetry, { 0.55f, 0.58f, 0.65f, 0.90f }, TextHorizontalAlign::Center, 0.04f);

    CapsuleButtonDescriptor UnlockPill {};
    UnlockPill.CenterX      = 640.0f;
    UnlockPill.CenterY      = 470.0f;
    UnlockPill.WidthPx      = 240.0f;
    UnlockPill.HeightPx     = 48.0f;
    UnlockPill.LabelText    = "Unlock";
    UnlockPill.VisualStyle  = CapsuleVisualStyle::FilledContrast;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::DismissLockScreen, UnlockPill);

    AppendLocalText(
        OutBuffer, Typeface, 640.0f, 540.0f, 10.5f, "Tap anywhere to unlock",
        { 0.52f, 0.55f, 0.62f, 0.85f }, TextHorizontalAlign::Center, 0.08f);
}

//------------------------------------------------------------------------------------------------------------------------
//                              4. FRONTIEROS TUNE BENCH (VEHICLE DYNAMICS)
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeTuneBenchPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    Reading,
    const HmiInteractiveConfiguration& Configuration)
{
    const RgbaColor Accent = GraphicalInterfaceWidgets::QueryAmbientAccentTint(Configuration.CabinAmbientColorIndex);

    GraphicalInterfaceWidgets::AppendWindowHeader(
        OutBuffer, HitRegions_, Typeface, Theme, 1280.0f, "Tune v1.8.0", "831.4 hp dyno  |  8 tuning benches", false);

    static constexpr std::array<SegmentedOptionEntry, 8u> kTuneTabs {{
        { "Overview",   HmiTouchCommand::SelectTuneTab0 },
        { "Chassis",    HmiTouchCommand::SelectTuneTab1 },
        { "Aero",       HmiTouchCommand::SelectTuneTab2 },
        { "Brakes",     HmiTouchCommand::SelectTuneTab3 },
        { "Tyres",      HmiTouchCommand::SelectTuneTab4 },
        { "Power",      HmiTouchCommand::SelectTuneTab5 },
        { "Driveline",  HmiTouchCommand::SelectTuneTab6 },
        { "Engine",     HmiTouchCommand::SelectTuneTab7 },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 640.0f, 124.0f, 900.0f, 34.0f,
        kTuneTabs.data(), kTuneTabs.size(),
        std::min<std::size_t>(Configuration.TuneActiveTab, 7u), Configuration.HoveredCommand);

    // 3D ControlVehicle viewport with X-ray see-through capability
    ModularGaugeComponents::AppendStudioMeshViewport(
        OutBuffer, 640.0f, 340.0f, 700.0f, 360.0f, 24.0f, false, 0.30f);

    // Left bench: chassis switches
    AppendLocalPanel(
        OutBuffer, 240.0f, 340.0f, 340.0f, 360.0f, 18.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f },
        Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 90.0f, 186.0f, 12.5f, "Chassis Control", Theme.TextPrimary, TextHorizontalAlign::Left, 0.08f);

    static constexpr std::array<SegmentedOptionEntry, 4u> kProfileOptions {{
        { "Comfort", HmiTouchCommand::SelectDriveComfort },
        { "Sport",   HmiTouchCommand::SelectDriveSport },
        { "Track",   HmiTouchCommand::SelectDriveTrack },
        { "Drift",   HmiTouchCommand::SelectDriveDrift },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 240.0f, 226.0f, 310.0f, 32.0f,
        kProfileOptions.data(), kProfileOptions.size(),
        static_cast<std::size_t>(Configuration.DriveProfile), Configuration.HoveredCommand);

    struct TuneSwitchRow
    {
        float           CenterY;
        const char*     Title;
        const char*     Detail;
        HmiTouchCommand Command;
        bool            Engaged;
    };
    const std::array<TuneSwitchRow, 5u> kTuneSwitches {{
        { 280.0f, "Stability ESC",   "Corner vectoring",   HmiTouchCommand::ToggleStabilityEsc,          Configuration.StabilityEscEnabled },
        { 330.0f, "Traction TCS",    "Wheelspin limit",    HmiTouchCommand::ToggleTractionTcs,           Configuration.TractionTcsEnabled },
        { 380.0f, "Active Aero",     "Adaptive wing",      HmiTouchCommand::ToggleAeroWing,              Configuration.ActiveAeroEnabled },
        { 430.0f, "Anti-Roll Bar",   Configuration.AntiRollFirmActive ? "Firm" : "Soft", HmiTouchCommand::ToggleAntiRollBar,      Configuration.AntiRollFirmActive },
        { 480.0f, "Bounce Demo",     "Pneumatic heave",    HmiTouchCommand::ToggleSuspensionBounceDemo,  Configuration.SuspensionBounceDemoActive },
    }};
    for (const TuneSwitchRow& Row : kTuneSwitches)
    {
        AppendLocalText(OutBuffer, Typeface, 100.0f, Row.CenterY - 7.0f, 11.5f, Row.Title, Theme.TextPrimary, TextHorizontalAlign::Left, 0.04f);
        AppendLocalText(OutBuffer, Typeface, 100.0f, Row.CenterY + 9.0f, 9.2f, Row.Detail, Theme.TextMuted, TextHorizontalAlign::Left, 0.04f);
        GraphicalInterfaceWidgets::AppendSwitchControl(
            OutBuffer, &HitRegions_, Theme, Row.Command, 530.0f, Row.CenterY, Row.Engaged,
            Configuration.HoveredCommand == Row.Command);
    }

    // Suspension stiffness slider
    char StiffnessReadout[24] {};
    std::snprintf(StiffnessReadout, sizeof(StiffnessReadout), "%.0f", Configuration.SuspensionStiffness01 * 100.0f);
    GraphicalInterfaceWidgets::AppendLabeledSlider(
        OutBuffer, &HitRegions_, Typeface, Theme,
        HmiTouchCommand::SuspensionSoften, HmiTouchCommand::SuspensionStiffen,
        84.0f, 556.0f, 312.0f, StiffnessReadout, "%",
        Configuration.SuspensionStiffness01, Accent);

    // See-through X-ray + revert / apply
    CapsuleButtonDescriptor XrayPill {};
    XrayPill.CenterX      = 240.0f;
    XrayPill.CenterY      = 596.0f;
    XrayPill.WidthPx      = 310.0f;
    XrayPill.HeightPx     = 40.0f;
    XrayPill.LabelText    = Configuration.TuneSeeThroughActive ? "X-Ray See-Through: ON" : "X-Ray See-Through: OFF";
    XrayPill.VisualStyle  = Configuration.TuneSeeThroughActive ? CapsuleVisualStyle::TintedAccent : CapsuleVisualStyle::SubtleOutline;
    XrayPill.AccentTint   = Accent;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::ToggleTuneSeeThrough, XrayPill);

    CapsuleButtonDescriptor RevertPill {};
    RevertPill.CenterX      = 150.0f;
    RevertPill.CenterY      = 640.0f;
    RevertPill.WidthPx      = 160.0f;
    RevertPill.HeightPx     = 40.0f;
    RevertPill.LabelText    = "Revert";
    RevertPill.VisualStyle  = CapsuleVisualStyle::SubtleOutline;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::RevertTuneConfiguration, RevertPill);

    CapsuleButtonDescriptor ApplyPill {};
    ApplyPill.CenterX      = 330.0f;
    ApplyPill.CenterY      = 640.0f;
    ApplyPill.WidthPx      = 160.0f;
    ApplyPill.HeightPx     = 40.0f;
    ApplyPill.LabelText    = "Apply Setup";
    ApplyPill.VisualStyle  = CapsuleVisualStyle::FilledContrast;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::ApplyTuneConfiguration, ApplyPill);

    // Right bench: live dyno readouts
    AppendLocalPanel(
        OutBuffer, 1055.0f, 340.0f, 350.0f, 360.0f, 18.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f },
        Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 905.0f, 186.0f, 12.5f, "Dyno Telemetry", Theme.TextPrimary, TextHorizontalAlign::Left, 0.08f);

    char PowerReadout[48] {};
    std::snprintf(PowerReadout, sizeof(PowerReadout), "Power     %6.1f hp", Reading.EnginePowerKw * 1.34102f);
    AppendLocalText(OutBuffer, Typeface, 920.0f, 232.0f, 12.0f, PowerReadout, Theme.TextPrimary, TextHorizontalAlign::Left, 0.03f);
    char TorqueReadout[48] {};
    std::snprintf(TorqueReadout, sizeof(TorqueReadout), "Torque    %6.0f Nm", Reading.EngineTorqueNm);
    AppendLocalText(OutBuffer, Typeface, 920.0f, 268.0f, 12.0f, TorqueReadout, Theme.TextPrimary, TextHorizontalAlign::Left, 0.03f);
    char RpmReadout[48] {};
    std::snprintf(RpmReadout, sizeof(RpmReadout), "Rev       %6.0f rpm", Reading.EngineRpm);
    AppendLocalText(OutBuffer, Typeface, 920.0f, 304.0f, 12.0f, RpmReadout, Theme.AccentSecondary, TextHorizontalAlign::Left, 0.03f);
    char BoostReadout[48] {};
    std::snprintf(BoostReadout, sizeof(BoostReadout), "Boost     %5.2f bar", Reading.TurboBoostBar);
    AppendLocalText(OutBuffer, Typeface, 920.0f, 340.0f, 12.0f, BoostReadout, Theme.TextPrimary, TextHorizontalAlign::Left, 0.03f);
    char SlipReadout[48] {};
    std::snprintf(SlipReadout, sizeof(SlipReadout), "Slip      %5.1f %%", Reading.Corners[0].CombinedSlipRatio * 100.0f);
    AppendLocalText(OutBuffer, Typeface, 920.0f, 376.0f, 12.0f, SlipReadout, Theme.TextPrimary, TextHorizontalAlign::Left, 0.03f);

    // Power bar visualisation
    AppendLocalPanel(OutBuffer, 1055.0f, 440.0f, 310.0f, 18.0f, 9.0f, Theme.SurfaceSubtle, Theme.SurfaceSubtle, 0.0f);
    const float PowerFill = std::clamp(Reading.EnginePowerKw / 620.0f, 0.05f, 1.0f);
    AppendLocalPanel(
        OutBuffer, 1055.0f - 155.0f + 155.0f * PowerFill, 440.0f, 310.0f * PowerFill, 18.0f, 9.0f,
        { Theme.AccentPrimary.Red, Theme.AccentPrimary.Green, Theme.AccentPrimary.Blue, 0.85f },
        { Theme.AccentPrimary.Red, Theme.AccentPrimary.Green, Theme.AccentPrimary.Blue, 0.85f }, 0.0f);
    AppendLocalText(OutBuffer, Typeface, 920.0f, 474.0f, 10.0f, "Live output envelope", Theme.TextMuted, TextHorizontalAlign::Left, 0.04f);

    AppendLocalText(
        OutBuffer, Typeface, 1055.0f, 640.0f, 10.5f, "Setup changes preview on the 3D stage",
        Theme.TextMuted, TextHorizontalAlign::Center, 0.04f);
}

//------------------------------------------------------------------------------------------------------------------------
//                            5. FRONTIEROS PAINT BENCH (VEHICLE CUSTOMIZER)
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodePaintBenchPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    /*Reading*/,
    const HmiInteractiveConfiguration& Configuration)
{
    GraphicalInterfaceWidgets::AppendWindowHeader(
        OutBuffer, HitRegions_, Typeface, Theme, 1280.0f, "Paint v2.3.0", "Skin library  |  8 zones  |  live turntable", false);

    ModularGaugeComponents::AppendStudioMeshViewport(
        OutBuffer, 560.0f, 330.0f, 760.0f, 380.0f, 24.0f, false, 0.35f);

    // Skin library column
    AppendLocalText(OutBuffer, Typeface, 60.0f, 130.0f, 12.0f, "Skin Library", Theme.TextPrimary, TextHorizontalAlign::Left, 0.08f);
    static constexpr std::array<const char*, 7u> kSkinNames {{
        "Mirage", "Aurora", "Volcanic", "Midnight", "Verdant", "Solar", "Glacier"
    }};
    static constexpr std::array<HmiTouchCommand, 7u> kSkinCommands {{
        HmiTouchCommand::SelectPaintSkin0, HmiTouchCommand::SelectPaintSkin1, HmiTouchCommand::SelectPaintSkin2,
        HmiTouchCommand::SelectPaintSkin3, HmiTouchCommand::SelectPaintSkin4, HmiTouchCommand::SelectPaintSkin5,
        HmiTouchCommand::SelectPaintSkin6,
    }};
    for (std::size_t Skin = 0u; Skin < kSkinNames.size(); ++Skin)
    {
        const float RowCy = 168.0f + static_cast<float>(Skin) * 52.0f;
        const bool  Active = (Configuration.PaintSkinIndex == static_cast<uint8_t>(Skin));
        AppendLocalPanel(
            OutBuffer, 165.0f, RowCy, 210.0f, 44.0f, 12.0f,
            Active ? RgbaColor{ 0.195f, 0.205f, 0.235f, 1.0f }
                   : (Theme.LightAppearance ? RgbaColor{ 0.96f, 0.965f, 0.975f, 1.0f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 1.0f }),
            Active ? Theme.AccentPrimary : Theme.BorderHairline);
        GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, kSkinCommands[Skin], 165.0f, RowCy, 210.0f, 48.0f);
        AppendLocalText(
            OutBuffer, Typeface, 165.0f, RowCy, 11.5f, kSkinNames[Skin],
            Active ? Theme.TextPrimary : Theme.TextSecondary, TextHorizontalAlign::Center, 0.06f);
    }

    // Night preview + camera presets
    AppendLocalText(OutBuffer, Typeface, 1000.0f, 130.0f, 12.0f, "Studio View", Theme.TextPrimary, TextHorizontalAlign::Left, 0.08f);
    GraphicalInterfaceWidgets::AppendSwitchControl(
        OutBuffer, &HitRegions_, Theme, HmiTouchCommand::TogglePaintNightPreview, 1180.0f, 158.0f,
        Configuration.PaintNightPreviewActive, Configuration.HoveredCommand == HmiTouchCommand::TogglePaintNightPreview);
    AppendLocalText(OutBuffer, Typeface, 1000.0f, 158.0f, 11.0f, "Night Preview", Theme.TextSecondary, TextHorizontalAlign::Left, 0.04f);

    static constexpr std::array<SegmentedOptionEntry, 5u> kCameraOptions {{
        { "3/4",  HmiTouchCommand::SelectCameraPreset0 },
        { "Side", HmiTouchCommand::SelectCameraPreset1 },
        { "Front",HmiTouchCommand::SelectCameraPreset2 },
        { "Rear", HmiTouchCommand::SelectCameraPreset3 },
        { "Top",  HmiTouchCommand::SelectCameraPreset4 },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 1105.0f, 200.0f, 290.0f, 30.0f,
        kCameraOptions.data(), kCameraOptions.size(),
        std::min<std::size_t>(Configuration.VehicleCameraAnglePreset, 4u), Configuration.HoveredCommand);

    // Zone chips + swatch wheel
    AppendLocalText(OutBuffer, Typeface, 60.0f, 540.0f, 12.0f, "Zone", Theme.TextPrimary, TextHorizontalAlign::Left, 0.08f);
    static constexpr std::array<SegmentedOptionEntry, 6u> kZoneOptions {{
        { "Body",    HmiTouchCommand::SelectPaintZone0 },
        { "Roof",    HmiTouchCommand::SelectPaintZone1 },
        { "Aero",    HmiTouchCommand::SelectPaintZone2 },
        { "Rims",    HmiTouchCommand::SelectPaintZone3 },
        { "Calipers",HmiTouchCommand::SelectPaintZone4 },
        { "Tint",    HmiTouchCommand::SelectPaintZone5 },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 385.0f, 540.0f, 560.0f, 32.0f,
        kZoneOptions.data(), kZoneOptions.size(),
        std::min<std::size_t>(Configuration.PaintZoneIndex, 5u), Configuration.HoveredCommand);

    AppendLocalText(OutBuffer, Typeface, 60.0f, 616.0f, 12.0f, "Swatches", Theme.TextPrimary, TextHorizontalAlign::Left, 0.08f);
    for (std::size_t Swatch = 0u; Swatch < kPaintSwatches.size(); ++Swatch)
    {
        const float SwatchCx = 240.0f + static_cast<float>(Swatch) * 54.0f;
        const HmiTouchCommand SwatchCommand = static_cast<HmiTouchCommand>(
            static_cast<uint32_t>(HmiTouchCommand::SelectPaintSwatch0) + static_cast<uint32_t>(Swatch));
        GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, SwatchCommand, SwatchCx, 616.0f, 50.0f, 50.0f);
        AppendFilledDisc(OutBuffer, SwatchCx, 616.0f, 16.0f, kPaintSwatches[Swatch].Tint);
        if (Configuration.PaintSwatchIndex == static_cast<uint8_t>(Swatch))
        {
            AppendRingStroke(OutBuffer, SwatchCx, 616.0f, 22.0f, 2.2f, Theme.TextPrimary);
        }
    }

    // Live body color readout + apply
    char SwatchReadout[64] {};
    std::snprintf(
        SwatchReadout, sizeof(SwatchReadout), "Body #%02X%02X%02X",
        static_cast<unsigned>(std::lround(Configuration.PaintBodyRed * 255.0f)),
        static_cast<unsigned>(std::lround(Configuration.PaintBodyGreen * 255.0f)),
        static_cast<unsigned>(std::lround(Configuration.PaintBodyBlue * 255.0f)));
    AppendLocalText(OutBuffer, Typeface, 830.0f, 616.0f, 11.0f, SwatchReadout, Theme.TextSecondary, TextHorizontalAlign::Left, 0.04f);

    CapsuleButtonDescriptor ApplyPaintPill {};
    ApplyPaintPill.CenterX      = 1150.0f;
    ApplyPaintPill.CenterY      = 616.0f;
    ApplyPaintPill.WidthPx      = 200.0f;
    ApplyPaintPill.HeightPx     = 44.0f;
    ApplyPaintPill.LabelText    = "Apply Paint";
    ApplyPaintPill.VisualStyle  = CapsuleVisualStyle::FilledContrast;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::ApplyPaintConfiguration, ApplyPaintPill);
}

//------------------------------------------------------------------------------------------------------------------------
//                         6. FRONTIEROS LIGHTING BENCH (CABIN CLIMATE)
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeLightingBenchPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    /*Reading*/,
    const HmiInteractiveConfiguration& Configuration)
{
    const RgbaColor Accent = GraphicalInterfaceWidgets::QueryAmbientAccentTint(Configuration.CabinAmbientColorIndex);

    GraphicalInterfaceWidgets::AppendWindowHeader(
        OutBuffer, HitRegions_, Typeface, Theme, 1280.0f, "Lighting v3.7.0", "7 light zones  |  6 scenes  |  4-zone climate", false);

    static constexpr std::array<SegmentedOptionEntry, 2u> kLightTabs {{
        { "Exterior", HmiTouchCommand::ToggleLightingInteriorTab },
        { "Interior", HmiTouchCommand::ToggleLightingInteriorTab },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 640.0f, 122.0f, 360.0f, 32.0f,
        kLightTabs.data(), kLightTabs.size(),
        Configuration.LightingInteriorTab ? 1u : 0u, Configuration.HoveredCommand);

    ModularGaugeComponents::AppendStudioMeshViewport(
        OutBuffer, 640.0f, 340.0f, 720.0f, 360.0f, 24.0f, false, 0.30f);

    // Zone enable switch + zone chips
    const uint8_t ZoneBit = static_cast<uint8_t>(1u << std::min<uint8_t>(Configuration.LightingZoneIndex, 6u));
    GraphicalInterfaceWidgets::AppendSwitchControl(
        OutBuffer, &HitRegions_, Theme, HmiTouchCommand::ToggleLightingActiveZone, 1160.0f, 148.0f,
        (Configuration.LightingZoneEnableMask & ZoneBit) != 0u,
        Configuration.HoveredCommand == HmiTouchCommand::ToggleLightingActiveZone);
    AppendLocalText(OutBuffer, Typeface, 1000.0f, 148.0f, 11.0f, "Zone Power", Theme.TextSecondary, TextHorizontalAlign::Left, 0.04f);

    static constexpr std::array<SegmentedOptionEntry, 7u> kZoneChips {{
        { "Headlights",  HmiTouchCommand::SelectLightingZone0 },
        { "DRL",         HmiTouchCommand::SelectLightingZone1 },
        { "Fog",         HmiTouchCommand::SelectLightingZone2 },
        { "Ambient",     HmiTouchCommand::SelectLightingZone3 },
        { "Tail",        HmiTouchCommand::SelectLightingZone4 },
        { "Puddle",      HmiTouchCommand::SelectLightingZone5 },
        { "Badge",       HmiTouchCommand::SelectLightingZone6 },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 450.0f, 552.0f, 780.0f, 32.0f,
        kZoneChips.data(), kZoneChips.size(),
        std::min<std::size_t>(Configuration.LightingZoneIndex, 6u), Configuration.HoveredCommand);

    static constexpr std::array<SegmentedOptionEntry, 6u> kSceneChips {{
        { "Night Drive", HmiTouchCommand::SelectLightingScene0 },
        { "Welcome",     HmiTouchCommand::SelectLightingScene1 },
        { "Cinema",      HmiTouchCommand::SelectLightingScene2 },
        { "Romance",     HmiTouchCommand::SelectLightingScene3 },
        { "Party",       HmiTouchCommand::SelectLightingScene4 },
        { "Sprint",      HmiTouchCommand::SelectLightingScene5 },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 450.0f, 600.0f, 780.0f, 32.0f,
        kSceneChips.data(), kSceneChips.size(),
        std::min<std::size_t>(Configuration.LightingSceneIndex, 5u), Configuration.HoveredCommand);

    // 4-zone climate steppers (left rail)
    AppendLocalPanel(
        OutBuffer, 140.0f, 340.0f, 240.0f, 360.0f, 18.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f },
        Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 140.0f, 186.0f, 12.0f, "Cabin Thermal", Theme.TextPrimary, TextHorizontalAlign::Center, 0.08f);

    char DriverTemp[24] {};
    std::snprintf(DriverTemp, sizeof(DriverTemp), "%.1f C", Configuration.DriverTempCelsius);
    GraphicalInterfaceWidgets::AppendLabeledSlider(
        OutBuffer, &HitRegions_, Typeface, Theme,
        HmiTouchCommand::DriverTempDown, HmiTouchCommand::DriverTempUp,
        42.0f, 240.0f, 200.0f, DriverTemp, "",
        (Configuration.DriverTempCelsius - 16.0f) / 10.0f, Accent);
    AppendLocalText(OutBuffer, Typeface, 140.0f, 214.0f, 10.0f, "Driver", Theme.TextMuted, TextHorizontalAlign::Center, 0.06f);

    char PassengerTemp[24] {};
    std::snprintf(PassengerTemp, sizeof(PassengerTemp), "%.1f C", Configuration.PassengerTempCelsius);
    GraphicalInterfaceWidgets::AppendLabeledSlider(
        OutBuffer, &HitRegions_, Typeface, Theme,
        HmiTouchCommand::PassengerTempDown, HmiTouchCommand::PassengerTempUp,
        42.0f, 320.0f, 200.0f, PassengerTemp, "",
        (Configuration.PassengerTempCelsius - 16.0f) / 10.0f, Accent);
    AppendLocalText(OutBuffer, Typeface, 140.0f, 294.0f, 10.0f, "Passenger", Theme.TextMuted, TextHorizontalAlign::Center, 0.06f);

    // Seat heat levels (driver + right rear)
    static constexpr std::array<const char*, 4u> kHeatLabels {{ "Off", "Level 1", "Level 2", "Level 3" }};
    CapsuleButtonDescriptor DriverHeatPill {};
    DriverHeatPill.CenterX      = 140.0f;
    DriverHeatPill.CenterY      = 400.0f;
    DriverHeatPill.WidthPx      = 200.0f;
    DriverHeatPill.HeightPx     = 38.0f;
    DriverHeatPill.LabelText    = kHeatLabels[std::min<uint32_t>(Configuration.LeftSeatHeatLevel, 3u)];
    DriverHeatPill.VisualStyle  = CapsuleVisualStyle::SubtleOutline;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::ToggleSeatHeatLeft, DriverHeatPill);

    CapsuleButtonDescriptor RearHeatPill {};
    RearHeatPill.CenterX      = 140.0f;
    RearHeatPill.CenterY      = 452.0f;
    RearHeatPill.WidthPx      = 200.0f;
    RearHeatPill.HeightPx     = 38.0f;
    RearHeatPill.LabelText    = kHeatLabels[std::min<uint32_t>(Configuration.RightSeatHeatLevel, 3u)];
    RearHeatPill.VisualStyle  = CapsuleVisualStyle::SubtleOutline;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::ToggleSeatHeatRight, RearHeatPill);

    // Fan + AC row
    char FanReadout[32] {};
    std::snprintf(FanReadout, sizeof(FanReadout), "Cabin Fan %u / 7", Configuration.CabinFanLevel);
    CapsuleButtonDescriptor FanPill {};
    FanPill.CenterX      = 140.0f;
    FanPill.CenterY      = 524.0f;
    FanPill.WidthPx      = 200.0f;
    FanPill.HeightPx     = 38.0f;
    FanPill.LabelText    = FanReadout;
    FanPill.VisualStyle  = CapsuleVisualStyle::SubtleOutline;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::FanSpeedStep, FanPill);

    AppendLocalText(OutBuffer, Typeface, 140.0f, 578.0f, 10.0f, "A/C ON  |  Recirc AUTO", Theme.TextSecondary, TextHorizontalAlign::Center, 0.04f);

    // Kelvin + scene caption
    char KelvinReadout[48] {};
    std::snprintf(KelvinReadout, sizeof(KelvinReadout), "%u K ambient cal", Configuration.LightingColorKelvin);
    AppendLocalText(OutBuffer, Typeface, 640.0f, 640.0f, 10.5f, KelvinReadout, Theme.TextMuted, TextHorizontalAlign::Center, 0.04f);
}

//------------------------------------------------------------------------------------------------------------------------
//                           7. FRONTIEROS TELEMETRY DASHBOARD (CAMERA & SENSORS)
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeTelemetryDashboardPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    Reading,
    const HmiInteractiveConfiguration& Configuration)
{
    GraphicalInterfaceWidgets::AppendWindowHeader(
        OutBuffer, HitRegions_, Typeface, Theme, 1280.0f, "Telemetry v2.0.4", "4-corner PSI  |  G-force  |  inclinometer", false);

    static constexpr std::array<SegmentedOptionEntry, 5u> kCameraOptions {{
        { "3/4",   HmiTouchCommand::SelectCameraPreset0 },
        { "Side",  HmiTouchCommand::SelectCameraPreset1 },
        { "Front", HmiTouchCommand::SelectCameraPreset2 },
        { "Rear",  HmiTouchCommand::SelectCameraPreset3 },
        { "Top",   HmiTouchCommand::SelectCameraPreset4 },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 640.0f, 122.0f, 560.0f, 32.0f,
        kCameraOptions.data(), kCameraOptions.size(),
        std::min<std::size_t>(Configuration.VehicleCameraAnglePreset, 4u), Configuration.HoveredCommand);

    ModularGaugeComponents::AppendStudioMeshViewport(
        OutBuffer, 500.0f, 350.0f, 520.0f, 340.0f, 24.0f, false, 0.30f);

    // 4-corner tyre pressure & thermal cards
    struct CornerReadout
    {
        float          CenterX;
        float          CenterY;
        const char*    Label;
        std::size_t    CornerIndex;
    };
    static constexpr std::array<CornerReadout, 4u> kCornerReadouts {{
        { 130.0f, 200.0f, "FL", 0u },
        { 870.0f, 200.0f, "FR", 1u },
        { 130.0f, 500.0f, "RL", 2u },
        { 870.0f, 500.0f, "RR", 3u },
    }};
    for (const CornerReadout& Readout : kCornerReadouts)
    {
        AppendLocalPanel(
            OutBuffer, Readout.CenterX, Readout.CenterY, 220.0f, 130.0f, 16.0f,
            Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f },
            Theme.BorderHairline);
        AppendLocalText(OutBuffer, Typeface, Readout.CenterX - 96.0f, Readout.CenterY - 44.0f, 12.0f, Readout.Label, Theme.TextPrimary, TextHorizontalAlign::Left, 0.10f);

        char PressureReadout[40] {};
        std::snprintf(
            PressureReadout, sizeof(PressureReadout), "%.2f bar", Reading.Corners[Readout.CornerIndex].PressureBar);
        AppendLocalText(OutBuffer, Typeface, Readout.CenterX, Readout.CenterY - 12.0f, 17.0f, PressureReadout, Theme.AccentSecondary, TextHorizontalAlign::Center, 0.03f);

        char ThermalReadout[48] {};
        std::snprintf(
            ThermalReadout, sizeof(ThermalReadout), "Tyre %.0f C  |  Brake %.0f C",
            Reading.Corners[Readout.CornerIndex].TreadTemperatureCelsius,
            Reading.Corners[Readout.CornerIndex].BrakeTemperatureCelsius);
        AppendLocalText(OutBuffer, Typeface, Readout.CenterX, Readout.CenterY + 18.0f, 9.6f, ThermalReadout, Theme.TextMuted, TextHorizontalAlign::Center, 0.03f);

        AppendLocalPanel(OutBuffer, Readout.CenterX, Readout.CenterY + 44.0f, 180.0f, 10.0f, 5.0f, Theme.SurfaceSubtle, Theme.SurfaceSubtle, 0.0f);
        const float SlipFill = std::clamp(Reading.Corners[Readout.CornerIndex].CombinedSlipRatio, 0.04f, 1.0f);
        AppendLocalPanel(
            OutBuffer, Readout.CenterX - 90.0f + 90.0f * SlipFill, Readout.CenterY + 44.0f, 180.0f * SlipFill, 10.0f, 5.0f,
            { Theme.WarningTint.Red, Theme.WarningTint.Green, Theme.WarningTint.Blue, 0.9f },
            { Theme.WarningTint.Red, Theme.WarningTint.Green, Theme.WarningTint.Blue, 0.9f }, 0.0f);
        AppendLocalText(OutBuffer, Typeface, Readout.CenterX, Readout.CenterY + 58.0f, 8.8f, "Combined slip", Theme.TextMuted, TextHorizontalAlign::Center, 0.04f);
    }

    // G-force collimated reticle
    AppendLocalPanel(
        OutBuffer, 1120.0f, 260.0f, 300.0f, 240.0f, 16.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f },
        Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 1120.0f, 158.0f, 12.0f, "Lateral Load", Theme.TextPrimary, TextHorizontalAlign::Center, 0.08f);
    ModularGaugeComponents::AppendCollimatedReticle(
        OutBuffer, 1120.0f, 260.0f, 78.0f, 1.6f,
        std::clamp(Reading.LateralG, -1.6f, 1.6f) * 44.0f,
        -std::clamp(Reading.LongitudinalG, -1.6f, 1.6f) * 44.0f,
        7.0f, { 0.35f, 0.42f, 0.55f, 0.85f }, Theme.AccentPrimary);
    char GForceReadout[56] {};
    std::snprintf(GForceReadout, sizeof(GForceReadout), "Lat %.2f g  |  Long %.2f g", Reading.LateralG, Reading.LongitudinalG);
    AppendLocalText(OutBuffer, Typeface, 1120.0f, 356.0f, 10.5f, GForceReadout, Theme.TextSecondary, TextHorizontalAlign::Center, 0.03f);
    char PeakReadout[48] {};
    std::snprintf(PeakReadout, sizeof(PeakReadout), "Peak combined %.2f g", std::fabs(Reading.LateralG) + std::fabs(Reading.LongitudinalG));
    AppendLocalText(OutBuffer, Typeface, 1120.0f, 380.0f, 9.6f, PeakReadout, Theme.TextMuted, TextHorizontalAlign::Center, 0.03f);

    // Attitude inclinometer + speed arc
    AppendLocalPanel(
        OutBuffer, 1120.0f, 520.0f, 300.0f, 240.0f, 16.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f },
        Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 1120.0f, 438.0f, 12.0f, "Attitude", Theme.TextPrimary, TextHorizontalAlign::Center, 0.08f);

    RadialArcParameters SpeedArc {};
    SpeedArc.CenterX       = 1120.0f;
    SpeedArc.CenterY       = 540.0f;
    SpeedArc.InnerRadiusPx = 52.0f;
    SpeedArc.OuterRadiusPx = 72.0f;
    SpeedArc.StartAngleRad = PiConst * 0.75f;
    SpeedArc.SweepAngleRad = PiConst * 1.5f * std::clamp(Reading.SpeedKph / 260.0f, 0.02f, 1.0f);
    SpeedArc.StartColor    = Theme.AccentPrimary;
    SpeedArc.EndColor      = Theme.WarningTint;
    ModularGaugeComponents::AppendRadialArc(OutBuffer, SpeedArc);

    char SpeedReadout[32] {};
    std::snprintf(SpeedReadout, sizeof(SpeedReadout), "%d", static_cast<int>(std::lround(Reading.SpeedKph)));
    AppendLocalText(OutBuffer, Typeface, 1120.0f, 534.0f, 30.0f, SpeedReadout, Theme.TextPrimary, TextHorizontalAlign::Center, 0.02f);
    AppendLocalText(OutBuffer, Typeface, 1120.0f, 566.0f, 10.0f, "km/h", Theme.TextMuted, TextHorizontalAlign::Center, 0.10f);

    char AttitudeReadout[72] {};
    std::snprintf(
        AttitudeReadout, sizeof(AttitudeReadout), "Pitch %+.1f  Roll %+.1f  HDG %d",
        Reading.ChassisPitchDegrees, Reading.ChassisRollDegrees,
        static_cast<int>(std::lround(Reading.HeadingDegrees)));
    AppendLocalText(OutBuffer, Typeface, 1120.0f, 630.0f, 10.5f, AttitudeReadout, Theme.TextSecondary, TextHorizontalAlign::Center, 0.03f);

    // Ultrasonic proximity strip along the bottom of the viewport
    AppendLocalText(OutBuffer, Typeface, 500.0f, 556.0f, 11.0f, "Ultrasonic Proximity", Theme.TextSecondary, TextHorizontalAlign::Center, 0.08f);
    for (std::size_t Sensor = 0u; Sensor < 8u; ++Sensor)
    {
        const float SensorCx = 320.0f + static_cast<float>(Sensor) * 52.0f;
        const float Heat = std::clamp(0.15f + static_cast<float>(Sensor % 3u) * 0.30f, 0.0f, 1.0f);
        AppendFilledDisc(
            OutBuffer, SensorCx, 590.0f, 14.0f,
            { Theme.CriticalTint.Red * Heat + 0.10f, Theme.CriticalTint.Green * (1.0f - Heat) + 0.35f,
              Theme.CriticalTint.Blue * (1.0f - Heat) + 0.30f, 0.92f });
        AppendLocalText(OutBuffer, Typeface, SensorCx, 618.0f, 8.6f, "S", Theme.TextMuted, TextHorizontalAlign::Center, 0.04f);
    }
    AppendLocalText(
        OutBuffer, Typeface, 500.0f, 648.0f, 9.6f, "Front array active  |  Rear array standby",
        Theme.TextMuted, TextHorizontalAlign::Center, 0.04f);
}

//------------------------------------------------------------------------------------------------------------------------
//                                8. FRONTIEROS TEAM RADIO
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeTeamRadioPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    /*Reading*/,
    const HmiInteractiveConfiguration& Configuration)
{
    GraphicalInterfaceWidgets::AppendWindowHeader(
        OutBuffer, HitRegions_, Typeface, Theme, 1280.0f, "Team Radio v4.0.1", "Push-to-talk channels  |  squad roster", false);

    // Squad roster rail
    AppendLocalPanel(
        OutBuffer, 220.0f, 380.0f, 320.0f, 460.0f, 18.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f },
        Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 80.0f, 176.0f, 12.5f, "Squad Roster", Theme.TextPrimary, TextHorizontalAlign::Left, 0.08f);

    struct RosterEntry
    {
        const char* Name;
        const char* Status;
        RgbaColor   RingTint;
    };
    static constexpr std::array<RosterEntry, 5u> kRoster {{
        { "Okafor",   "Crew chief  |  linked",   { 0.24f, 0.86f, 0.52f, 1.0f } },
        { "Mara Voss","Engineer  |  linked",     { 0.24f, 0.57f, 1.00f, 1.0f } },
        { "Niko",     "Rear gunner  |  linked",  { 0.24f, 0.57f, 1.00f, 1.0f } },
        { "Rae",      "Tyres  |  idle",          { 1.00f, 0.82f, 0.25f, 1.0f } },
        { "Pit Wall", "Station 4  |  listening", { 0.55f, 0.58f, 0.62f, 1.0f } },
    }};
    for (std::size_t RosterIndex = 0u; RosterIndex < kRoster.size(); ++RosterIndex)
    {
        const float RowCy = 230.0f + static_cast<float>(RosterIndex) * 74.0f;
        AppendMessengerAvatarDisc(OutBuffer, 120.0f, RowCy, 20.0f, kRoster[RosterIndex].RingTint, Theme.SurfaceElevated);
        AppendLocalText(OutBuffer, Typeface, 158.0f, RowCy - 9.0f, 12.0f, kRoster[RosterIndex].Name, Theme.TextPrimary, TextHorizontalAlign::Left, 0.04f);
        AppendLocalText(OutBuffer, Typeface, 158.0f, RowCy + 11.0f, 9.4f, kRoster[RosterIndex].Status, Theme.TextMuted, TextHorizontalAlign::Left, 0.04f);
    }

    // Central push-to-talk platter
    AppendLocalPanel(
        OutBuffer, 760.0f, 330.0f, 640.0f, 460.0f, 18.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f },
        Theme.BorderHairline);

    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::TogglePushToTalk, 760.0f, 300.0f, 190.0f, 190.0f);
    const RgbaColor PttRing = Configuration.PushToTalkTransmitting ? Theme.PositiveTint : Theme.AccentPrimary;
    AppendRingStroke(OutBuffer, 760.0f, 300.0f, 88.0f, 4.0f, PttRing);
    AppendFilledDisc(OutBuffer, 760.0f, 300.0f, 78.0f, Theme.SurfaceElevated);
    if (Configuration.PushToTalkTransmitting)
    {
        AppendRingStroke(OutBuffer, 760.0f, 300.0f, 68.0f, 2.0f, { Theme.PositiveTint.Red, Theme.PositiveTint.Green, Theme.PositiveTint.Blue, 0.55f });
    }
    AppendLocalText(
        OutBuffer, Typeface, 760.0f, 292.0f, 15.0f,
        Configuration.PushToTalkTransmitting ? "LIVE" : "PTT",
        Configuration.PushToTalkTransmitting ? Theme.PositiveTint : Theme.TextPrimary, TextHorizontalAlign::Center, 0.10f);
    AppendLocalText(
        OutBuffer, Typeface, 760.0f, 322.0f, 9.6f,
        Configuration.PushToTalkTransmitting ? "Transmitting" : "Hold to talk",
        Theme.TextMuted, TextHorizontalAlign::Center, 0.06f);

    // Live comms waveform strip (sampled channel 0)
    ModularGaugeComponents::AppendOscilloscopeStrip(
        OutBuffer, 760.0f, 460.0f, 560.0f, 96.0f, 0.125f, 2.2f, 0.35f, 12.0f,
        { Theme.AccentPrimary.Red, Theme.AccentPrimary.Green, Theme.AccentPrimary.Blue, 0.95f },
        { Theme.AccentPrimary.Red, Theme.AccentPrimary.Green, Theme.AccentPrimary.Blue, 0.30f });
    AppendLocalText(OutBuffer, Typeface, 760.0f, 404.0f, 11.0f, "Live Comms Waveform", Theme.TextSecondary, TextHorizontalAlign::Center, 0.08f);

    // Channel stepper
    CapsuleButtonDescriptor PrevChannel {};
    PrevChannel.CenterX      = 560.0f;
    PrevChannel.CenterY      = 560.0f;
    PrevChannel.WidthPx      = 120.0f;
    PrevChannel.HeightPx     = 40.0f;
    PrevChannel.LabelText    = "CH -";
    PrevChannel.VisualStyle  = CapsuleVisualStyle::SubtleOutline;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::RadioStepStationDown, PrevChannel);

    CapsuleButtonDescriptor NextChannel {};
    NextChannel.CenterX      = 960.0f;
    NextChannel.CenterY      = 560.0f;
    NextChannel.WidthPx      = 120.0f;
    NextChannel.HeightPx     = 40.0f;
    NextChannel.LabelText    = "CH +";
    NextChannel.VisualStyle  = CapsuleVisualStyle::SubtleOutline;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::RadioStepStationUp, NextChannel);

    char ChannelReadout[64] {};
    std::snprintf(
        ChannelReadout, sizeof(ChannelReadout), "Channel %u  |  %.3f MHz",
        static_cast<unsigned>(Configuration.RadioChannelIndex + 1u),
        151.800 + static_cast<double>(Configuration.RadioChannelIndex) * 0.700);
    AppendLocalText(OutBuffer, Typeface, 760.0f, 560.0f, 13.0f, ChannelReadout, Theme.AccentSecondary, TextHorizontalAlign::Center, 0.04f);

    AppendLocalText(
        OutBuffer, Typeface, 760.0f, 634.0f, 9.8f,
        "Encrypted simplex  |  25 kHz  |  auto squelch",
        Theme.TextMuted, TextHorizontalAlign::Center, 0.04f);
}

//------------------------------------------------------------------------------------------------------------------------
//                          9. FRONTIEROS EXCHANGE (CURRENCY CONVERTER)
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeExchangeConverterPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    /*Reading*/,
    const HmiInteractiveConfiguration& Configuration)
{
    GraphicalInterfaceWidgets::AppendWindowHeader(
        OutBuffer, HitRegions_, Typeface, Theme, 1280.0f, "Exchange v1.0.0", "5-currency swap  |  live conversion keypad", false);

    static constexpr std::array<const char*, 5u> kCoinNames {{ "EPC", "PGM", "PXL", "GRD", "VLT" }};

    // Swap bar: sell chip -> swap -> buy chip
    AppendLocalPanel(
        OutBuffer, 640.0f, 190.0f, 1160.0f, 110.0f, 20.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f },
        Theme.BorderHairline);

    CapsuleButtonDescriptor SellChip {};
    SellChip.CenterX      = 320.0f;
    SellChip.CenterY      = 190.0f;
    SellChip.WidthPx      = 340.0f;
    SellChip.HeightPx     = 64.0f;
    SellChip.CapHeightPx  = 17.0f;
    SellChip.LabelText    = kCoinNames[std::min<std::size_t>(Configuration.ExchangeSellCoinIndex, 4u)];
    SellChip.VisualStyle  = CapsuleVisualStyle::ElevatedSurface;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::CycleExchangeSellCoin, SellChip);
    AppendLocalText(OutBuffer, Typeface, 320.0f, 146.0f, 10.0f, "You sell", Theme.TextMuted, TextHorizontalAlign::Center, 0.06f);

    CapsuleButtonDescriptor SwapChip {};
    SwapChip.CenterX      = 640.0f;
    SwapChip.CenterY      = 190.0f;
    SwapChip.WidthPx      = 96.0f;
    SwapChip.HeightPx     = 64.0f;
    SwapChip.CapHeightPx  = 20.0f;
    SwapChip.LabelText    = "Swap";
    SwapChip.VisualStyle  = CapsuleVisualStyle::TintedAccent;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::SwapExchangeCurrencies, SwapChip);

    CapsuleButtonDescriptor BuyChip {};
    BuyChip.CenterX      = 960.0f;
    BuyChip.CenterY      = 190.0f;
    BuyChip.WidthPx      = 340.0f;
    BuyChip.HeightPx     = 64.0f;
    BuyChip.CapHeightPx  = 17.0f;
    BuyChip.LabelText    = kCoinNames[std::min<std::size_t>(Configuration.ExchangeBuyCoinIndex, 4u)];
    BuyChip.VisualStyle  = CapsuleVisualStyle::ElevatedSurface;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::CycleExchangeBuyCoin, BuyChip);
    AppendLocalText(OutBuffer, Typeface, 960.0f, 146.0f, 10.0f, "You buy", Theme.TextMuted, TextHorizontalAlign::Center, 0.06f);

    // Quantity readout + presets
    char QuantityReadout[64] {};
    std::snprintf(QuantityReadout, sizeof(QuantityReadout), "%.2f %s", Configuration.ExchangeInputQuantity,
                  kCoinNames[std::min<std::size_t>(Configuration.ExchangeSellCoinIndex, 4u)]);
    AppendLocalText(OutBuffer, Typeface, 640.0f, 288.0f, 34.0f, QuantityReadout, Theme.TextPrimary, TextHorizontalAlign::Center, 0.02f);

    struct PresetEntry
    {
        float           CenterX;
        const char*     Label;
        HmiTouchCommand Command;
    };
    static constexpr std::array<PresetEntry, 5u> kPresets {{
        { 260.0f, "25%",  HmiTouchCommand::ExchangePresetQuarter },
        { 450.0f, "50%",  HmiTouchCommand::ExchangePresetHalf },
        { 640.0f, "75%",  HmiTouchCommand::ExchangePresetThreeQuarter },
        { 830.0f, "Max",  HmiTouchCommand::ExchangePresetMaximum },
        { 1020.0f,"Clear",HmiTouchCommand::ExchangeClearInput },
    }};
    for (const PresetEntry& Preset : kPresets)
    {
        CapsuleButtonDescriptor PresetPill {};
        PresetPill.CenterX      = Preset.CenterX;
        PresetPill.CenterY      = 340.0f;
        PresetPill.WidthPx      = 150.0f;
        PresetPill.HeightPx     = 38.0f;
        PresetPill.LabelText    = Preset.Label;
        PresetPill.VisualStyle  = CapsuleVisualStyle::SubtleOutline;
        GraphicalInterfaceWidgets::AppendActionCapsule(
            OutBuffer, &HitRegions_, Typeface, Theme, Preset.Command, PresetPill);
    }

    // 3x2 conversion keypad
    struct KeyEntry
    {
        float           CenterX;
        float           CenterY;
        const char*     Label;
        HmiTouchCommand Command;
    };
    static constexpr std::array<KeyEntry, 6u> kKeypadKeys {{
        { 300.0f, 430.0f, "1", HmiTouchCommand::ExchangeDigit1 },
        { 500.0f, 430.0f, "2", HmiTouchCommand::ExchangeDigit2 },
        { 700.0f, 430.0f, "3", HmiTouchCommand::ExchangeDigit3 },
        { 300.0f, 510.0f, "4", HmiTouchCommand::ExchangeDigit4 },
        { 500.0f, 510.0f, "00", HmiTouchCommand::None },
        { 700.0f, 510.0f, ".", HmiTouchCommand::ExchangeClearInput },
    }};
    for (const KeyEntry& Key : kKeypadKeys)
    {
        CapsuleButtonDescriptor KeyPill {};
        KeyPill.CenterX      = Key.CenterX;
        KeyPill.CenterY      = Key.CenterY;
        KeyPill.WidthPx      = 160.0f;
        KeyPill.HeightPx     = 60.0f;
        KeyPill.CapHeightPx  = 18.0f;
        KeyPill.LabelText    = Key.Label;
        KeyPill.VisualStyle  = CapsuleVisualStyle::ElevatedSurface;
        GraphicalInterfaceWidgets::AppendActionCapsule(
            OutBuffer, &HitRegions_, Typeface, Theme, Key.Command, KeyPill);
    }

    CapsuleButtonDescriptor ExecutePill {};
    ExecutePill.CenterX      = 940.0f;
    ExecutePill.CenterY      = 470.0f;
    ExecutePill.WidthPx      = 300.0f;
    ExecutePill.HeightPx     = 120.0f;
    ExecutePill.CapHeightPx  = 17.0f;
    ExecutePill.LabelText    = "Execute Swap";
    ExecutePill.VisualStyle  = CapsuleVisualStyle::FilledContrast;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::ExchangeExecuteSwap, ExecutePill);

    // Live rainbow spectrum rate chart
    PanelBoxParameters RateChart {};
    RateChart.CenterX        = 940.0f;
    RateChart.CenterY        = 596.0f;
    RateChart.WidthPx        = 300.0f;
    RateChart.HeightPx       = 90.0f;
    RateChart.CornerRadiusPx = 14.0f;
    RateChart.Gradient       = BoxGradientDirection::RainbowSpectrum;
    RateChart.PrimaryColor   = { 1.0f, 1.0f, 1.0f, 0.92f };
    RateChart.SecondaryColor = { 1.0f, 1.0f, 1.0f, 0.92f };
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, RateChart);
    AppendLocalText(OutBuffer, Typeface, 940.0f, 596.0f, 12.0f, "VLT / EPC  +2.41%", { 0.05f, 0.06f, 0.09f, 0.95f }, TextHorizontalAlign::Center, 0.04f);

    AppendLocalText(OutBuffer, Typeface, 300.0f, 596.0f, 11.0f, "Rate feed", Theme.TextSecondary, TextHorizontalAlign::Left, 0.08f);
    AppendLocalText(OutBuffer, Typeface, 300.0f, 624.0f, 9.8f, "CoinGecko mirror  |  15 s cadence", Theme.TextMuted, TextHorizontalAlign::Left, 0.04f);
    AppendLocalText(OutBuffer, Typeface, 300.0f, 650.0f, 9.8f, "Settlement clears instantly on Frontier Ledger", Theme.TextMuted, TextHorizontalAlign::Left, 0.04f);
}

//------------------------------------------------------------------------------------------------------------------------
//                             10. FRONTIEROS MARKETPLACE
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeMarketplacePage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    /*Reading*/,
    const HmiInteractiveConfiguration& Configuration)
{
    GraphicalInterfaceWidgets::AppendWindowHeader(
        OutBuffer, HitRegions_, Typeface, Theme, 1280.0f, "Marketplace v41.2.0", "Featured drops  |  automotive magazines", false);

    static constexpr std::array<SegmentedOptionEntry, 3u> kFilterChips {{
        { "All",      HmiTouchCommand::MarketFilterAll },
        { "Driving",  HmiTouchCommand::MarketFilterDriving },
        { "Media",    HmiTouchCommand::MarketFilterMedia },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 640.0f, 122.0f, 480.0f, 32.0f,
        kFilterChips.data(), kFilterChips.size(),
        std::min<std::size_t>(Configuration.MarketCategoryIndex, 2u), Configuration.HoveredCommand);

    // Featured hero plate (slot 0)
    PanelBoxParameters Hero {};
    Hero.CenterX        = 640.0f;
    Hero.CenterY        = 212.0f;
    Hero.WidthPx        = 1160.0f;
    Hero.HeightPx       = 110.0f;
    Hero.CornerRadiusPx = 18.0f;
    Hero.Gradient       = BoxGradientDirection::VerticalLinear;
    Hero.PrimaryColor   = { 0.13f, 0.10f, 0.28f, 1.0f };
    Hero.SecondaryColor = { 0.30f, 0.14f, 0.42f, 1.0f };
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Hero);
    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::MarketTriggerSlot0, 640.0f, 212.0f, 1160.0f, 110.0f);
    AppendLocalText(OutBuffer, Typeface, 110.0f, 184.0f, 10.0f, "FEATURED", Theme.WarningTint, TextHorizontalAlign::Left, 0.20f);
    AppendLocalText(OutBuffer, Typeface, 110.0f, 216.0f, 20.0f, kMarketplaceSlots[0].Title, { 0.97f, 0.98f, 1.0f, 1.0f }, TextHorizontalAlign::Left, 0.03f);
    char HeroMeta[96] {};
    std::snprintf(HeroMeta, sizeof(HeroMeta), "%s  |  %s  |  %s", kMarketplaceSlots[0].Publisher, kMarketplaceSlots[0].SizeTag, kMarketplaceSlots[0].PriceTag);
    AppendLocalText(OutBuffer, Typeface, 110.0f, 248.0f, 11.0f, HeroMeta, { 0.78f, 0.80f, 0.90f, 0.95f }, TextHorizontalAlign::Left, 0.04f);

    if ((Configuration.MarketInstalledMask & 1u) != 0u)
    {
        AppendLocalText(OutBuffer, Typeface, 1150.0f, 216.0f, 12.0f, "Installed", Theme.PositiveTint, TextHorizontalAlign::Right, 0.06f);
    }
    else if (Configuration.MarketDownloadingSlot == 0)
    {
        AppendLocalPanel(OutBuffer, 1000.0f, 276.0f, 300.0f, 10.0f, 5.0f, { 0.05f, 0.05f, 0.07f, 0.7f }, { 0.05f, 0.05f, 0.07f, 0.7f }, 0.0f);
        AppendLocalPanel(
            OutBuffer, 850.0f + 150.0f * std::clamp(Configuration.MarketDownloadProgress01, 0.02f, 1.0f), 276.0f,
            300.0f * std::clamp(Configuration.MarketDownloadProgress01, 0.02f, 1.0f), 10.0f, 5.0f,
            Theme.AccentPrimary, Theme.AccentPrimary, 0.0f);
    }
    else
    {
        AppendLocalText(OutBuffer, Typeface, 1150.0f, 216.0f, 12.0f, "Install", Theme.AccentSecondary, TextHorizontalAlign::Right, 0.06f);
    }

    // 3 x 4 grid of marketplace cards (slots 1..11)
    for (std::size_t Slot = 1u; Slot < 6u; ++Slot)
    {
        const std::size_t Col = (Slot - 1u) % 3u;
        const std::size_t Row = (Slot - 1u) / 3u;
        const float CardCx = 240.0f + static_cast<float>(Col) * 400.0f;
        const float CardCy = 330.0f + static_cast<float>(Row) * 84.0f;
        const bool  Installed = (Configuration.MarketInstalledMask & (1u << Slot)) != 0u;
        const bool  Downloading = (Configuration.MarketDownloadingSlot == static_cast<int32_t>(Slot));

        AppendLocalPanel(
            OutBuffer, CardCx, CardCy, 360.0f, 76.0f, 14.0f,
            Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.97f } : RgbaColor{ 0.088f, 0.093f, 0.108f, 0.97f },
            Downloading ? Theme.AccentPrimary : Theme.BorderHairline);
        GraphicalInterfaceWidgets::RegisterInteractiveZone(
            &HitRegions_,
            static_cast<HmiTouchCommand>(static_cast<uint32_t>(HmiTouchCommand::MarketTriggerSlot0) + static_cast<uint32_t>(Slot)),
            CardCx, CardCy, 360.0f, 76.0f);
        AppendLocalText(OutBuffer, Typeface, CardCx - 160.0f, CardCy - 16.0f, 12.0f, kMarketplaceSlots[Slot].Title, Theme.TextPrimary, TextHorizontalAlign::Left, 0.03f);
        char CardMeta[96] {};
        std::snprintf(CardMeta, sizeof(CardMeta), "%s  |  %s  |  %s", kMarketplaceSlots[Slot].Publisher, kMarketplaceSlots[Slot].SizeTag, kMarketplaceSlots[Slot].PriceTag);
        AppendLocalText(OutBuffer, Typeface, CardCx - 160.0f, CardCy + 6.0f, 9.4f, CardMeta, Theme.TextMuted, TextHorizontalAlign::Left, 0.03f);

        if (Installed)
        {
            AppendLocalText(OutBuffer, Typeface, CardCx + 150.0f, CardCy + 24.0f, 9.6f, "Installed", Theme.PositiveTint, TextHorizontalAlign::Right, 0.06f);
        }
        else if (Downloading)
        {
            AppendLocalPanel(OutBuffer, CardCx, CardCy + 26.0f, 200.0f, 7.0f, 3.5f, Theme.SurfaceSubtle, Theme.SurfaceSubtle, 0.0f);
            const float Progress = std::clamp(Configuration.MarketDownloadProgress01, 0.03f, 1.0f);
            AppendLocalPanel(
                OutBuffer, CardCx - 100.0f + 100.0f * Progress, CardCy + 26.0f, 200.0f * Progress, 7.0f, 3.5f,
                Theme.AccentPrimary, Theme.AccentPrimary, 0.0f);
            AppendLocalText(OutBuffer, Typeface, CardCx + 150.0f, CardCy - 16.0f, 9.6f, "Downloading", Theme.AccentSecondary, TextHorizontalAlign::Right, 0.06f);
        }
        else
        {
            AppendLocalText(OutBuffer, Typeface, CardCx + 150.0f, CardCy + 24.0f, 9.6f, "Get", Theme.AccentSecondary, TextHorizontalAlign::Right, 0.06f);
        }
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                            11. FRONTIEROS SETTINGS PREFERENCES
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeSettingsPreferencesPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    /*Reading*/,
    const HmiInteractiveConfiguration& Configuration)
{
    const RgbaColor Accent = GraphicalInterfaceWidgets::QueryAmbientAccentTint(Configuration.CabinAmbientColorIndex);

    GraphicalInterfaceWidgets::AppendWindowHeader(
        OutBuffer, HitRegions_, Typeface, Theme, 1280.0f, "Settings v3.7.2", "Graphite shell preferences  |  11 pages", false);

    // Left navigation rail (visual only, mirrors SettingsPageIndex)
    AppendLocalPanel(
        OutBuffer, 200.0f, 400.0f, 280.0f, 480.0f, 18.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f },
        Theme.BorderHairline);
    static constexpr std::array<const char*, 6u> kSettingsPages {{
        "Connection", "Display", "Wallpaper", "Sound", "Vehicle", "About"
    }};
    for (std::size_t Page = 0u; Page < kSettingsPages.size(); ++Page)
    {
        const float RowCy = 176.0f + static_cast<float>(Page) * 62.0f;
        const bool  Active = (Page == static_cast<std::size_t>(std::min<uint32_t>(Configuration.SettingsPageIndex, 5u)));
        if (Active)
        {
            AppendLocalPanel(OutBuffer, 200.0f, RowCy, 250.0f, 48.0f, 12.0f, Theme.SurfaceElevated, Theme.AccentPrimary);
        }
        AppendLocalText(
            OutBuffer, Typeface, 200.0f, RowCy, 13.0f, kSettingsPages[Page],
            Active ? Theme.TextPrimary : Theme.TextSecondary, TextHorizontalAlign::Center, 0.05f);
    }

    // Theme selection cards: Graphite / Black OLED / Light Day
    AppendLocalText(OutBuffer, Typeface, 420.0f, 166.0f, 12.5f, "System Theme", Theme.TextPrimary, TextHorizontalAlign::Left, 0.08f);
    struct ThemeSwatch
    {
        float           CenterX;
        const char*     Name;
        const char*     Detail;
        HmiTouchCommand Command;
        RgbaColor       AccentTint;
    };
    static constexpr std::array<ThemeSwatch, 3u> kThemeSwatches {{
        { 600.0f,  "Graphite",   "Soft dark shell",   HmiTouchCommand::SelectAmbientSwatch0, { 0.055f, 0.055f, 0.065f, 1.0f } },
        { 900.0f,  "Black OLED", "True black canvas", HmiTouchCommand::SelectAmbientSwatch1, { 0.000f, 0.000f, 0.000f, 1.0f } },
        { 1200.0f, "Light Day",  "High-key daylight", HmiTouchCommand::SelectAmbientSwatch2, { 0.933f, 0.933f, 0.945f, 1.0f } },
    }};
    for (const ThemeSwatch& Readout : kThemeSwatches)
    {
        const bool Active = (Configuration.FrontierThemeMode ==
            static_cast<uint8_t>(static_cast<uint32_t>(Readout.Command) - static_cast<uint32_t>(HmiTouchCommand::SelectAmbientSwatch0)));
        AppendLocalPanel(
            OutBuffer, Readout.CenterX, 240.0f, 260.0f, 110.0f, 16.0f,
            Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.97f } : RgbaColor{ 0.088f, 0.093f, 0.108f, 0.97f },
            Active ? Theme.AccentPrimary : Theme.BorderHairline);
        GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, Readout.Command, Readout.CenterX, 240.0f, 260.0f, 110.0f);
        AppendFilledDisc(OutBuffer, Readout.CenterX - 92.0f, 240.0f, 26.0f, Readout.AccentTint);
        AppendRingStroke(OutBuffer, Readout.CenterX - 92.0f, 240.0f, 30.0f, 1.6f, Theme.BorderHairline);
        AppendLocalText(OutBuffer, Typeface, Readout.CenterX + 20.0f, 230.0f, 14.0f, Readout.Name, Theme.TextPrimary, TextHorizontalAlign::Left, 0.05f);
        AppendLocalText(OutBuffer, Typeface, Readout.CenterX + 20.0f, 254.0f, 9.6f, Readout.Detail, Theme.TextMuted, TextHorizontalAlign::Left, 0.04f);
        if (Active)
        {
            AppendLocalText(OutBuffer, Typeface, Readout.CenterX + 108.0f, 286.0f, 9.4f, "Active", Theme.AccentSecondary, TextHorizontalAlign::Left, 0.08f);
        }
    }

    // Ambient accent swatches
    AppendLocalText(OutBuffer, Typeface, 420.0f, 346.0f, 12.5f, "Ambient Accent", Theme.TextPrimary, TextHorizontalAlign::Left, 0.08f);
    for (uint32_t Swatch = 0u; Swatch < 5u; ++Swatch)
    {
        const float SwatchCx = 470.0f + static_cast<float>(Swatch) * 78.0f;
        const HmiTouchCommand SwatchCommand = static_cast<HmiTouchCommand>(
            static_cast<uint32_t>(HmiTouchCommand::SelectAmbientSwatch0) + Swatch);
        GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, SwatchCommand, SwatchCx, 386.0f, 66.0f, 66.0f);
        AppendFilledDisc(OutBuffer, SwatchCx, 386.0f, 20.0f, GraphicalInterfaceWidgets::QueryAmbientAccentTint(Swatch));
        if (Configuration.CabinAmbientColorIndex == static_cast<uint8_t>(Swatch))
        {
            AppendRingStroke(OutBuffer, SwatchCx, 386.0f, 27.0f, 2.2f, Theme.TextPrimary);
        }
    }

    // Preference switches
    struct PreferenceSwitch
    {
        float           CenterX;
        float           CenterY;
        const char*     Title;
        HmiTouchCommand Command;
        bool            Engaged;
    };
    const std::array<PreferenceSwitch, 4u> kPreferences {{
        { 640.0f, 470.0f, "Welcome Carpet",  HmiTouchCommand::ToggleWelcomeCarpet,     Configuration.WelcomeLightCarpetActive },
        { 1040.0f,470.0f, "Night Amber",     HmiTouchCommand::ToggleDaytimeSignature,  Configuration.NightAmberTintActive },
        { 640.0f, 534.0f, "Windshield HUD",  HmiTouchCommand::ToggleWindshieldHud,     Configuration.WindshieldHudEnabled },
        { 1040.0f,534.0f, "Media Shuffle",   HmiTouchCommand::ToggleMediaShuffle,      Configuration.MediaShuffleEnabled },
    }};
    for (const PreferenceSwitch& Pref : kPreferences)
    {
        AppendLocalPanel(
            OutBuffer, Pref.CenterX, Pref.CenterY, 360.0f, 52.0f, 14.0f,
            Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.10f, 0.105f, 0.122f, 0.96f },
            Theme.BorderHairline);
        AppendLocalText(OutBuffer, Typeface, Pref.CenterX - 160.0f, Pref.CenterY, 12.0f, Pref.Title, Theme.TextPrimary, TextHorizontalAlign::Left, 0.04f);
        GraphicalInterfaceWidgets::AppendSwitchControl(
            OutBuffer, &HitRegions_, Theme, Pref.Command, Pref.CenterX + 140.0f, Pref.CenterY, Pref.Engaged,
            Configuration.HoveredCommand == Pref.Command);
    }

    // Master volume slider + factory reset
    AppendLocalText(OutBuffer, Typeface, 420.0f, 592.0f, 11.5f, "Master Volume", Theme.TextSecondary, TextHorizontalAlign::Left, 0.08f);
    char VolumeReadout[8] {};
    std::snprintf(VolumeReadout, sizeof(VolumeReadout), "%u", Configuration.MasterVolumePercent);
    GraphicalInterfaceWidgets::AppendLabeledSlider(
        OutBuffer, &HitRegions_, Typeface, Theme,
        HmiTouchCommand::StepVolumeDown, HmiTouchCommand::StepVolumeUp,
        420.0f, 626.0f, 520.0f, VolumeReadout, "%",
        static_cast<float>(Configuration.MasterVolumePercent) / 100.0f, Accent);

    AppendLocalPanel(OutBuffer, 1120.0f, 626.0f, 240.0f, 42.0f, 14.0f, Theme.SurfaceSubtle, Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 1120.0f, 620.0f, 10.5f, "FrontierOS 3.7.2", Theme.TextSecondary, TextHorizontalAlign::Center, 0.06f);
    AppendLocalText(OutBuffer, Typeface, 1120.0f, 640.0f, 8.8f, "Build 2026.11.30-graphite", Theme.TextMuted, TextHorizontalAlign::Center, 0.04f);
}

//------------------------------------------------------------------------------------------------------------------------
//                             12. FRONTIEROS CONNECT (ONLINE ENDPOINTS)
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeConnectPortalPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    /*Reading*/,
    const HmiInteractiveConfiguration& Configuration)
{
    GraphicalInterfaceWidgets::AppendWindowHeader(
        OutBuffer, HitRegions_, Typeface, Theme, 1280.0f, "Connect v2.4.0", "EOS  |  Photon  |  GameLift  |  Dedicated", false);

    struct EndpointCard
    {
        float           CenterX;
        float           CenterY;
        const char*     Name;
        const char*     Detail;
        HmiTouchCommand Command;
        uint8_t         SelectionIndex;
    };
    static constexpr std::array<EndpointCard, 4u> kEndpoints {{
        { 400.0f, 220.0f, "EOS",        "Epic Online Services  |  24 ms",  HmiTouchCommand::ConnectEndpointEos,       1u },
        { 880.0f, 220.0f, "Photon",     "PUN2 relay  |  31 ms",            HmiTouchCommand::ConnectEndpointPhoton,    2u },
        { 400.0f, 350.0f, "GameLift",   "AWS fleet  |  46 ms",             HmiTouchCommand::ConnectEndpointGameLift,  3u },
        { 880.0f, 350.0f, "Dedicated",  "LAN server  |  4 ms",             HmiTouchCommand::ConnectEndpointDedicated, 4u },
    }};
    for (const EndpointCard& Endpoint : kEndpoints)
    {
        const bool Active = (Configuration.OnlineServerSelection == Endpoint.SelectionIndex);
        AppendLocalPanel(
            OutBuffer, Endpoint.CenterX, Endpoint.CenterY, 440.0f, 106.0f, 18.0f,
            Active ? RgbaColor{ 0.10f, 0.16f, 0.26f, 0.98f }
                   : (Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f }),
            Active ? Theme.AccentPrimary : Theme.BorderHairline);
        GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, Endpoint.Command, Endpoint.CenterX, Endpoint.CenterY, 440.0f, 106.0f);
        AppendLocalText(OutBuffer, Typeface, Endpoint.CenterX - 196.0f, Endpoint.CenterY - 22.0f, 16.0f, Endpoint.Name, Theme.TextPrimary, TextHorizontalAlign::Left, 0.06f);
        AppendLocalText(OutBuffer, Typeface, Endpoint.CenterX - 196.0f, Endpoint.CenterY + 6.0f, 10.5f, Endpoint.Detail, Theme.TextMuted, TextHorizontalAlign::Left, 0.04f);
        if (Active)
        {
            AppendFilledDisc(OutBuffer, Endpoint.CenterX + 190.0f, Endpoint.CenterY - 24.0f, 7.0f, Theme.PositiveTint);
            AppendLocalText(OutBuffer, Typeface, Endpoint.CenterX + 172.0f, Endpoint.CenterY + 14.0f, 10.0f, "Linked", Theme.PositiveTint, TextHorizontalAlign::Right, 0.06f);
        }
        else
        {
            AppendLocalText(OutBuffer, Typeface, Endpoint.CenterX + 172.0f, Endpoint.CenterY + 14.0f, 10.0f, "Link", Theme.TextMuted, TextHorizontalAlign::Right, 0.06f);
        }
    }

    // Lobby ready + disconnect
    AppendLocalPanel(
        OutBuffer, 400.0f, 480.0f, 440.0f, 78.0f, 16.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f },
        Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 230.0f, 468.0f, 12.0f, "Lobby Ready", Theme.TextPrimary, TextHorizontalAlign::Left, 0.06f);
    AppendLocalText(OutBuffer, Typeface, 230.0f, 494.0f, 9.8f, "Broadcast ready state to party", Theme.TextMuted, TextHorizontalAlign::Left, 0.04f);
    GraphicalInterfaceWidgets::AppendSwitchControl(
        OutBuffer, &HitRegions_, Theme, HmiTouchCommand::ToggleOnlineReadyStatus, 790.0f, 480.0f,
        Configuration.OnlineLobbyReadyActive, Configuration.HoveredCommand == HmiTouchCommand::ToggleOnlineReadyStatus);

    CapsuleButtonDescriptor DisconnectPill {};
    DisconnectPill.CenterX      = 880.0f;
    DisconnectPill.CenterY      = 480.0f;
    DisconnectPill.WidthPx      = 440.0f;
    DisconnectPill.HeightPx     = 62.0f;
    DisconnectPill.LabelText    = "Disconnect Endpoint";
    DisconnectPill.VisualStyle  = CapsuleVisualStyle::SubtleOutline;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::DisconnectOnlineEndpoint, DisconnectPill);

    // Session statistics rail
    AppendLocalPanel(
        OutBuffer, 640.0f, 580.0f, 1160.0f, 118.0f, 18.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.078f, 0.083f, 0.098f, 0.96f },
        Theme.BorderHairline);
    struct ConnectStat
    {
        float       CenterX;
        const char* Readout;
        const char* Label;
    };
    static constexpr std::array<ConnectStat, 5u> kConnectStats {{
        { 190.0f, "24 ms",   "Round trip" },
        { 430.0f, "64 Hz",   "Server tick" },
        { 670.0f, "0.0 %",   "Packet loss" },
        { 910.0f, "EU-WEST", "Region" },
        { 1150.0f,"4 / 8",   "Party slots" },
    }};
    for (const ConnectStat& Stat : kConnectStats)
    {
        AppendLocalText(OutBuffer, Typeface, Stat.CenterX, 566.0f, 16.0f, Stat.Readout, Theme.AccentSecondary, TextHorizontalAlign::Center, 0.04f);
        AppendLocalText(OutBuffer, Typeface, Stat.CenterX, 594.0f, 9.6f, Stat.Label, Theme.TextMuted, TextHorizontalAlign::Center, 0.08f);
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                              13. FRONTIEROS WALLET FINANCE
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeWalletFinancePage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    /*Reading*/,
    const HmiInteractiveConfiguration& Configuration)
{
    GraphicalInterfaceWidgets::AppendWindowHeader(
        OutBuffer, HitRegions_, Typeface, Theme, 1280.0f, "Wallet v1.0.0", "Frontier Pay  |  tiers & digital funds", false);

    static constexpr std::array<SegmentedOptionEntry, 3u> kSections {{
        { "Wallet",  HmiTouchCommand::SelectWalletSection0 },
        { "Cards",   HmiTouchCommand::SelectWalletSection1 },
        { "History", HmiTouchCommand::SelectWalletSection2 },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 640.0f, 122.0f, 540.0f, 32.0f,
        kSections.data(), kSections.size(),
        std::min<std::size_t>(Configuration.WalletSectionTab, 2u), Configuration.HoveredCommand);

    static constexpr std::array<const char*, 4u> kTierNames {{ "Carbon", "Titanium", "Aurum", "Iridium" }};

    // Frontier Pay plate visual
    PanelBoxParameters PayCard {};
    PayCard.CenterX        = 400.0f;
    PayCard.CenterY        = 290.0f;
    PayCard.WidthPx        = 560.0f;
    PayCard.HeightPx       = 240.0f;
    PayCard.CornerRadiusPx = 26.0f;
    PayCard.Gradient       = BoxGradientDirection::VerticalLinear;
    PayCard.PrimaryColor   = { 0.16f, 0.18f, 0.24f, 0.99f };
    PayCard.SecondaryColor = { 0.30f, 0.24f, 0.42f, 0.99f };
    ModularGaugeComponents::AppendRoundedPanel(OutBuffer, PayCard);
    AppendLocalText(OutBuffer, Typeface, 160.0f, 216.0f, 13.0f, "FRONTIER PAY", { 0.86f, 0.88f, 0.95f, 0.95f }, TextHorizontalAlign::Left, 0.24f);
    AppendLocalText(OutBuffer, Typeface, 160.0f, 268.0f, 22.0f, kTierNames[std::min<std::size_t>(Configuration.WalletTierSelection, 3u)], { 0.97f, 0.98f, 1.0f, 1.0f }, TextHorizontalAlign::Left, 0.10f);
    AppendLocalText(OutBuffer, Typeface, 160.0f, 330.0f, 17.0f, "5412  ••••  ••••  4471", { 0.82f, 0.85f, 0.93f, 0.95f }, TextHorizontalAlign::Left, 0.14f);
    AppendLocalText(OutBuffer, Typeface, 160.0f, 396.0f, 11.0f, "VALID THRU 11/30  |  VRV KOVAC", { 0.62f, 0.66f, 0.76f, 0.92f }, TextHorizontalAlign::Left, 0.10f);
    AppendRingStroke(OutBuffer, 660.0f, 240.0f, 34.0f, 3.0f, { 1.0f, 0.84f, 0.35f, 0.9f });
    AppendRingStroke(OutBuffer, 700.0f, 240.0f, 34.0f, 3.0f, { 0.90f, 0.90f, 0.95f, 0.9f });

    // Tier selector
    static constexpr std::array<SegmentedOptionEntry, 4u> kTierOptions {{
        { "Carbon",   HmiTouchCommand::SelectWalletTier0 },
        { "Titanium", HmiTouchCommand::SelectWalletTier1 },
        { "Aurum",    HmiTouchCommand::SelectWalletTier2 },
        { "Iridium",  HmiTouchCommand::SelectWalletTier3 },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 400.0f, 440.0f, 540.0f, 34.0f,
        kTierOptions.data(), kTierOptions.size(),
        std::min<std::size_t>(Configuration.WalletTierSelection, 3u), Configuration.HoveredCommand);

    // Deposit capsule
    CapsuleButtonDescriptor DepositPill {};
    DepositPill.CenterX      = 400.0f;
    DepositPill.CenterY      = 506.0f;
    DepositPill.WidthPx      = 540.0f;
    DepositPill.HeightPx     = 48.0f;
    DepositPill.LabelText    = "Deposit $500 Demo Funds";
    DepositPill.VisualStyle  = CapsuleVisualStyle::FilledContrast;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::WalletDepositDemoFunds, DepositPill);

    // Digital fund balances
    AppendLocalPanel(
        OutBuffer, 990.0f, 290.0f, 500.0f, 240.0f, 18.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f },
        Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 770.0f, 196.0f, 13.0f, "Digital Funds", Theme.TextPrimary, TextHorizontalAlign::Left, 0.08f);

    struct FundEntry
    {
        float       CenterY;
        const char* Symbol;
        const char* Amount;
        RgbaColor   Tint;
    };
    char EpcAmount[32] {};
    std::snprintf(EpcAmount, sizeof(EpcAmount), "%d EPC", Configuration.WalletEpicCoinBalance);
    char PigmentAmount[32] {};
    std::snprintf(PigmentAmount, sizeof(PigmentAmount), "%d PGM", Configuration.WalletPigmentBalance);
    char VoltAmount[32] {};
    std::snprintf(VoltAmount, sizeof(VoltAmount), "%.1f VLT", Configuration.WalletVoltCoinBalance);
    char FiatAmount[32] {};
    std::snprintf(FiatAmount, sizeof(FiatAmount), "$%.2f", Configuration.WalletBalanceDollars);
    static constexpr std::array<FundEntry, 4u> kFunds {{
        { 250.0f, "Epic Coin",  "",        { 0.55f, 0.36f, 0.93f, 1.0f } },
        { 310.0f, "Pigment",    "",        { 0.24f, 0.57f, 1.00f, 1.0f } },
        { 370.0f, "Voltcoin",   "",        { 0.24f, 0.86f, 0.52f, 1.0f } },
        { 430.0f, "Fiat",       "",        { 1.00f, 0.82f, 0.25f, 1.0f } },
    }};
    const char* kFundAmounts[4] { EpcAmount, PigmentAmount, VoltAmount, FiatAmount };
    for (std::size_t Fund = 0u; Fund < kFunds.size(); ++Fund)
    {
        AppendFilledDisc(OutBuffer, 800.0f, kFunds[Fund].CenterY, 9.0f, kFunds[Fund].Tint);
        AppendLocalText(OutBuffer, Typeface, 824.0f, kFunds[Fund].CenterY, 12.5f, kFunds[Fund].Symbol, Theme.TextPrimary, TextHorizontalAlign::Left, 0.05f);
        AppendLocalText(OutBuffer, Typeface, 1440.0f, kFunds[Fund].CenterY, 13.5f, kFundAmounts[Fund], Theme.TextPrimary, TextHorizontalAlign::Right, 0.04f);
        if (Fund + 1u < kFunds.size())
        {
            ModularGaugeComponents::AppendOrientedBar(
                OutBuffer, 790.0f, kFunds[Fund].CenterY + 26.0f, 1170.0f, kFunds[Fund].CenterY + 26.0f, 1.0f, Theme.BorderHairline, 0.5f);
        }
    }

    // Account tier perks
    AppendLocalPanel(
        OutBuffer, 990.0f, 506.0f, 500.0f, 110.0f, 18.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.078f, 0.083f, 0.098f, 0.96f },
        Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 770.0f, 468.0f, 11.5f, "Tier Perks", Theme.TextSecondary, TextHorizontalAlign::Left, 0.08f);
    AppendLocalText(OutBuffer, Typeface, 770.0f, 500.0f, 10.5f, "Priority charging bays  |  Track-day insurance", Theme.TextMuted, TextHorizontalAlign::Left, 0.04f);
    AppendLocalText(OutBuffer, Typeface, 770.0f, 528.0f, 10.5f, "Concierge detailing  |  Geo-fence valet", Theme.TextMuted, TextHorizontalAlign::Left, 0.04f);

    char WalletTotal[64] {};
    std::snprintf(WalletTotal, sizeof(WalletTotal), "Household float  $%.2f", Configuration.WalletBalanceDollars);
    AppendLocalText(OutBuffer, Typeface, 640.0f, 622.0f, 12.0f, WalletTotal, Theme.AccentSecondary, TextHorizontalAlign::Center, 0.05f);
}

//------------------------------------------------------------------------------------------------------------------------
//                           14. FRONTIEROS ENERGY POWERTRAIN
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeEnergyPowertrainPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    Reading,
    const HmiInteractiveConfiguration& Configuration)
{
    GraphicalInterfaceWidgets::AppendWindowHeader(
        OutBuffer, HitRegions_, Typeface, Theme, 1280.0f, "Energy v1.0.0", "Powertrain  |  charging  |  Voltcoin fill", false);

    static constexpr std::array<SegmentedOptionEntry, 4u> kPowertrainOptions {{
        { "Gas",     HmiTouchCommand::SelectPowertrainGas },
        { "Diesel",  HmiTouchCommand::SelectPowertrainDiesel },
        { "Hybrid",  HmiTouchCommand::SelectPowertrainHybrid },
        { "Electric",HmiTouchCommand::SelectPowertrainElectric },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 640.0f, 122.0f, 680.0f, 34.0f,
        kPowertrainOptions.data(), kPowertrainOptions.size(),
        std::min<std::size_t>(Configuration.EnergyPowertrainMode, 3u), Configuration.HoveredCommand);

    // Seven digital gauges
    struct EnergyGauge
    {
        float       CenterX;
        const char* Readout;
        const char* Label;
        float       Fill01;
        RgbaColor   Tint;
    };
    char BatteryReadout[24] {};
    std::snprintf(BatteryReadout, sizeof(BatteryReadout), "%d %%", static_cast<int>(std::lround(Reading.FuelFraction01 * 100.0f)));
    char RangeReadout[24] {};
    std::snprintf(RangeReadout, sizeof(RangeReadout), "%d km", static_cast<int>(std::lround(Reading.EstimatedRangeKm)));
    char MotorReadout[24] {};
    std::snprintf(MotorReadout, sizeof(MotorReadout), "%d C", static_cast<int>(std::lround(Reading.OilTempCelsius)));
    char TargetReadout[24] {};
    std::snprintf(TargetReadout, sizeof(TargetReadout), "%u %%", Configuration.EnergyTargetChargePct);
    static constexpr std::array<EnergyGauge, 7u> kGauges {{
        { 130.0f,  "", "State of charge", 0.78f, { 0.24f, 0.86f, 0.52f, 1.0f } },
        { 310.0f,  "", "Range",           0.68f, { 0.24f, 0.57f, 1.00f, 1.0f } },
        { 490.0f,  "", "Consumption",     0.42f, { 1.00f, 0.82f, 0.25f, 1.0f } },
        { 670.0f,  "", "Motor temp",      0.55f, { 1.00f, 0.45f, 0.30f, 1.0f } },
        { 850.0f,  "", "Regen flow",      0.33f, { 0.24f, 0.86f, 0.52f, 1.0f } },
        { 1030.0f, "", "Inverter",        0.48f, { 0.55f, 0.36f, 0.93f, 1.0f } },
        { 1210.0f, "", "Target",          0.90f, { 0.24f, 0.57f, 1.00f, 1.0f } },
    }};
    static constexpr std::array<const char*, 7u> kGaugeValues {{
        "", "", "", "", "", "", ""
    }};
    for (std::size_t Gauge = 0u; Gauge < kGauges.size(); ++Gauge)
    {
        const float GaugeCx = kGauges[Gauge].CenterX;
        AppendLocalPanel(
            OutBuffer, GaugeCx, 250.0f, 164.0f, 150.0f, 16.0f,
            Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f },
            Theme.BorderHairline);

        const char* ValueText = kGaugeValues[Gauge];
        if (Gauge == 0u)      ValueText = BatteryReadout;
        else if (Gauge == 1u) ValueText = RangeReadout;
        else if (Gauge == 3u) ValueText = MotorReadout;
        else if (Gauge == 6u) ValueText = TargetReadout;
        else if (Gauge == 2u) ValueText = "17.4";
        else if (Gauge == 4u) ValueText = "42 kW";
        else                  ValueText = "61 C";

        AppendLocalText(OutBuffer, Typeface, GaugeCx, 222.0f, 19.0f, ValueText, Theme.TextPrimary, TextHorizontalAlign::Center, 0.03f);
        AppendLocalText(OutBuffer, Typeface, GaugeCx, 252.0f, 9.6f, kGauges[Gauge].Label, Theme.TextMuted, TextHorizontalAlign::Center, 0.05f);
        AppendLocalPanel(OutBuffer, GaugeCx, 296.0f, 128.0f, 10.0f, 5.0f, Theme.SurfaceSubtle, Theme.SurfaceSubtle, 0.0f);
        AppendLocalPanel(
            OutBuffer, GaugeCx - 64.0f + 64.0f * kGauges[Gauge].Fill01, 296.0f, 128.0f * kGauges[Gauge].Fill01, 10.0f, 5.0f,
            kGauges[Gauge].Tint, kGauges[Gauge].Tint, 0.0f);
        AppendRingStroke(OutBuffer, GaugeCx, 352.0f, 26.0f, 5.0f, kGauges[Gauge].Tint);
        AppendFilledDisc(OutBuffer, GaugeCx, 352.0f, 16.0f, Theme.SurfaceElevated);
    }

    // Charger selector + charge limit
    static constexpr std::array<SegmentedOptionEntry, 4u> kChargerOptions {{
        { "Home",       HmiTouchCommand::SelectChargerOption0 },
        { "Public AC",  HmiTouchCommand::SelectChargerOption1 },
        { "DC 150 kW",  HmiTouchCommand::SelectChargerOption2 },
        { "Ultra 800V", HmiTouchCommand::SelectChargerOption3 },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 400.0f, 440.0f, 620.0f, 34.0f,
        kChargerOptions.data(), kChargerOptions.size(),
        std::min<std::size_t>(Configuration.EnergyChargerSelection, 3u), Configuration.HoveredCommand);

    char LimitReadout[24] {};
    std::snprintf(LimitReadout, sizeof(LimitReadout), "%u", Configuration.EnergyTargetChargePct);
    GraphicalInterfaceWidgets::AppendLabeledSlider(
        OutBuffer, &HitRegions_, Typeface, Theme,
        HmiTouchCommand::StepChargeLimitDown, HmiTouchCommand::StepChargeLimitUp,
        90.0f, 516.0f, 620.0f, LimitReadout, "%",
        (static_cast<float>(Configuration.EnergyTargetChargePct) - 50.0f) / 50.0f, Theme.PositiveTint);
    AppendLocalText(OutBuffer, Typeface, 400.0f, 486.0f, 10.5f, "Charge Limit", Theme.TextSecondary, TextHorizontalAlign::Center, 0.08f);

    // Charging session control
    CapsuleButtonDescriptor ChargePill {};
    ChargePill.CenterX      = 1080.0f;
    ChargePill.CenterY      = 516.0f;
    ChargePill.WidthPx      = 360.0f;
    ChargePill.HeightPx     = 54.0f;
    ChargePill.LabelText    = Configuration.EnergyChargingSessionActive ? "Stop Charging Session" : "Start Charging Session";
    ChargePill.VisualStyle  = Configuration.EnergyChargingSessionActive
        ? CapsuleVisualStyle::TintedAccent : CapsuleVisualStyle::FilledContrast;
    ChargePill.AccentTint   = Theme.PositiveTint;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::TriggerChargingSession, ChargePill);

    // Voltcoin fill + live session line
    AppendLocalPanel(
        OutBuffer, 640.0f, 610.0f, 1160.0f, 74.0f, 16.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.078f, 0.083f, 0.098f, 0.96f },
        Theme.BorderHairline);
    char SessionLine[112] {};
    if (Configuration.EnergyChargingSessionActive)
    {
        std::snprintf(
            SessionLine, sizeof(SessionLine), "Charging at 148 kW  |  %.1f minutes to %u %%  |  session live",
            42.0, Configuration.EnergyTargetChargePct);
    }
    else
    {
        std::snprintf(
            SessionLine, sizeof(SessionLine), "Idle  |  target %u %%  |  connector locked at bay 3",
            Configuration.EnergyTargetChargePct);
    }
    AppendLocalText(OutBuffer, Typeface, 640.0f, 610.0f, 12.0f, SessionLine,
                    Configuration.EnergyChargingSessionActive ? Theme.PositiveTint : Theme.TextSecondary,
                    TextHorizontalAlign::Center, 0.04f);
}

//------------------------------------------------------------------------------------------------------------------------
//                            15. FRONTIEROS COCKPIT CLUSTER SELECTOR
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeCockpitClusterPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    Reading,
    const HmiInteractiveConfiguration& Configuration)
{
    GraphicalInterfaceWidgets::AppendWindowHeader(
        OutBuffer, HitRegions_, Typeface, Theme, 1280.0f, "Cockpit v1.0.0", "Live 5-cluster GPU selector  |  display controls", false);

    static constexpr std::array<SegmentedOptionEntry, 3u> kModes {{
        { "Live",  HmiTouchCommand::SelectCockpitModeLive },
        { "Sweep", HmiTouchCommand::SelectCockpitModeSweep },
        { "Idle",  HmiTouchCommand::SelectCockpitModeIdle },
    }};
    GraphicalInterfaceWidgets::AppendSegmentedTrack(
        OutBuffer, &HitRegions_, Typeface, Theme, 640.0f, 122.0f, 540.0f, 34.0f,
        kModes.data(), kModes.size(),
        std::min<std::size_t>(Configuration.CockpitPreviewMode, 2u), Configuration.HoveredCommand);

    // Concentric sport dial preview
    AppendLocalPanel(
        OutBuffer, 400.0f, 400.0f, 660.0f, 460.0f, 20.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.070f, 0.075f, 0.090f, 0.97f },
        Theme.BorderHairline);

    RadialArcParameters DialTrack {};
    DialTrack.CenterX       = 400.0f;
    DialTrack.CenterY       = 400.0f;
    DialTrack.InnerRadiusPx = 128.0f;
    DialTrack.OuterRadiusPx = 152.0f;
    DialTrack.StartAngleRad = PiConst * 0.75f;
    DialTrack.SweepAngleRad = PiConst * 1.5f;
    DialTrack.StartColor    = { 0.16f, 0.17f, 0.20f, 1.0f };
    DialTrack.EndColor      = { 0.16f, 0.17f, 0.20f, 1.0f };
    ModularGaugeComponents::AppendRadialArc(OutBuffer, DialTrack);

    const float Rpm01 = std::clamp(Reading.EngineRpm / std::max(1.0f, Reading.RedlineRpm), 0.01f, 1.0f);
    RadialArcParameters DialActive {};
    DialActive.CenterX       = 400.0f;
    DialActive.CenterY       = 400.0f;
    DialActive.InnerRadiusPx = 128.0f;
    DialActive.OuterRadiusPx = 152.0f;
    DialActive.StartAngleRad = PiConst * 0.75f;
    DialActive.SweepAngleRad = PiConst * 1.5f * Rpm01;
    DialActive.StartColor    = Theme.AccentPrimary;
    DialActive.EndColor      = Theme.CriticalTint;
    ModularGaugeComponents::AppendRadialArc(OutBuffer, DialActive);

    for (int Tick = 0; Tick <= 20; ++Tick)
    {
        const float Angle = PiConst * 0.75f + PiConst * 1.5f * (static_cast<float>(Tick) / 20.0f);
        const float CosA = std::cos(Angle);
        const float SinA = std::sin(Angle);
        ModularGaugeComponents::AppendOrientedBar(
            OutBuffer,
            400.0f + CosA * 116.0f, 400.0f + SinA * 116.0f,
            400.0f + CosA * 124.0f, 400.0f + SinA * 124.0f,
            (Tick % 5 == 0) ? 3.0f : 1.6f, Theme.TextSecondary, 1.0f);
    }

    char DialSpeed[32] {};
    std::snprintf(DialSpeed, sizeof(DialSpeed), "%d", static_cast<int>(std::lround(Reading.SpeedKph)));
    AppendLocalText(OutBuffer, Typeface, 400.0f, 388.0f, 54.0f, DialSpeed, Theme.TextPrimary, TextHorizontalAlign::Center, 0.02f);
    AppendLocalText(OutBuffer, Typeface, 400.0f, 434.0f, 12.0f, "km/h", Theme.TextMuted, TextHorizontalAlign::Center, 0.14f);
    char DialGear[32] {};
    if (Reading.ActiveGear < 0)
    {
        std::snprintf(DialGear, sizeof(DialGear), "R");
    }
    else if (Reading.ActiveGear == 0)
    {
        std::snprintf(DialGear, sizeof(DialGear), "N");
    }
    else
    {
        std::snprintf(DialGear, sizeof(DialGear), "GEAR %d", Reading.ActiveGear);
    }
    AppendLocalText(OutBuffer, Typeface, 400.0f, 508.0f, 14.0f, DialGear, Theme.AccentSecondary, TextHorizontalAlign::Center, 0.12f);
    char DialRpm[48] {};
    std::snprintf(DialRpm, sizeof(DialRpm), "%d rpm  |  redline %d", static_cast<int>(std::lround(Reading.EngineRpm)), static_cast<int>(std::lround(Reading.RedlineRpm)));
    AppendLocalText(OutBuffer, Typeface, 400.0f, 548.0f, 11.0f, DialRpm, Theme.TextMuted, TextHorizontalAlign::Center, 0.04f);

    const char* ModeLabel = "Live rendering";
    if (Configuration.CockpitPreviewMode == 1u) ModeLabel = "Calibration sweep";
    else if (Configuration.CockpitPreviewMode == 2u) ModeLabel = "Idle standby";
    AppendLocalText(OutBuffer, Typeface, 400.0f, 620.0f, 11.5f, ModeLabel, Theme.TextSecondary, TextHorizontalAlign::Center, 0.08f);

    // Cluster theme selector rail
    AppendLocalPanel(
        OutBuffer, 1000.0f, 400.0f, 520.0f, 460.0f, 20.0f,
        Theme.LightAppearance ? RgbaColor{ 1.0f, 1.0f, 1.0f, 0.96f } : RgbaColor{ 0.085f, 0.090f, 0.105f, 0.96f },
        Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 770.0f, 200.0f, 13.0f, "Cluster Themes", Theme.TextPrimary, TextHorizontalAlign::Left, 0.08f);

    static constexpr std::array<const char*, 5u> kClusterThemes {{
        "Sport Chrono G-Force", "Apex Hockey Ribbon", "Luxury Filigree", "Cobalt Dual Dial", "Grand Tourer Quad"
    }};
    for (std::size_t Cluster = 0u; Cluster < kClusterThemes.size(); ++Cluster)
    {
        const float RowCy = 260.0f + static_cast<float>(Cluster) * 66.0f;
        const bool  Active = (Configuration.ClusterTheme == static_cast<ClusterDesignTheme>(Cluster));
        AppendLocalPanel(
            OutBuffer, 1000.0f, RowCy, 470.0f, 54.0f, 13.0f,
            Active ? RgbaColor{ 0.16f, 0.20f, 0.30f, 1.0f }
                   : (Theme.LightAppearance ? RgbaColor{ 0.96f, 0.965f, 0.975f, 1.0f } : RgbaColor{ 0.10f, 0.105f, 0.122f, 1.0f }),
            Active ? Theme.AccentPrimary : Theme.BorderHairline);
        GraphicalInterfaceWidgets::RegisterInteractiveZone(
            &HitRegions_,
            static_cast<HmiTouchCommand>(static_cast<uint32_t>(HmiTouchCommand::ThemeSelectCluster0) + static_cast<uint32_t>(Cluster)),
            1000.0f, RowCy, 470.0f, 54.0f);
        AppendLocalText(
            OutBuffer, Typeface, 1000.0f, RowCy, 12.5f, kClusterThemes[Cluster],
            Active ? Theme.TextPrimary : Theme.TextSecondary, TextHorizontalAlign::Center, 0.05f);
    }

    // Dashboard widget layout cycler
    CapsuleButtonDescriptor DashPill {};
    DashPill.CenterX      = 1000.0f;
    DashPill.CenterY      = 616.0f;
    DashPill.WidthPx      = 470.0f;
    DashPill.HeightPx     = 46.0f;
    DashPill.LabelText    = "Cycle Dashboard Widgets";
    DashPill.VisualStyle  = CapsuleVisualStyle::ElevatedSurface;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::ThemeCycleDashWidgets, DashPill);
}

//------------------------------------------------------------------------------------------------------------------------
//                             16. FRONTIEROS GALLERY VIEWER
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeGalleryViewerPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    /*Reading*/,
    const HmiInteractiveConfiguration& Configuration)
{
    GraphicalInterfaceWidgets::AppendWindowHeader(
        OutBuffer, HitRegions_, Typeface, Theme, 1280.0f, "Gallery v1.0.0", "Studio captures  |  vehicle photography", false);

    struct GalleryTile
    {
        float       CenterX;
        float       CenterY;
        const char* Caption;
        RgbaColor   TintA;
        RgbaColor   TintB;
    };
    static constexpr std::array<GalleryTile, 8u> kTiles {{
        { 240.0f, 220.0f, "Apex GT studio",   { 0.14f, 0.18f, 0.30f, 1.0f }, { 0.30f, 0.24f, 0.48f, 1.0f } },
        { 560.0f, 220.0f, "Touge night run",   { 0.10f, 0.22f, 0.26f, 1.0f }, { 0.16f, 0.42f, 0.48f, 1.0f } },
        { 880.0f, 220.0f, "Rim macro",         { 0.24f, 0.20f, 0.14f, 1.0f }, { 0.52f, 0.40f, 0.22f, 1.0f } },
        { 1200.0f,220.0f, "Cabin ambient",     { 0.26f, 0.14f, 0.24f, 1.0f }, { 0.52f, 0.26f, 0.44f, 1.0f } },
        { 240.0f, 440.0f, "Sunset silhouette", { 0.32f, 0.18f, 0.12f, 1.0f }, { 0.72f, 0.42f, 0.20f, 1.0f } },
        { 560.0f, 440.0f, "Rain slick tarmac", { 0.12f, 0.14f, 0.20f, 1.0f }, { 0.26f, 0.32f, 0.44f, 1.0f } },
        { 880.0f, 440.0f, "Brake glow",        { 0.30f, 0.10f, 0.10f, 1.0f }, { 0.70f, 0.26f, 0.18f, 1.0f } },
        { 1200.0f,440.0f, "Welcome carpet",    { 0.16f, 0.12f, 0.30f, 1.0f }, { 0.36f, 0.26f, 0.58f, 1.0f } },
    }};

    for (std::size_t Tile = 0u; Tile < kTiles.size(); ++Tile)
    {
        const bool Selectable = (Tile < 5u);
        const bool Active = Selectable &&
            (Configuration.StorageSelectedSlot == static_cast<uint8_t>(Tile));
        PanelBoxParameters Sheet {};
        Sheet.CenterX        = kTiles[Tile].CenterX;
        Sheet.CenterY        = kTiles[Tile].CenterY;
        Sheet.WidthPx        = 288.0f;
        Sheet.HeightPx       = 176.0f;
        Sheet.CornerRadiusPx = 18.0f;
        Sheet.BorderThicknessPx = Active ? 2.0f : 1.0f;
        Sheet.Gradient       = BoxGradientDirection::VerticalLinear;
        Sheet.PrimaryColor   = kTiles[Tile].TintA;
        Sheet.SecondaryColor = kTiles[Tile].TintB;
        ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Sheet);

        if (Selectable)
        {
            GraphicalInterfaceWidgets::RegisterInteractiveZone(
                &HitRegions_,
                static_cast<HmiTouchCommand>(static_cast<uint32_t>(HmiTouchCommand::StorageSelectSlot0) + static_cast<uint32_t>(Tile)),
                kTiles[Tile].CenterX, kTiles[Tile].CenterY, 288.0f, 176.0f);
        }
        if (Active)
        {
            AppendRingStroke(OutBuffer, kTiles[Tile].CenterX, kTiles[Tile].CenterY, 96.0f, 3.0f, Theme.AccentPrimary);
        }

        // Backdrop edge + subject silhouette so each tile reads as a photograph
        ModularGaugeComponents::AppendOrientedBar(
            OutBuffer,
            kTiles[Tile].CenterX - 130.0f, kTiles[Tile].CenterY + 18.0f,
            kTiles[Tile].CenterX + 130.0f, kTiles[Tile].CenterY + 18.0f,
            1.4f, { 1.0f, 1.0f, 1.0f, 0.28f }, 0.7f);
        AppendFilledDisc(OutBuffer, kTiles[Tile].CenterX + 84.0f, kTiles[Tile].CenterY - 44.0f, 16.0f, { 1.0f, 0.92f, 0.72f, 0.85f });
        AppendLocalText(
            OutBuffer, Typeface, kTiles[Tile].CenterX, kTiles[Tile].CenterY + 58.0f, 11.5f, kTiles[Tile].Caption,
            { 0.95f, 0.96f, 0.99f, 0.96f }, TextHorizontalAlign::Center, 0.05f);
        AppendLocalText(
            OutBuffer, Typeface, kTiles[Tile].CenterX, kTiles[Tile].CenterY + 78.0f, 9.2f, "10:24  |  48 MP",
            { 0.72f, 0.76f, 0.86f, 0.85f }, TextHorizontalAlign::Center, 0.06f);
    }

    // Set-as-wallpaper command + count
    CapsuleButtonDescriptor WallpaperPill {};
    WallpaperPill.CenterX      = 400.0f;
    WallpaperPill.CenterY      = 606.0f;
    WallpaperPill.WidthPx      = 460.0f;
    WallpaperPill.HeightPx     = 48.0f;
    WallpaperPill.LabelText    = Configuration.CarHomeWallpaperActive ? "Home Wallpaper Assigned" : "Set Selected As Home Wallpaper";
    WallpaperPill.VisualStyle  = Configuration.CarHomeWallpaperActive
        ? CapsuleVisualStyle::TintedAccent : CapsuleVisualStyle::FilledContrast;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::ToggleWelcomeCarpet, WallpaperPill);

    AppendLocalText(OutBuffer, Typeface, 900.0f, 606.0f, 12.0f, "8 captures  |  synced to cloud", Theme.TextSecondary, TextHorizontalAlign::Left, 0.05f);
    AppendLocalText(OutBuffer, Typeface, 900.0f, 632.0f, 9.8f, "Studio renders refresh after every Paint apply", Theme.TextMuted, TextHorizontalAlign::Left, 0.04f);
}

//------------------------------------------------------------------------------------------------------------------------
//                                17. RECENT APPS OVERVIEW
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeRecentOverviewPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    /*Reading*/,
    const HmiInteractiveConfiguration& Configuration)
{
    AppendLocalText(
        OutBuffer, Typeface, 64.0f, 76.0f, 14.0f, "Recent applications",
        { 0.95f, 0.96f, 0.99f, 1.0f }, TextHorizontalAlign::Left, 0.12f);

    struct RecentEntry
    {
        FrontierAppIconKind IconKind;
        const char*         Title;
        const char*         Caption;
        HmiTouchCommand     Command;
    };
    static constexpr std::array<RecentEntry, 4u> kRecents {{
        { FrontierAppIconKind::Paint,     "Paint",      "Skins, zones & live turntable", HmiTouchCommand::LaunchCarCustomizerApp },
        { FrontierAppIconKind::Messages,  "Messages",   "Crew threads, calls & quick sends", HmiTouchCommand::LaunchMessagingApp },
        { FrontierAppIconKind::Marketplace,"Market",    "Featured drops & magazines",    HmiTouchCommand::LaunchApplicationMarket },
        { FrontierAppIconKind::Tune,      "Tune",       "8-bench dyno & chassis setup",  HmiTouchCommand::SelectPageDynamics },
    }};

    for (std::size_t Idx = 0u; Idx < kRecents.size(); ++Idx)
    {
        const float Cx      = 186.0f + static_cast<float>(Idx) * 302.0f;
        const float Cy      = 338.0f;
        const bool  Hovered = (Configuration.HoveredCommand == kRecents[Idx].Command);

        GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, kRecents[Idx].Command, Cx, Cy, 276.0f, 388.0f);

        CircularIconDescriptor HeaderIcon {};
        HeaderIcon.CenterX    = Cx - 106.0f;
        HeaderIcon.CenterY    = 136.0f;
        HeaderIcon.DiameterPx = 34.0f;
        HeaderIcon.IconKind   = kRecents[Idx].IconKind;
        GraphicalInterfaceWidgets::AppendCircularAppIcon(
            OutBuffer, nullptr, Typeface, Theme, HmiTouchCommand::None, HeaderIcon);
        AppendLocalText(
            OutBuffer, Typeface, Cx - 76.0f, 136.0f, 11.8f, kRecents[Idx].Title,
            { 0.95f, 0.96f, 0.99f, 1.0f }, TextHorizontalAlign::Left, 0.10f);

        PanelBoxParameters PreviewSheet {};
        PreviewSheet.CenterX            = Cx;
        PreviewSheet.CenterY            = 358.0f;
        PreviewSheet.WidthPx            = 276.0f;
        PreviewSheet.HeightPx           = 356.0f;
        PreviewSheet.CornerRadiusPx     = 26.0f;
        PreviewSheet.BorderThicknessPx  = Hovered ? 1.8f : 1.0f;
        PreviewSheet.Gradient           = BoxGradientDirection::VerticalLinear;
        PreviewSheet.PrimaryColor       = { 0.10f, 0.12f, 0.18f, 0.96f };
        PreviewSheet.SecondaryColor     = Hovered ? Theme.AccentPrimary : RgbaColor{ 0.07f, 0.09f, 0.14f, 0.98f };
        ModularGaugeComponents::AppendRoundedPanel(OutBuffer, PreviewSheet);

        // Miniature page preview inside the sheet
        AppendLocalPanel(OutBuffer, Cx, 268.0f, 244.0f, 96.0f, 12.0f, { 0.16f, 0.20f, 0.30f, 0.9f }, { 0.30f, 0.36f, 0.48f, 0.5f });
        AppendFilledDisc(OutBuffer, Cx - 76.0f, 316.0f, 22.0f, Theme.AccentPrimary);
        AppendLocalPanel(OutBuffer, Cx + 40.0f, 316.0f, 130.0f, 10.0f, 5.0f, { 0.30f, 0.34f, 0.44f, 0.9f }, { 0.30f, 0.34f, 0.44f, 0.9f }, 0.0f);
        AppendLocalPanel(OutBuffer, Cx + 10.0f, 380.0f, 200.0f, 44.0f, 10.0f, { 0.13f, 0.15f, 0.21f, 0.95f }, { 0.24f, 0.28f, 0.38f, 0.6f });
        AppendLocalPanel(OutBuffer, Cx + 10.0f, 440.0f, 200.0f, 44.0f, 10.0f, { 0.13f, 0.15f, 0.21f, 0.95f }, { 0.24f, 0.28f, 0.38f, 0.6f });
        AppendLocalPanel(OutBuffer, Cx, 510.0f, 244.0f, 130.0f, 12.0f, { 0.11f, 0.13f, 0.19f, 0.95f }, { 0.24f, 0.28f, 0.38f, 0.5f });

        AppendLocalText(
            OutBuffer, Typeface, Cx, 560.0f, 12.5f, kRecents[Idx].Caption,
            { 0.72f, 0.80f, 0.92f, 0.92f }, TextHorizontalAlign::Center, 0.15f);
    }

    CapsuleButtonDescriptor HomePill {};
    HomePill.CenterX      = 640.0f;
    HomePill.CenterY      = 598.0f;
    HomePill.WidthPx      = 200.0f;
    HomePill.HeightPx     = 42.0f;
    HomePill.LabelText    = "Home screen";
    HomePill.VisualStyle  = CapsuleVisualStyle::ElevatedSurface;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::OpenAppLauncherGrid, HomePill);
}

//------------------------------------------------------------------------------------------------------------------------
//                   18. FRONTIEROS MESSAGES (3-COLUMN CHAT, CALL & QUICK SEND)
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeMessagesThreadPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    /*Reading*/,
    const HmiInteractiveConfiguration& Configuration)
{
    const bool LightMode = Configuration.MessengerLightTheme;
    const RgbaColor Accent = GraphicalInterfaceWidgets::QueryAmbientAccentTint(Configuration.MessengerAccentTintIndex);

    const RgbaColor PageFill   = LightMode ? RgbaColor{ 0.945f, 0.950f, 0.960f, 1.0f } : RgbaColor{ 0.052f, 0.055f, 0.066f, 1.0f };
    const RgbaColor PanelFill  = LightMode ? RgbaColor{ 1.000f, 1.000f, 1.000f, 0.98f } : RgbaColor{ 0.075f, 0.080f, 0.096f, 0.98f };
    const RgbaColor RowFill    = LightMode ? RgbaColor{ 0.925f, 0.930f, 0.945f, 1.0f } : RgbaColor{ 0.105f, 0.112f, 0.132f, 1.0f };
    const RgbaColor InkPrimary = LightMode ? RgbaColor{ 0.09f, 0.10f, 0.13f, 1.0f } : RgbaColor{ 0.95f, 0.96f, 0.99f, 1.0f };
    const RgbaColor InkMuted   = LightMode ? RgbaColor{ 0.44f, 0.47f, 0.54f, 1.0f } : RgbaColor{ 0.58f, 0.61f, 0.68f, 1.0f };

    AppendLocalPanel(OutBuffer, 640.0f, 378.0f, 1280.0f, 684.0f, 0.0f, PageFill, PageFill, 0.0f);

    const std::size_t SelectedThread = std::min<std::size_t>(Configuration.MessengerSelectedThread, 11u);

    // Window header with back navigation
    GraphicalInterfaceWidgets::AppendWindowHeader(
        OutBuffer, HitRegions_, Typeface, Theme, 1280.0f,
        kMessengerThreads[SelectedThread].Name, "4 members  |  encrypted simplex", false);

    // ---------------- LEFT: thread list (x 14..286, y 132..588) ----------------
    AppendLocalPanel(OutBuffer, 150.0f, 360.0f, 272.0f, 456.0f, 20.0f, PanelFill, Theme.BorderHairline);

    constexpr float ThreadViewTop    = 132.0f;
    constexpr float ThreadViewBottom = 588.0f;
    constexpr float ThreadRowStride  = 50.0f;
    constexpr float ThreadRowLead    = 158.0f;
    const float ThreadScroll = std::max(0.0f, Configuration.MessengerThreadScrollPx);
    LastMessengerThreadMaxScrollPx_ = std::max(0.0f, (ThreadRowLead + ThreadRowStride * 11.0f) - ThreadViewBottom - 6.0f);

    static constexpr std::array<RgbaColor, 12u> kThreadRings {{
        { 0.24f, 0.86f, 0.52f, 1.0f }, { 0.24f, 0.57f, 1.00f, 1.0f }, { 1.00f, 0.82f, 0.25f, 1.0f },
        { 0.55f, 0.36f, 0.93f, 1.0f }, { 0.18f, 0.82f, 0.98f, 1.0f }, { 1.00f, 0.45f, 0.30f, 1.0f },
        { 0.24f, 0.57f, 1.00f, 1.0f }, { 0.24f, 0.86f, 0.52f, 1.0f }, { 1.00f, 0.82f, 0.25f, 1.0f },
        { 0.94f, 0.28f, 0.78f, 1.0f }, { 0.55f, 0.36f, 0.93f, 1.0f }, { 0.18f, 0.82f, 0.98f, 1.0f },
    }};

    for (std::size_t Thread = 0u; Thread < kMessengerThreads.size(); ++Thread)
    {
        const float RowCy = ThreadRowLead + static_cast<float>(Thread) * ThreadRowStride - ThreadScroll;
        if (RowCy < ThreadViewTop + 18.0f || RowCy > ThreadViewBottom - 18.0f)
        {
            continue;
        }
        const bool Active = (Thread == SelectedThread);
        if (Active)
        {
            AppendLocalPanel(OutBuffer, 150.0f, RowCy, 252.0f, 46.0f, 13.0f, RowFill, Accent);
        }
        GraphicalInterfaceWidgets::RegisterInteractiveZone(
            &HitRegions_,
            static_cast<HmiTouchCommand>(static_cast<uint32_t>(HmiTouchCommand::MessengerSelectThread0) + static_cast<uint32_t>(Thread)),
            144.0f, RowCy, 252.0f, 48.0f);
        AppendMessengerAvatarDisc(OutBuffer, 52.0f, RowCy, 15.0f, kThreadRings[Thread], RowFill);
        AppendLocalText(OutBuffer, Typeface, 78.0f, RowCy - 8.0f, 11.5f, kMessengerThreads[Thread].Name,
                        Active ? InkPrimary : InkPrimary, TextHorizontalAlign::Left, 0.03f);
        AppendLocalText(OutBuffer, Typeface, 78.0f, RowCy + 10.0f, 9.0f, kMessengerThreads[Thread].Preview,
                        InkMuted, TextHorizontalAlign::Left, 0.02f);
        AppendLocalText(OutBuffer, Typeface, 272.0f, RowCy - 8.0f, 8.6f, kMessengerThreads[Thread].TimeTag,
                        InkMuted, TextHorizontalAlign::Right, 0.03f);
    }

    // Thread scrollbar + list scroll zones (x = 279)
    AppendLocalPanel(OutBuffer, 279.0f, 360.0f, 6.0f, 456.0f, 3.0f,
                     LightMode ? RgbaColor{ 0.85f, 0.86f, 0.89f, 1.0f } : RgbaColor{ 0.16f, 0.17f, 0.20f, 1.0f },
                     LightMode ? RgbaColor{ 0.85f, 0.86f, 0.89f, 1.0f } : RgbaColor{ 0.16f, 0.17f, 0.20f, 1.0f }, 0.0f);
    const float ThreadThumbFrac = std::clamp(ThreadScroll / std::max(1.0f, LastMessengerThreadMaxScrollPx_), 0.0f, 1.0f);
    AppendLocalPanel(OutBuffer, 279.0f, 160.0f + ThreadThumbFrac * 400.0f, 6.0f, 74.0f, 3.0f, Accent, Accent, 0.0f);
    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::MessengerThreadScrollbarScrub, 279.0f, 360.0f, 18.0f, 456.0f);
    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::MessengerScrollThreadsUp, 279.0f, 152.0f, 18.0f, 40.0f);
    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::MessengerScrollThreadsDown, 279.0f, 572.0f, 18.0f, 40.0f);

    // ---------------- CENTER: conversation canvas (x 286..964, y 132..596) ----------------
    AppendLocalPanel(OutBuffer, 625.0f, 364.0f, 678.0f, 464.0f, 20.0f, PanelFill, Theme.BorderHairline);

    constexpr float ChatViewTop    = 132.0f;
    constexpr float ChatViewBottom = 596.0f;
    const float ChatScroll = std::max(0.0f, Configuration.MessengerChatScrollPx);
    LastMessengerChatMaxScrollPx_ = 360.0f;

    struct ChatLine
    {
        bool        Outgoing;
        const char* Sender;
        const char* Text;
    };
    static constexpr std::array<ChatLine, 6u> kChatSeed {{
        { false, "Mara",    "Suspension map uploaded - check damping" },
        { true,  "You",     "Copy, reviewing the heave curve now" },
        { false, "Mara",    "Bounce demo enabled on the bench" },
        { true,  "You",     "Slammed to -45 mm, looks planted" },
        { false, "Pit Wall","Box call in 3 laps, fuel verified" },
        { true,  "You",     "Understood, pushing on this stint" },
    }};

    float BubbleCy = 176.0f - ChatScroll;
    for (const ChatLine& Line : kChatSeed)
    {
        const float BubbleCx = Line.Outgoing ? 790.0f : 440.0f;
        const float TextWidth = static_cast<float>(std::strlen(Line.Text)) * 6.4f + 36.0f;
        const float BubbleW = std::max(190.0f, TextWidth);
        if (BubbleCy > ChatViewTop - 40.0f && BubbleCy < ChatViewBottom + 40.0f)
        {
            AppendLocalPanel(
                OutBuffer, BubbleCx, BubbleCy, BubbleW, 54.0f, 16.0f,
                Line.Outgoing ? RgbaColor{ Accent.Red * 0.35f, Accent.Green * 0.35f, Accent.Blue * 0.40f, 0.96f } : RowFill,
                Line.Outgoing ? Accent : Theme.BorderHairline);
            AppendLocalText(OutBuffer, Typeface, BubbleCx - BubbleW * 0.5f + 16.0f, BubbleCy - 14.0f, 9.4f, Line.Sender,
                            Line.Outgoing ? Accent : InkMuted, TextHorizontalAlign::Left, 0.06f);
            AppendLocalText(OutBuffer, Typeface, BubbleCx - BubbleW * 0.5f + 16.0f, BubbleCy + 8.0f, 11.0f, Line.Text,
                            InkPrimary, TextHorizontalAlign::Left, 0.02f);
        }
        BubbleCy += 66.0f;
    }

    // Live outgoing messages appended by MessengerSendQuickMessage
    const std::vector<std::string>& ExtraLines = Configuration.MessengerExtraMessages[SelectedThread];
    for (const std::string& Extra : ExtraLines)
    {
        const float BubbleCx = 790.0f;
        const float BubbleW  = std::max(190.0f, static_cast<float>(Extra.size()) * 6.4f + 36.0f);
        if (BubbleCy > ChatViewTop - 40.0f && BubbleCy < ChatViewBottom + 40.0f)
        {
            AppendLocalPanel(
                OutBuffer, BubbleCx, BubbleCy, BubbleW, 54.0f, 16.0f,
                RgbaColor{ Accent.Red * 0.35f, Accent.Green * 0.35f, Accent.Blue * 0.40f, 0.96f }, Accent);
            AppendLocalText(OutBuffer, Typeface, BubbleCx - BubbleW * 0.5f + 16.0f, BubbleCy - 14.0f, 9.4f, "You",
                            Accent, TextHorizontalAlign::Left, 0.06f);
            AppendLocalText(OutBuffer, Typeface, BubbleCx - BubbleW * 0.5f + 16.0f, BubbleCy + 8.0f, 11.0f, Extra,
                            InkPrimary, TextHorizontalAlign::Left, 0.02f);
        }
        BubbleCy += 66.0f;
    }

    // Chat scroll zones + scrollbar
    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::MessengerScrollChatUp, 625.0f, 152.0f, 660.0f, 40.0f);
    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::MessengerScrollChatDown, 625.0f, 576.0f, 660.0f, 40.0f);
    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::MessengerChatScrollbarScrub, 952.0f, 364.0f, 16.0f, 456.0f);
    AppendLocalPanel(OutBuffer, 952.0f, 364.0f, 6.0f, 456.0f, 3.0f,
                     LightMode ? RgbaColor{ 0.85f, 0.86f, 0.89f, 1.0f } : RgbaColor{ 0.16f, 0.17f, 0.20f, 1.0f },
                     LightMode ? RgbaColor{ 0.85f, 0.86f, 0.89f, 1.0f } : RgbaColor{ 0.16f, 0.17f, 0.20f, 1.0f }, 0.0f);
    const float ChatThumbFrac = std::clamp(ChatScroll / std::max(1.0f, LastMessengerChatMaxScrollPx_), 0.0f, 1.0f);
    AppendLocalPanel(OutBuffer, 952.0f, 168.0f + ChatThumbFrac * 380.0f, 6.0f, 84.0f, 3.0f, Accent, Accent, 0.0f);

    // Quick reply chips along the conversation floor
    static constexpr std::array<const char*, 4u> kQuickRepliesLocal = kQuickReplyLines;
    static constexpr std::array<float, 3u> kQuickCx {{ 386.0f, 634.0f, 880.0f }};
    static constexpr std::array<float, 3u> kQuickW {{ 150.0f, 340.0f, 150.0f }};
    for (std::size_t Quick = 0u; Quick < 3u; ++Quick)
    {
        GraphicalInterfaceWidgets::RegisterInteractiveZone(
            &HitRegions_, HmiTouchCommand::MessengerSendQuickMessage, kQuickCx[Quick], 629.0f, kQuickW[Quick], 34.0f);
        AppendLocalPanel(
            OutBuffer, kQuickCx[Quick], 629.0f, kQuickW[Quick], 34.0f, 17.0f,
            LightMode ? RgbaColor{ 0.92f, 0.93f, 0.95f, 1.0f } : RgbaColor{ 0.115f, 0.122f, 0.145f, 1.0f },
            Theme.BorderHairline);
        AppendLocalText(OutBuffer, Typeface, kQuickCx[Quick], 629.0f, 10.0f, kQuickRepliesLocal[Quick],
                        InkPrimary, TextHorizontalAlign::Center, 0.03f);
    }

    // ---------------- RIGHT: call & media rail (x 964..1266) ----------------
    AppendLocalPanel(OutBuffer, 1115.0f, 360.0f, 302.0f, 456.0f, 20.0f, PanelFill, Theme.BorderHairline);

    AppendMessengerAvatarDisc(OutBuffer, 1115.0f, 156.0f, 30.0f, Accent, RowFill);
    AppendLocalText(OutBuffer, Typeface, 1115.0f, 208.0f, 13.0f, kMessengerThreads[SelectedThread].Name, InkPrimary, TextHorizontalAlign::Center, 0.04f);

    // Voice + video call buttons (voice zone pinned at 1048,234)
    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::MessengerToggleVoiceCall, 1048.0f, 234.0f, 124.0f, 32.0f);
    AppendLocalPanel(OutBuffer, 1048.0f, 234.0f, 124.0f, 32.0f, 16.0f,
                     Configuration.MessengerVoiceCallActive ? Theme.PositiveTint : RowFill,
                     Configuration.MessengerVoiceCallActive ? Theme.PositiveTint : Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 1048.0f, 234.0f, 10.5f,
                    Configuration.MessengerVoiceCallActive ? "Voice LIVE" : "Voice",
                    Configuration.MessengerVoiceCallActive ? RgbaColor{ 0.03f, 0.12f, 0.07f, 1.0f } : InkPrimary,
                    TextHorizontalAlign::Center, 0.05f);

    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::MessengerToggleVideoCall, 1182.0f, 234.0f, 124.0f, 32.0f);
    AppendLocalPanel(OutBuffer, 1182.0f, 234.0f, 124.0f, 32.0f, 16.0f,
                     Configuration.MessengerVideoCallActive ? Theme.AccentPrimary : RowFill,
                     Configuration.MessengerVideoCallActive ? Theme.AccentPrimary : Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 1182.0f, 234.0f, 10.5f,
                    Configuration.MessengerVideoCallActive ? "Video LIVE" : "Video",
                    Configuration.MessengerVideoCallActive ? RgbaColor{ 0.95f, 0.98f, 1.0f, 1.0f } : InkPrimary,
                    TextHorizontalAlign::Center, 0.05f);

    // Live call timer
    if (Configuration.MessengerVoiceCallActive || Configuration.MessengerVideoCallActive)
    {
        char CallTimer[32] {};
        std::snprintf(CallTimer, sizeof(CallTimer), "Call  %02d:%02d",
                      static_cast<int>(Configuration.MessengerCallTimerSec) / 60,
                      static_cast<int>(Configuration.MessengerCallTimerSec) % 60);
        AppendLocalText(OutBuffer, Typeface, 1115.0f, 276.0f, 12.0f, CallTimer, Theme.PositiveTint, TextHorizontalAlign::Center, 0.06f);
    }

    // Accent tint strip (zone pinned at 1115,320)
    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::MessengerCycleAccentTint, 1115.0f, 320.0f, 264.0f, 34.0f);
    AppendLocalPanel(OutBuffer, 1115.0f, 320.0f, 264.0f, 34.0f, 12.0f, RowFill, Theme.BorderHairline);
    for (uint32_t Swatch = 0u; Swatch < 6u; ++Swatch)
    {
        const float SwatchCx = 1030.0f + static_cast<float>(Swatch) * 34.0f;
        const RgbaColor AccentTint = GraphicalInterfaceWidgets::QueryAmbientAccentTint(Swatch);
        AppendFilledDisc(OutBuffer, SwatchCx, 320.0f, 10.0f, AccentTint);
        if (Configuration.MessengerAccentTintIndex == static_cast<uint8_t>(Swatch))
        {
            AppendRingStroke(OutBuffer, SwatchCx, 320.0f, 15.0f, 1.8f, InkPrimary);
        }
    }

    // Emoji row (zone pinned at 1115,356)
    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::MessengerCycleEmojiSymbol, 1115.0f, 356.0f, 264.0f, 34.0f);
    AppendLocalPanel(OutBuffer, 1115.0f, 356.0f, 264.0f, 34.0f, 12.0f, RowFill, Theme.BorderHairline);
    static constexpr std::array<const char*, 6u> kEmojiRow {{ "+1", "APX", "GG", "o7", "<3", "EZ" }};
    for (std::size_t Emoji = 0u; Emoji < kEmojiRow.size(); ++Emoji)
    {
        AppendLocalText(OutBuffer, Typeface, 1030.0f + static_cast<float>(Emoji) * 34.0f, 356.0f, 9.4f, kEmojiRow[Emoji],
                        InkPrimary, TextHorizontalAlign::Center, 0.02f);
    }

    // Shared gallery grid + photo cycle
    static constexpr std::array<const char*, 4u> kSharedPhotos {{ "Touge", "Rim", "Cabin", "Sunset" }};
    for (std::size_t Photo = 0u; Photo < 4u; ++Photo)
    {
        const float TileCx = 1055.0f + static_cast<float>(Photo % 2u) * 120.0f;
        const float TileCy = 452.0f + static_cast<float>(Photo / 2u) * 96.0f;
        PanelBoxParameters Tile {};
        Tile.CenterX        = TileCx;
        Tile.CenterY        = TileCy;
        Tile.WidthPx        = 108.0f;
        Tile.HeightPx       = 86.0f;
        Tile.CornerRadiusPx = 12.0f;
        Tile.Gradient       = BoxGradientDirection::VerticalLinear;
        Tile.PrimaryColor   = { 0.16f, 0.20f, 0.32f, 1.0f };
        Tile.SecondaryColor = { 0.34f, 0.26f, 0.48f, 1.0f };
        ModularGaugeComponents::AppendRoundedPanel(OutBuffer, Tile);
        AppendLocalText(OutBuffer, Typeface, TileCx, TileCy, 10.0f, kSharedPhotos[Photo],
                        { 0.95f, 0.96f, 0.99f, 0.95f }, TextHorizontalAlign::Center, 0.06f);
    }
    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::MessengerCyclePhotoOffset, 1115.0f, 582.0f, 110.0f, 24.0f);
    AppendLocalPanel(OutBuffer, 1115.0f, 582.0f, 110.0f, 24.0f, 12.0f, RowFill, Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 1115.0f, 582.0f, 9.6f, "Next photos", InkPrimary, TextHorizontalAlign::Center, 0.05f);

    // ---------------- FLOOR: light-mode toggle + quick send FAB ----------------
    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::MessengerToggleLightTheme, 58.0f, 622.0f, 86.0f, 52.0f);
    AppendLocalPanel(OutBuffer, 58.0f, 622.0f, 86.0f, 52.0f, 18.0f,
                     LightMode ? RgbaColor{ 0.97f, 0.97f, 0.98f, 1.0f } : RowFill,
                     LightMode ? RgbaColor{ 0.80f, 0.82f, 0.86f, 1.0f } : Theme.BorderHairline);
    AppendLocalText(OutBuffer, Typeface, 58.0f, 622.0f, 11.5f, LightMode ? "Dark" : "Light",
                    LightMode ? RgbaColor{ 0.10f, 0.11f, 0.14f, 1.0f } : InkPrimary, TextHorizontalAlign::Center, 0.06f);

    GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::MessengerSendQuickMessage, 150.0f, 616.0f, 52.0f, 52.0f);
    AppendRingStroke(OutBuffer, 150.0f, 616.0f, 26.0f, 2.5f, Accent);
    AppendFilledDisc(OutBuffer, 150.0f, 616.0f, 22.0f, Accent);
    ModularGaugeComponents::AppendOrientedBar(OutBuffer, 150.0f, 608.0f, 150.0f, 624.0f, 3.0f, { 0.98f, 0.99f, 1.0f, 1.0f }, 1.5f);
    ModularGaugeComponents::AppendOrientedBar(OutBuffer, 142.0f, 616.0f, 158.0f, 616.0f, 3.0f, { 0.98f, 0.99f, 1.0f, 1.0f }, 1.5f);

    // Unread counter chip on the active thread rail
    AppendFilledDisc(OutBuffer, 268.0f, 148.0f, 8.0f, Theme.CriticalTint);
}

//------------------------------------------------------------------------------------------------------------------------
//                                  19. NEON DRIFT ARCADE
//------------------------------------------------------------------------------------------------------------------------

void CenterConsoleHmiEncoder::EncodeArcadeRacerPage(
    InstrumentPrimitiveBuffer&         OutBuffer,
    const ProceduralTypefaceSheet&     Typeface,
    const FrontierThemeScheme&         Theme,
    const VehicleInstrumentReading&    /*Reading*/,
    const HmiInteractiveConfiguration& Configuration)
{
    // Full-screen 3D ControlVehicle motorsport viewport (3D composite lands here)
    ModularGaugeComponents::AppendStudioMeshViewport(
        OutBuffer, 640.0f, 348.0f, 1232.0f, 608.0f, 22.0f, false, 0.08f);

    // Direct touch zones on the 3 lane columns for instant lane selection
    if (!Configuration.ArcadeRoundOver)
    {
        GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::ArcadeSelectLane0, 360.0f, 396.0f, 250.0f, 320.0f);
        GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::ArcadeSelectLane1, 640.0f, 396.0f, 250.0f, 320.0f);
        GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, HmiTouchCommand::ArcadeSelectLane2, 920.0f, 396.0f, 250.0f, 320.0f);
    }

    // Game-center header bar (y = 54..106)
    AppendLocalPanel(
        OutBuffer, 640.0f, 80.0f, 1196.0f, 54.0f, 27.0f,
        { 0.055f, 0.060f, 0.075f, 0.92f }, { 0.24f, 0.28f, 0.38f, 0.45f });

    static constexpr std::array<const char*, 6u> kGameNames {{
        "Wangan Outrun GT", "Touge Drift Arena", "Parktronic Slalom",
        "Lumina Sprints", "Hyper Warp Tube", "Prism Breaker"
    }};
    static constexpr std::array<HmiTouchCommand, 6u> kGameCommands {{
        HmiTouchCommand::ArcadeSelectGameOutrun, HmiTouchCommand::ArcadeSelectGameDrift, HmiTouchCommand::ArcadeSelectGameSlalom,
        HmiTouchCommand::ArcadeSelectGameLumina, HmiTouchCommand::ArcadeSelectGameWarp, HmiTouchCommand::ArcadeSelectGamePrism
    }};
    const std::size_t GameIndex = std::min<std::size_t>(static_cast<std::size_t>(Configuration.ArcadeSelectedGame), 5u);
    AppendLocalText(OutBuffer, Typeface, 60.0f, 80.0f, 13.5f, kGameNames[GameIndex],
                    { 0.95f, 0.96f, 0.99f, 1.0f }, TextHorizontalAlign::Left, 0.08f);

    char ScoreReadout[64] {};
    std::snprintf(
        ScoreReadout, sizeof(ScoreReadout), "SCORE %u   BEST %u   x%u",
        Configuration.ArcadeScorePoints, Configuration.ArcadeBestPoints, Configuration.ArcadeComboMultiplier);
    AppendLocalText(OutBuffer, Typeface, 640.0f, 74.0f, 13.0f, ScoreReadout,
                    { 0.95f, 0.96f, 0.99f, 1.0f }, TextHorizontalAlign::Center, 0.08f);

    // Shield pips
    for (uint8_t Pip = 0u; Pip < 3u; ++Pip)
    {
        const float PipCx = 1096.0f + static_cast<float>(Pip) * 30.0f;
        if (Pip < Configuration.ArcadeShieldCount)
        {
            AppendFilledDisc(OutBuffer, PipCx, 74.0f, 10.0f, Theme.AccentSecondary);
        }
        else
        {
            AppendRingStroke(OutBuffer, PipCx, 74.0f, 10.0f, 2.0f, { 0.35f, 0.38f, 0.45f, 0.9f });
        }
    }

    // Game selector chips
    for (std::size_t Game = 0u; Game < kGameCommands.size(); ++Game)
    {
        const float ChipCx = 190.0f + static_cast<float>(Game) * 190.0f;
        const bool  Active = (Game == GameIndex);
        GraphicalInterfaceWidgets::RegisterInteractiveZone(&HitRegions_, kGameCommands[Game], ChipCx, 140.0f, 178.0f, 34.0f);
        AppendLocalPanel(
            OutBuffer, ChipCx, 140.0f, 178.0f, 34.0f, 17.0f,
            Active ? RgbaColor{ 0.16f, 0.22f, 0.40f, 0.96f } : RgbaColor{ 0.055f, 0.060f, 0.075f, 0.85f },
            Active ? Theme.AccentPrimary : RgbaColor{ 0.24f, 0.28f, 0.38f, 0.40f });
        AppendLocalText(OutBuffer, Typeface, ChipCx, 140.0f, 10.0f, kGameNames[Game],
                        Active ? RgbaColor{ 0.97f, 0.98f, 1.0f, 1.0f } : RgbaColor{ 0.62f, 0.66f, 0.76f, 0.95f },
                        TextHorizontalAlign::Center, 0.03f);
    }

    // Neon road grid so the canvas reads as a live 3D road even without the composite
    ModularGaugeComponents::AppendOrientedBar(OutBuffer, 60.0f, 470.0f, 1220.0f, 470.0f, 1.6f, { 0.30f, 0.85f, 0.95f, 0.55f }, 0.8f);
    for (int Lane = -3; Lane <= 3; ++Lane)
    {
        const float HorizonX = 640.0f + static_cast<float>(Lane) * 46.0f;
        const float BaseX    = 640.0f + static_cast<float>(Lane) * 190.0f;
        ModularGaugeComponents::AppendOrientedBar(
            OutBuffer, HorizonX, 470.0f, BaseX, 660.0f, 2.0f, { 0.42f, 0.30f, 0.86f, 0.55f }, 1.0f);
    }
    for (int Cross = 0; Cross < 5; ++Cross)
    {
        const float CrossY = 486.0f + static_cast<float>(Cross) * static_cast<float>(Cross) * 8.4f + static_cast<float>(Cross) * 14.0f;
        const float HalfW  = 70.0f + static_cast<float>(Cross) * 66.0f;
        ModularGaugeComponents::AppendOrientedBar(
            OutBuffer, 640.0f - HalfW, CrossY, 640.0f + HalfW, CrossY, 1.6f, { 0.30f, 0.85f, 0.95f, 0.40f }, 0.8f);
    }

    // Player lane marker + rival pips along the road
    const float PlayerX = 640.0f + static_cast<float>(Configuration.ArcadePlayerLane - 1) * 190.0f;
    AppendFilledDisc(OutBuffer, PlayerX, 612.0f, 16.0f, Theme.AccentPrimary);
    AppendRingStroke(OutBuffer, PlayerX, 612.0f, 24.0f, 3.0f, { Theme.AccentPrimary.Red, Theme.AccentPrimary.Green, Theme.AccentPrimary.Blue, 0.6f });
    for (std::size_t Rival = 0u; Rival < 3u; ++Rival)
    {
        const float RivalX = 640.0f + (static_cast<float>(Configuration.ArcadeTrafficLane[Rival]) - 1.0f) * 190.0f;
        const float RivalY = 486.0f + Configuration.ArcadeTrafficProgress01[Rival] * 130.0f;
        AppendLocalPanel(OutBuffer, RivalX, RivalY, 34.0f, 54.0f, 10.0f,
                         { 0.90f, 0.30f, 0.36f, 0.92f }, { 1.0f, 0.75f, 0.80f, 0.9f });
    }

    // Bottom control rail
    CapsuleButtonDescriptor SteerLeftPill {};
    SteerLeftPill.CenterX      = 200.0f;
    SteerLeftPill.CenterY      = 636.0f;
    SteerLeftPill.WidthPx      = 170.0f;
    SteerLeftPill.HeightPx     = 46.0f;
    SteerLeftPill.LabelText    = "Steer <";
    SteerLeftPill.VisualStyle  = CapsuleVisualStyle::ElevatedSurface;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::ArcadeSteerLeft, SteerLeftPill);

    CapsuleButtonDescriptor BoostPill {};
    BoostPill.CenterX      = 640.0f;
    BoostPill.CenterY      = 636.0f;
    BoostPill.WidthPx      = 240.0f;
    BoostPill.HeightPx     = 46.0f;
    BoostPill.LabelText    = Configuration.ArcadeBoostRemainingSec > 0.0f ? "NITRO ACTIVE" : "Boost / Jump";
    BoostPill.VisualStyle  = CapsuleVisualStyle::TintedAccent;
    BoostPill.AccentTint   = Theme.WarningTint;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::ArcadeTriggerBoost, BoostPill);

    CapsuleButtonDescriptor SteerRightPill {};
    SteerRightPill.CenterX      = 1080.0f;
    SteerRightPill.CenterY      = 636.0f;
    SteerRightPill.WidthPx      = 170.0f;
    SteerRightPill.HeightPx     = 46.0f;
    SteerRightPill.LabelText    = "Steer >";
    SteerRightPill.VisualStyle  = CapsuleVisualStyle::ElevatedSurface;
    GraphicalInterfaceWidgets::AppendActionCapsule(
        OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::ArcadeSteerRight, SteerRightPill);

    // Round-over overlay with play-again
    if (Configuration.ArcadeRoundOver)
    {
        AppendLocalPanel(OutBuffer, 640.0f, 372.0f, 760.0f, 300.0f, 28.0f, { 0.045f, 0.048f, 0.060f, 0.97f }, Theme.CriticalTint, 2.0f);
        AppendLocalText(OutBuffer, Typeface, 640.0f, 300.0f, 34.0f, "ROUND OVER", Theme.CriticalTint, TextHorizontalAlign::Center, 0.14f);
        char FinalScore[64] {};
        std::snprintf(FinalScore, sizeof(FinalScore), "Final %u  |  Best %u", Configuration.ArcadeScorePoints, Configuration.ArcadeBestPoints);
        AppendLocalText(OutBuffer, Typeface, 640.0f, 356.0f, 15.0f, FinalScore, { 0.95f, 0.96f, 0.99f, 1.0f }, TextHorizontalAlign::Center, 0.06f);

        CapsuleButtonDescriptor AgainPill {};
        AgainPill.CenterX      = 640.0f;
        AgainPill.CenterY      = 452.0f;
        AgainPill.WidthPx      = 300.0f;
        AgainPill.HeightPx     = 58.0f;
        AgainPill.CapHeightPx  = 15.0f;
        AgainPill.LabelText    = "Play Again";
        AgainPill.VisualStyle  = CapsuleVisualStyle::FilledContrast;
        GraphicalInterfaceWidgets::AppendActionCapsule(
            OutBuffer, &HitRegions_, Typeface, Theme, HmiTouchCommand::ArcadePlayAgain, AgainPill);
    }
}
//------------------------------------------------------------------------------------------------------------------------
//                                        TOUCH HIT-TESTING & COMMAND ROUTING
//------------------------------------------------------------------------------------------------------------------------

HmiTouchCommand CenterConsoleHmiEncoder::ResolveTouchCommand(float NormalizedU, float NormalizedV) const noexcept
{
    const float Px = NormalizedU * static_cast<float>(LastWidthPx_);
    const float Py = NormalizedV * static_cast<float>(LastHeightPx_);

    for (auto It = HitRegions_.rbegin(); It != HitRegions_.rend(); ++It)
    {
        if (Px >= It->MinX && Px <= It->MaxX && Py >= It->MinY && Py <= It->MaxY)
        {
            return It->Command;
        }
    }
    return HmiTouchCommand::None;
}

bool CenterConsoleHmiEncoder::ApplyScrollDelta(
    float                        NormalizedU,
    float                        NormalizedV,
    float                        DeltaYPx,
    HmiInteractiveConfiguration& InOutConfiguration) const noexcept
{
    if (InOutConfiguration.ActivePage != HmiPageCategory::MessagingChatApp)
    {
        return false;
    }

    const float Px = NormalizedU * static_cast<float>(LastWidthPx_);
    const float Py = NormalizedV * static_cast<float>(LastHeightPx_);
    InOutConfiguration.MessengerChatMaxScrollPx   = LastMessengerChatMaxScrollPx_;
    InOutConfiguration.MessengerThreadMaxScrollPx = LastMessengerThreadMaxScrollPx_;

    // Left conversation directory sidebar (x = 14..286, y = 132..588)
    if (Px >= 14.0f && Px <= 286.0f && Py >= 132.0f && Py <= 588.0f)
    {
        const float Prev = InOutConfiguration.MessengerThreadScrollPx;
        InOutConfiguration.MessengerThreadScrollPx = std::clamp(
            Prev + DeltaYPx, 0.0f, LastMessengerThreadMaxScrollPx_);
        return std::abs(InOutConfiguration.MessengerThreadScrollPx - Prev) > 0.01f;
    }

    // Center conversation message stream (x = 286..964, y = 132..596)
    if (Px >= 286.0f && Px <= 964.0f && Py >= 132.0f && Py <= 596.0f)
    {
        const float Prev = InOutConfiguration.MessengerChatScrollPx;
        // Wheel down (+DeltaYPx) moves toward newer/bottom messages (reduces distance scrolled UP from bottom)
        InOutConfiguration.MessengerChatScrollPx = std::clamp(
            Prev - DeltaYPx, 0.0f, LastMessengerChatMaxScrollPx_);
        return std::abs(InOutConfiguration.MessengerChatScrollPx - Prev) > 0.01f;
    }
    return false;
}

void CenterConsoleHmiEncoder::ApplyTouchCommandAt(
    HmiTouchCommand              Command,
    float                        NormalizedV,
    HmiInteractiveConfiguration& InOutConfiguration) const noexcept
{
    InOutConfiguration.MessengerChatMaxScrollPx   = LastMessengerChatMaxScrollPx_;
    InOutConfiguration.MessengerThreadMaxScrollPx = LastMessengerThreadMaxScrollPx_;

    if (Command == HmiTouchCommand::MessengerChatScrollbarScrub)
    {
        const float Py = NormalizedV * static_cast<float>(LastHeightPx_);
        const float Frac = std::clamp((Py - 140.0f) / 446.0f, 0.0f, 1.0f);
        InOutConfiguration.MessengerChatScrollPx = (1.0f - Frac) * LastMessengerChatMaxScrollPx_;
        InOutConfiguration.TouchPulse01 = 1.0f;
        return;
    }
    if (Command == HmiTouchCommand::MessengerThreadScrollbarScrub)
    {
        const float Py = NormalizedV * static_cast<float>(LastHeightPx_);
        const float Frac = std::clamp((Py - 138.0f) / 444.0f, 0.0f, 1.0f);
        InOutConfiguration.MessengerThreadScrollPx = Frac * LastMessengerThreadMaxScrollPx_;
        InOutConfiguration.TouchPulse01 = 1.0f;
        return;
    }
    ApplyTouchCommand(Command, InOutConfiguration);
}
void CenterConsoleHmiEncoder::ApplyTouchCommand(
    HmiTouchCommand              Command,
    HmiInteractiveConfiguration& InOutConfiguration) noexcept
{
    switch (Command)
    {
        case HmiTouchCommand::SelectPageNavigation:
            InOutConfiguration.ActivePage          = HmiPageCategory::RouteNavigation;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::SelectPageDynamics:
            InOutConfiguration.ActivePage          = HmiPageCategory::VehicleDynamics;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::SelectPageClimate:
            InOutConfiguration.ActivePage          = HmiPageCategory::CabinClimate;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::SelectPageCamera:
            InOutConfiguration.ActivePage          = HmiPageCategory::CameraTelemetry;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::SelectPageMedia:
            InOutConfiguration.ActivePage          = HmiPageCategory::AppLauncherHome;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::OpenAppLauncherGrid:
        case HmiTouchCommand::OpenAndroidHomeScreen:
            InOutConfiguration.ActivePage          = HmiPageCategory::AppLauncherHome;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::OpenAllAppsDrawer:
            InOutConfiguration.ActivePage          = HmiPageCategory::AppLauncherHome;
            InOutConfiguration.LauncherAllAppsOpen = true;
            break;
        case HmiTouchCommand::OpenRecentAppsOverview:
            InOutConfiguration.ActivePage          = HmiPageCategory::RecentAppsOverview;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::AndroidNavigateBack:
            if (InOutConfiguration.ActivePage == HmiPageCategory::AppLauncherHome &&
                InOutConfiguration.LauncherAllAppsOpen)
            {
                InOutConfiguration.LauncherAllAppsOpen = false;
            }
            else
            {
                InOutConfiguration.ActivePage          = HmiPageCategory::AppLauncherHome;
                InOutConfiguration.LauncherAllAppsOpen = false;
            }
            break;
        case HmiTouchCommand::LaunchCarCustomizerApp:
            InOutConfiguration.ActivePage          = HmiPageCategory::VehicleCustomizerApp;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::LaunchEditorialFeedApp:
            InOutConfiguration.ActivePage          = HmiPageCategory::EditorialFeedApp;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::LaunchApplicationMarket:
            InOutConfiguration.ActivePage          = HmiPageCategory::ApplicationMarketApp;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::LaunchArcadeGameApp:
            InOutConfiguration.ActivePage          = HmiPageCategory::ArcadeRacerApp;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::LaunchAppearanceApp:
            InOutConfiguration.ActivePage          = HmiPageCategory::AppearanceThemeApp;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::LaunchStorageFilesApp:
            InOutConfiguration.ActivePage          = HmiPageCategory::TelemetryStorageApp;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::LaunchMessagingApp:
            InOutConfiguration.ActivePage          = HmiPageCategory::MessagingChatApp;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;

        case HmiTouchCommand::SelectDriveComfort:
            InOutConfiguration.DriveProfile          = VehicleDriveProfile::Comfort;
            InOutConfiguration.SuspensionStiffness01 = 0.32f;
            break;
        case HmiTouchCommand::SelectDriveSport:
            InOutConfiguration.DriveProfile          = VehicleDriveProfile::Sport;
            InOutConfiguration.SuspensionStiffness01 = 0.68f;
            break;
        case HmiTouchCommand::SelectDriveTrack:
            InOutConfiguration.DriveProfile          = VehicleDriveProfile::Track;
            InOutConfiguration.SuspensionStiffness01 = 0.92f;
            break;
        case HmiTouchCommand::SelectDriveDrift:
            InOutConfiguration.DriveProfile          = VehicleDriveProfile::Drift;
            InOutConfiguration.StabilityEscEnabled   = false;
            break;

        case HmiTouchCommand::ToggleStabilityEsc:
            InOutConfiguration.StabilityEscEnabled = !InOutConfiguration.StabilityEscEnabled;
            break;
        case HmiTouchCommand::ToggleTractionTcs:
            InOutConfiguration.TractionTcsEnabled = !InOutConfiguration.TractionTcsEnabled;
            break;
        case HmiTouchCommand::ToggleAeroWing:
            InOutConfiguration.ActiveAeroEnabled = !InOutConfiguration.ActiveAeroEnabled;
            break;
        case HmiTouchCommand::CycleClusterTheme:
            InOutConfiguration.ClusterTheme = static_cast<ClusterDesignTheme>(
                (static_cast<uint8_t>(InOutConfiguration.ClusterTheme) + 1u) %
                static_cast<uint8_t>(ClusterDesignTheme::Count));
            break;

        case HmiTouchCommand::DriverTempUp:
            InOutConfiguration.DriverTempCelsius = std::min(28.0f, InOutConfiguration.DriverTempCelsius + 0.5f);
            break;
        case HmiTouchCommand::DriverTempDown:
            InOutConfiguration.DriverTempCelsius = std::max(16.0f, InOutConfiguration.DriverTempCelsius - 0.5f);
            break;
        case HmiTouchCommand::PassengerTempUp:
            InOutConfiguration.PassengerTempCelsius = std::min(28.0f, InOutConfiguration.PassengerTempCelsius + 0.5f);
            break;
        case HmiTouchCommand::PassengerTempDown:
            InOutConfiguration.PassengerTempCelsius = std::max(16.0f, InOutConfiguration.PassengerTempCelsius - 0.5f);
            break;
        case HmiTouchCommand::FanSpeedStep:
            InOutConfiguration.CabinFanLevel = (InOutConfiguration.CabinFanLevel + 1u) % 8u;
            break;
        case HmiTouchCommand::ToggleSeatHeatLeft:
            InOutConfiguration.LeftSeatHeatLevel = (InOutConfiguration.LeftSeatHeatLevel + 1u) % 4u;
            break;
        case HmiTouchCommand::ToggleSeatHeatRight:
            InOutConfiguration.RightSeatHeatLevel = (InOutConfiguration.RightSeatHeatLevel + 1u) % 4u;
            break;
        case HmiTouchCommand::ToggleWindshieldHud:
            InOutConfiguration.WindshieldHudEnabled = !InOutConfiguration.WindshieldHudEnabled;
            break;
        case HmiTouchCommand::CycleCameraSource:
            InOutConfiguration.CameraSource = static_cast<CameraViewpointSource>(
                (static_cast<uint8_t>(InOutConfiguration.CameraSource) + 1u) %
                static_cast<uint8_t>(CameraViewpointSource::Count));
            break;
        case HmiTouchCommand::RouteZoomIn:
            InOutConfiguration.NavigationZoomLevel = std::min(2.2f, InOutConfiguration.NavigationZoomLevel + 0.25f);
            break;
        case HmiTouchCommand::RouteZoomOut:
            InOutConfiguration.NavigationZoomLevel = std::max(0.6f, InOutConfiguration.NavigationZoomLevel - 0.25f);
            break;
        case HmiTouchCommand::ToggleMediaPlayback:
            InOutConfiguration.MediaPlaying = !InOutConfiguration.MediaPlaying;
            break;
        case HmiTouchCommand::PreviousMediaTrack:
            InOutConfiguration.MediaTrackIndex = (InOutConfiguration.MediaTrackIndex + 2u) % 3u;
            break;
        case HmiTouchCommand::NextMediaTrack:
            InOutConfiguration.MediaTrackIndex = (InOutConfiguration.MediaTrackIndex + 1u) % 3u;
            break;
        case HmiTouchCommand::ToggleMediaShuffle:
            InOutConfiguration.MediaShuffleEnabled = !InOutConfiguration.MediaShuffleEnabled;
            break;
        case HmiTouchCommand::ToggleMediaMute:
            InOutConfiguration.MediaMuted = !InOutConfiguration.MediaMuted;
            break;
        case HmiTouchCommand::ToggleMediaRepeat:
            InOutConfiguration.MediaRepeatEnabled = !InOutConfiguration.MediaRepeatEnabled;
            break;

        // Car Settings sections & controls
        case HmiTouchCommand::SelectCustomizerLighting:
            InOutConfiguration.CustomizerSection = VehicleCustomizerSection::ExteriorCabinLighting;
            break;
        case HmiTouchCommand::SelectCustomizerSuspension:
            InOutConfiguration.CustomizerSection = VehicleCustomizerSection::AdaptiveAirSuspension;
            break;
        case HmiTouchCommand::SelectCustomizerSeating:
            InOutConfiguration.CustomizerSection = VehicleCustomizerSection::CabinSeatingLayout;
            break;
        case HmiTouchCommand::CycleHeadlampMode:
            InOutConfiguration.HeadlampMode = static_cast<ExteriorHeadlampMode>(
                (static_cast<uint8_t>(InOutConfiguration.HeadlampMode) + 1u) %
                static_cast<uint8_t>(ExteriorHeadlampMode::Count));
            break;
        case HmiTouchCommand::SelectHeadlampOff:
            InOutConfiguration.HeadlampMode = ExteriorHeadlampMode::Off;
            break;
        case HmiTouchCommand::SelectHeadlampLow:
            InOutConfiguration.HeadlampMode = ExteriorHeadlampMode::LowBeam;
            break;
        case HmiTouchCommand::SelectHeadlampMatrix:
            InOutConfiguration.HeadlampMode = ExteriorHeadlampMode::MatrixAuto;
            break;
        case HmiTouchCommand::SelectHeadlampLaser:
            InOutConfiguration.HeadlampMode = ExteriorHeadlampMode::LaserHigh;
            break;
        case HmiTouchCommand::ToggleDaytimeSignature:
            InOutConfiguration.DaytimeSignatureAmber = !InOutConfiguration.DaytimeSignatureAmber;
            InOutConfiguration.NightAmberTintActive  = InOutConfiguration.DaytimeSignatureAmber;
            break;
        case HmiTouchCommand::ToggleWelcomeCarpet:
            InOutConfiguration.WelcomeLightCarpetActive = !InOutConfiguration.WelcomeLightCarpetActive;
            InOutConfiguration.CarHomeWallpaperActive   = InOutConfiguration.WelcomeLightCarpetActive;
            break;
        case HmiTouchCommand::SelectAmbientSwatch0:
        case HmiTouchCommand::SelectAmbientSwatch1:
        case HmiTouchCommand::SelectAmbientSwatch2:
        case HmiTouchCommand::SelectAmbientSwatch3:
        case HmiTouchCommand::SelectAmbientSwatch4:
            InOutConfiguration.CabinAmbientColorIndex = static_cast<uint8_t>(
                static_cast<uint8_t>(Command) - static_cast<uint8_t>(HmiTouchCommand::SelectAmbientSwatch0));
            // Dual-purpose: swatches 0/1/2 also drive the Settings theme selector
            if (static_cast<uint8_t>(Command) <= static_cast<uint8_t>(HmiTouchCommand::SelectAmbientSwatch2))
            {
                InOutConfiguration.FrontierThemeMode = static_cast<uint8_t>(
                    static_cast<uint8_t>(Command) - static_cast<uint8_t>(HmiTouchCommand::SelectAmbientSwatch0));
            }
            break;

        case HmiTouchCommand::SelectRideHeightLow:
            InOutConfiguration.RideHeightPreset            = SuspensionHeightPreset::TrackLowered;
            InOutConfiguration.RideHeightMillimeters       = -25.0f;
            InOutConfiguration.SuspensionBounceDemoActive  = false;
            break;
        case HmiTouchCommand::SelectRideHeightNormal:
            InOutConfiguration.RideHeightPreset            = SuspensionHeightPreset::NormalRoad;
            InOutConfiguration.RideHeightMillimeters       = 0.0f;
            InOutConfiguration.SuspensionBounceDemoActive  = false;
            break;
        case HmiTouchCommand::SelectRideHeightLift:
            InOutConfiguration.RideHeightPreset            = SuspensionHeightPreset::RampLift;
            InOutConfiguration.RideHeightMillimeters       = 45.0f;
            InOutConfiguration.SuspensionBounceDemoActive  = false;
            break;
        case HmiTouchCommand::RideHeightDecrease:
            InOutConfiguration.SuspensionBounceDemoActive = false;
            InOutConfiguration.RideHeightMillimeters      = std::max(-45.0f, InOutConfiguration.RideHeightMillimeters - 10.0f);
            if (InOutConfiguration.RideHeightMillimeters <= -15.0f)      InOutConfiguration.RideHeightPreset = SuspensionHeightPreset::TrackLowered;
            else if (InOutConfiguration.RideHeightMillimeters >= 15.0f)  InOutConfiguration.RideHeightPreset = SuspensionHeightPreset::RampLift;
            else                                                         InOutConfiguration.RideHeightPreset = SuspensionHeightPreset::NormalRoad;
            break;
        case HmiTouchCommand::RideHeightIncrease:
            InOutConfiguration.SuspensionBounceDemoActive = false;
            InOutConfiguration.RideHeightMillimeters      = std::min(65.0f, InOutConfiguration.RideHeightMillimeters + 10.0f);
            if (InOutConfiguration.RideHeightMillimeters <= -15.0f)      InOutConfiguration.RideHeightPreset = SuspensionHeightPreset::TrackLowered;
            else if (InOutConfiguration.RideHeightMillimeters >= 15.0f)  InOutConfiguration.RideHeightPreset = SuspensionHeightPreset::RampLift;
            else                                                         InOutConfiguration.RideHeightPreset = SuspensionHeightPreset::NormalRoad;
            break;
        case HmiTouchCommand::ToggleSuspensionBounceDemo:
            InOutConfiguration.SuspensionBounceDemoActive = !InOutConfiguration.SuspensionBounceDemoActive;
            break;
        case HmiTouchCommand::SuspensionSoften:
            InOutConfiguration.SuspensionStiffness01 = std::max(0.10f, InOutConfiguration.SuspensionStiffness01 - 0.12f);
            break;
        case HmiTouchCommand::SuspensionStiffen:
            InOutConfiguration.SuspensionStiffness01 = std::min(1.00f, InOutConfiguration.SuspensionStiffness01 + 0.12f);
            break;
        case HmiTouchCommand::ToggleAntiRollBar:
            InOutConfiguration.AntiRollFirmActive = !InOutConfiguration.AntiRollFirmActive;
            break;

        case HmiTouchCommand::SelectSeatingSport:
            InOutConfiguration.SeatingPreset       = CabinSeatingPreset::DriverSport;
            InOutConfiguration.SeatReclineDegrees  = 18.0f;
            InOutConfiguration.SeatSlideNormalized = 0.45f;
            break;
        case HmiTouchCommand::SelectSeatingLounge:
            InOutConfiguration.SeatingPreset       = CabinSeatingPreset::ExecutiveLounge;
            InOutConfiguration.SeatReclineDegrees  = 42.0f;
            InOutConfiguration.SeatSlideNormalized = 0.82f;
            InOutConfiguration.SeatMassageMode     = 1u;
            break;
        case HmiTouchCommand::SelectSeatingCargo:
            InOutConfiguration.SeatingPreset       = CabinSeatingPreset::CargoFlatFold;
            InOutConfiguration.SeatReclineDegrees  = 20.0f;
            InOutConfiguration.SeatSlideNormalized = 0.40f;
            break;
        case HmiTouchCommand::SelectSeatingCamp:
            InOutConfiguration.SeatingPreset       = CabinSeatingPreset::CampRelax;
            InOutConfiguration.SeatReclineDegrees  = 46.0f;
            InOutConfiguration.SeatSlideNormalized = 0.90f;
            break;
        case HmiTouchCommand::SeatReclineDecrease:
            InOutConfiguration.SeatReclineDegrees = std::max(14.0f, InOutConfiguration.SeatReclineDegrees - 4.0f);
            break;
        case HmiTouchCommand::SeatReclineIncrease:
            InOutConfiguration.SeatReclineDegrees = std::min(46.0f, InOutConfiguration.SeatReclineDegrees + 4.0f);
            break;
        case HmiTouchCommand::SeatSlideForward:
            InOutConfiguration.SeatSlideNormalized = std::max(0.0f, InOutConfiguration.SeatSlideNormalized - 0.10f);
            break;
        case HmiTouchCommand::SeatSlideRearward:
            InOutConfiguration.SeatSlideNormalized = std::min(1.0f, InOutConfiguration.SeatSlideNormalized + 0.10f);
            break;
        case HmiTouchCommand::CycleSeatMassageMode:
            InOutConfiguration.SeatMassageMode = static_cast<uint8_t>((InOutConfiguration.SeatMassageMode + 1u) % 3u);
            break;

        // Discover Feed
        case HmiTouchCommand::FeedPreviousStory:
            InOutConfiguration.FeedArticleIndex = static_cast<uint8_t>((InOutConfiguration.FeedArticleIndex + 3u) % 4u);
            break;
        case HmiTouchCommand::FeedNextStory:
            InOutConfiguration.FeedArticleIndex = static_cast<uint8_t>((InOutConfiguration.FeedArticleIndex + 1u) % 4u);
            break;
        case HmiTouchCommand::FeedSelectStory0:
        case HmiTouchCommand::FeedSelectStory1:
        case HmiTouchCommand::FeedSelectStory2:
        case HmiTouchCommand::FeedSelectStory3:
            InOutConfiguration.FeedArticleIndex = static_cast<uint8_t>(
                static_cast<uint8_t>(Command) - static_cast<uint8_t>(HmiTouchCommand::FeedSelectStory0));
            break;
        case HmiTouchCommand::FeedToggleLike:
            InOutConfiguration.FeedLikedMask ^= static_cast<uint8_t>(1u << (InOutConfiguration.FeedArticleIndex % 4u));
            break;
        case HmiTouchCommand::FeedToggleBookmark:
            InOutConfiguration.FeedSavedMask ^= static_cast<uint8_t>(1u << (InOutConfiguration.FeedArticleIndex % 4u));
            break;
        case HmiTouchCommand::FeedToggleReader:
            InOutConfiguration.FeedReaderExpanded = !InOutConfiguration.FeedReaderExpanded;
            break;

        // Play Store
        case HmiTouchCommand::MarketFilterAll:
            InOutConfiguration.MarketCategoryIndex = 0u;
            break;
        case HmiTouchCommand::MarketFilterDriving:
            InOutConfiguration.MarketCategoryIndex = 1u;
            break;
        case HmiTouchCommand::MarketFilterMedia:
            InOutConfiguration.MarketCategoryIndex = 2u;
            break;
        case HmiTouchCommand::MarketTriggerSlot0:
        case HmiTouchCommand::MarketTriggerSlot1:
        case HmiTouchCommand::MarketTriggerSlot2:
        case HmiTouchCommand::MarketTriggerSlot3:
        case HmiTouchCommand::MarketTriggerSlot4:
        case HmiTouchCommand::MarketTriggerSlot5:
        {
            const uint8_t Slot = static_cast<uint8_t>(
                static_cast<uint8_t>(Command) - static_cast<uint8_t>(HmiTouchCommand::MarketTriggerSlot0));
            const uint8_t Bit = static_cast<uint8_t>(1u << Slot);
            if ((InOutConfiguration.MarketInstalledMask & Bit) != 0u)
            {
                if (Slot == 0u)      InOutConfiguration.ActivePage = HmiPageCategory::VehicleDynamics;
                else if (Slot == 1u) InOutConfiguration.ActivePage = HmiPageCategory::VehicleCustomizerApp;
                else if (Slot == 2u) InOutConfiguration.ActivePage = HmiPageCategory::CabinClimate;
                else                 InOutConfiguration.MarketInstalledMask &= static_cast<uint8_t>(~Bit);
            }
            else if (InOutConfiguration.MarketDownloadingSlot < 0)
            {
                InOutConfiguration.MarketDownloadingSlot    = static_cast<int8_t>(Slot);
                InOutConfiguration.MarketDownloadProgress01 = 0.08f;
            }
            break;
        }

        // Game Center (6-Game 3D & 2.5D Flagship Arcade Suite)
        case HmiTouchCommand::ArcadeSelectGameOutrun:
        case HmiTouchCommand::ArcadeSelectGameDrift:
        case HmiTouchCommand::ArcadeSelectGameSlalom:
        case HmiTouchCommand::ArcadeSelectGameLumina:
        case HmiTouchCommand::ArcadeSelectGameWarp:
        case HmiTouchCommand::ArcadeSelectGamePrism:
        {
            if (Command == HmiTouchCommand::ArcadeSelectGameOutrun)      InOutConfiguration.ArcadeSelectedGame = ArcadeGameSelection::HighwayOutrun;
            else if (Command == HmiTouchCommand::ArcadeSelectGameDrift)  InOutConfiguration.ArcadeSelectedGame = ArcadeGameSelection::TougeDriftArena;
            else if (Command == HmiTouchCommand::ArcadeSelectGameSlalom) InOutConfiguration.ArcadeSelectedGame = ArcadeGameSelection::ParktronicSlalom;
            else if (Command == HmiTouchCommand::ArcadeSelectGameLumina) InOutConfiguration.ArcadeSelectedGame = ArcadeGameSelection::LuminaSprints25D;
            else if (Command == HmiTouchCommand::ArcadeSelectGameWarp)   InOutConfiguration.ArcadeSelectedGame = ArcadeGameSelection::HyperWarpTube;
            else                                                         InOutConfiguration.ArcadeSelectedGame = ArcadeGameSelection::OrbitPrismBreaker;
            InOutConfiguration.ArcadeRoundOver          = false;
            InOutConfiguration.ArcadeShieldCount        = 3u;
            InOutConfiguration.ArcadePlayerLane         = 1;
            InOutConfiguration.ArcadeComboMultiplier    = 1u;
            InOutConfiguration.ArcadeComboTimerSec      = 0.0f;
            InOutConfiguration.ArcadeNearMissFlashSec   = 0.0f;
            InOutConfiguration.ArcadeBoostRemainingSec  = 0.0f;
            InOutConfiguration.ArcadeHitCooldownSec     = 0.0f;
            InOutConfiguration.ArcadeSlalomPosX         = -13.0f;
            InOutConfiguration.ArcadeSlalomPosY         = -2.4f;
            InOutConfiguration.ArcadeSlalomHeadingRad   = 0.0f;
            InOutConfiguration.ArcadeSlalomReverseGear  = false;
            InOutConfiguration.ArcadeLuminaScrollX      = 2.2f;
            InOutConfiguration.ArcadeLuminaPlayerZ      = 1.4f;
            InOutConfiguration.ArcadeLuminaVelZ         = 0.0f;
            InOutConfiguration.ArcadeLuminaGrounded     = true;
            InOutConfiguration.ArcadeLuminaGliding      = false;
            InOutConfiguration.ArcadeLuminaDashSec      = 0.0f;
            InOutConfiguration.ArcadeLuminaChimeMask    = 0u;
            InOutConfiguration.ArcadeLuminaBeetleMask   = 0u;
            InOutConfiguration.ArcadeWarpAngleRad       = 0.0f;
            InOutConfiguration.ArcadeWarpVelRad         = 0.0f;
            InOutConfiguration.ArcadeWarpDepth          = 0.0f;
            InOutConfiguration.ArcadeWarpPhaseSec       = 0.0f;
            InOutConfiguration.ArcadeWarpRingZ          = { 14.0f, 26.0f, 38.0f, 50.0f };
            InOutConfiguration.ArcadePrismPaddleX       = 0.0f;
            InOutConfiguration.ArcadePrismBallX         = 0.0f;
            InOutConfiguration.ArcadePrismBallY         = -3.2f;
            InOutConfiguration.ArcadePrismBallVx        = 4.6f;
            InOutConfiguration.ArcadePrismBallVy        = 6.8f;
            InOutConfiguration.ArcadePrismBrickMask     = 0x00FFFFFFu;
            break;
        }
        case HmiTouchCommand::ArcadeSecondaryAction:
            if (!InOutConfiguration.ArcadeRoundOver)
            {
                if (InOutConfiguration.ArcadeSelectedGame == ArcadeGameSelection::LuminaSprints25D)
                {
                    InOutConfiguration.ArcadeLuminaDashSec = 0.42f;
                    InOutConfiguration.ArcadeLuminaVelZ    = std::max(InOutConfiguration.ArcadeLuminaVelZ, 2.2f);
                }
                else if (InOutConfiguration.ArcadeSelectedGame == ArcadeGameSelection::HyperWarpTube)
                {
                    InOutConfiguration.ArcadeWarpPhaseSec = 1.6f;
                }
                else
                {
                    InOutConfiguration.ArcadeBoostRemainingSec = 2.0f;
                }
            }
            break;
        case HmiTouchCommand::ArcadeToggleGearReverse:
            InOutConfiguration.ArcadeSlalomReverseGear = !InOutConfiguration.ArcadeSlalomReverseGear;
            break;
        case HmiTouchCommand::ArcadeSteerLeft:
            if (!InOutConfiguration.ArcadeRoundOver)
            {
                InOutConfiguration.ArcadePlayerLane = static_cast<int8_t>(std::max<int>(0, InOutConfiguration.ArcadePlayerLane - 1));
            }
            break;
        case HmiTouchCommand::ArcadeSteerRight:
            if (!InOutConfiguration.ArcadeRoundOver)
            {
                InOutConfiguration.ArcadePlayerLane = static_cast<int8_t>(std::min<int>(2, InOutConfiguration.ArcadePlayerLane + 1));
            }
            break;
        case HmiTouchCommand::ArcadeSelectLane0:
        case HmiTouchCommand::ArcadeSelectLane1:
        case HmiTouchCommand::ArcadeSelectLane2:
            if (!InOutConfiguration.ArcadeRoundOver)
            {
                if (InOutConfiguration.ArcadeSelectedGame == ArcadeGameSelection::LuminaSprints25D)
                {
                    if (InOutConfiguration.ArcadeLuminaGrounded)
                    {
                        InOutConfiguration.ArcadeLuminaVelZ     = 11.8f;
                        InOutConfiguration.ArcadeLuminaGrounded = false;
                        InOutConfiguration.ArcadeLuminaGliding  = false;
                    }
                    else
                    {
                        InOutConfiguration.ArcadeLuminaGliding = !InOutConfiguration.ArcadeLuminaGliding;
                    }
                }
                else
                {
                    InOutConfiguration.ArcadePlayerLane = static_cast<int8_t>(
                        static_cast<uint8_t>(Command) - static_cast<uint8_t>(HmiTouchCommand::ArcadeSelectLane0));
                }
            }
            break;
        case HmiTouchCommand::ArcadeTriggerBoost:
            if (!InOutConfiguration.ArcadeRoundOver)
            {
                if (InOutConfiguration.ArcadeSelectedGame == ArcadeGameSelection::LuminaSprints25D)
                {
                    if (InOutConfiguration.ArcadeLuminaGrounded)
                    {
                        InOutConfiguration.ArcadeLuminaVelZ     = 11.8f;
                        InOutConfiguration.ArcadeLuminaGrounded = false;
                        InOutConfiguration.ArcadeLuminaGliding  = false;
                    }
                    else
                    {
                        InOutConfiguration.ArcadeLuminaGliding = !InOutConfiguration.ArcadeLuminaGliding;
                    }
                }
                else if (InOutConfiguration.ArcadeSelectedGame == ArcadeGameSelection::HyperWarpTube)
                {
                    InOutConfiguration.ArcadeWarpPhaseSec = 1.6f;
                }
                else if (InOutConfiguration.ArcadeBoostRemainingSec <= 0.05f)
                {
                    InOutConfiguration.ArcadeBoostRemainingSec = 2.4f;
                }
            }
            break;
        case HmiTouchCommand::ArcadePlayAgain:
            InOutConfiguration.ArcadeRoundOver          = false;
            InOutConfiguration.ArcadeScorePoints        = 0u;
            InOutConfiguration.ArcadeShieldCount        = 3u;
            InOutConfiguration.ArcadePlayerLane         = 1;
            InOutConfiguration.ArcadeComboMultiplier    = 1u;
            InOutConfiguration.ArcadeComboTimerSec      = 0.0f;
            InOutConfiguration.ArcadeNearMissFlashSec   = 0.0f;
            InOutConfiguration.ArcadeTrafficProgress01  = { 0.08f, 0.44f, 0.76f };
            InOutConfiguration.ArcadeTrafficLane        = { 0u, 2u, 0u };
            InOutConfiguration.ArcadeBonusOrbProgress01 = 0.28f;
            InOutConfiguration.ArcadeBonusOrbLane       = 1u;
            InOutConfiguration.ArcadeBoostRemainingSec  = 0.0f;
            InOutConfiguration.ArcadeHitCooldownSec     = 0.0f;
            InOutConfiguration.ArcadeSlalomPosX         = -13.0f;
            InOutConfiguration.ArcadeSlalomPosY         = -2.4f;
            InOutConfiguration.ArcadeSlalomHeadingRad   = 0.0f;
            InOutConfiguration.ArcadeSlalomReverseGear  = false;
            // Game 3: Lumina Sprints 2.5D reset
            InOutConfiguration.ArcadeLuminaScrollX      = 2.2f;
            InOutConfiguration.ArcadeLuminaPlayerZ      = 1.40f;
            InOutConfiguration.ArcadeLuminaVelZ         = 0.0f;
            InOutConfiguration.ArcadeLuminaSpeedX       = 6.4f;
            InOutConfiguration.ArcadeLuminaGrounded     = true;
            InOutConfiguration.ArcadeLuminaGliding      = false;
            InOutConfiguration.ArcadeLuminaDashSec      = 0.0f;
            InOutConfiguration.ArcadeLuminaChimeMask    = 0u;
            InOutConfiguration.ArcadeLuminaBeetleMask   = 0u;
            InOutConfiguration.ArcadeLuminaChimesTotal  = 0u;
            // Game 4: Hyper Warp Tube reset
            InOutConfiguration.ArcadeWarpAngleRad       = 0.0f;
            InOutConfiguration.ArcadeWarpDepth          = 0.0f;
            InOutConfiguration.ArcadeWarpPhaseSec       = 0.0f;
            InOutConfiguration.ArcadeWarpRingZ          = { 14.0f, 26.0f, 38.0f, 50.0f };
            InOutConfiguration.ArcadeWarpGapSector      = { 0u, 3u, 6u, 1u };
            // Game 5: Orbit Prism Breaker reset
            InOutConfiguration.ArcadePrismPaddleX       = 0.0f;
            InOutConfiguration.ArcadePrismBallX         = 0.0f;
            InOutConfiguration.ArcadePrismBallY         = -3.4f;
            InOutConfiguration.ArcadePrismBallVx        = 4.6f;
            InOutConfiguration.ArcadePrismBallVy        = 6.2f;
            InOutConfiguration.ArcadePrismBrickMask     = 0x00FFFFFFu;
            break;

        // Themes & Files
        case HmiTouchCommand::ThemeSelectCluster0:
        case HmiTouchCommand::ThemeSelectCluster1:
        case HmiTouchCommand::ThemeSelectCluster2:
        case HmiTouchCommand::ThemeSelectCluster3:
        case HmiTouchCommand::ThemeSelectCluster4:
            InOutConfiguration.ClusterTheme = static_cast<ClusterDesignTheme>(
                static_cast<uint8_t>(Command) - static_cast<uint8_t>(HmiTouchCommand::ThemeSelectCluster0));
            break;
        case HmiTouchCommand::ThemeCycleDashWidgets:
            InOutConfiguration.WidgetLayout = static_cast<DashboardWidgetLayout>(
                (static_cast<uint8_t>(InOutConfiguration.WidgetLayout) + 1u) %
                static_cast<uint8_t>(DashboardWidgetLayout::Count));
            break;
        case HmiTouchCommand::RadioStepStationDown:
            InOutConfiguration.RadioFrequencyMhz = std::max(88.1f, InOutConfiguration.RadioFrequencyMhz - 0.4f);
            break;
        case HmiTouchCommand::RadioStepStationUp:
            InOutConfiguration.RadioFrequencyMhz = std::min(107.9f, InOutConfiguration.RadioFrequencyMhz + 0.4f);
            break;
        case HmiTouchCommand::StorageSelectSlot0:
        case HmiTouchCommand::StorageSelectSlot1:
        case HmiTouchCommand::StorageSelectSlot2:
        case HmiTouchCommand::StorageSelectSlot3:
        case HmiTouchCommand::StorageSelectSlot4:
            InOutConfiguration.StorageSelectedSlot = static_cast<uint8_t>(
                static_cast<uint8_t>(Command) - static_cast<uint8_t>(HmiTouchCommand::StorageSelectSlot0));
            break;

        // 3-Column Messenger Application interactive commands
        case HmiTouchCommand::MessengerSelectThread0:
        case HmiTouchCommand::MessengerSelectThread1:
        case HmiTouchCommand::MessengerSelectThread2:
        case HmiTouchCommand::MessengerSelectThread3:
        case HmiTouchCommand::MessengerSelectThread4:
        case HmiTouchCommand::MessengerSelectThread5:
        case HmiTouchCommand::MessengerSelectThread6:
        case HmiTouchCommand::MessengerSelectThread7:
            InOutConfiguration.MessengerSelectedThread = static_cast<uint8_t>(
                static_cast<uint8_t>(Command) - static_cast<uint8_t>(HmiTouchCommand::MessengerSelectThread0));
            InOutConfiguration.MessengerSentMessageCount = static_cast<uint8_t>(
                InOutConfiguration.MessengerExtraMessages[InOutConfiguration.MessengerSelectedThread].size());
            InOutConfiguration.MessengerChatScrollPx = 0.0f;
            break;
        case HmiTouchCommand::MessengerSelectThread8:
        case HmiTouchCommand::MessengerSelectThread9:
        case HmiTouchCommand::MessengerSelectThread10:
        case HmiTouchCommand::MessengerSelectThread11:
            InOutConfiguration.MessengerSelectedThread = static_cast<uint8_t>(
                8u + (static_cast<uint8_t>(Command) - static_cast<uint8_t>(HmiTouchCommand::MessengerSelectThread8)));
            InOutConfiguration.MessengerSentMessageCount = static_cast<uint8_t>(
                InOutConfiguration.MessengerExtraMessages[InOutConfiguration.MessengerSelectedThread].size());
            InOutConfiguration.MessengerChatScrollPx = 0.0f;
            break;
        case HmiTouchCommand::MessengerToggleLightTheme:
            InOutConfiguration.MessengerLightTheme = !InOutConfiguration.MessengerLightTheme;
            break;
        case HmiTouchCommand::MessengerCycleAccentTint:
            InOutConfiguration.MessengerAccentTintIndex = static_cast<uint8_t>((InOutConfiguration.MessengerAccentTintIndex + 1u) % 5u);
            break;
        case HmiTouchCommand::MessengerCycleEmojiSymbol:
            InOutConfiguration.MessengerEmojiIndex = static_cast<uint8_t>((InOutConfiguration.MessengerEmojiIndex + 1u) % 4u);
            break;
        case HmiTouchCommand::MessengerSendQuickMessage:
        {
            static constexpr std::array<const char*, 6u> kQuickReplies {{
                "On my way now - pulling up to the front gate!",
                "Sounds awesome! Bringing espresso for the crew.",
                "Parked downstairs in bay 2 - heading up now!",
                "Telemetry synced - see everyone in five minutes.",
                "Just checked the ETA, traffic is totally clear.",
                "Save me a spot, grabbing my charger cable now."
            }};
            const size_t ThreadIdx = static_cast<size_t>(InOutConfiguration.MessengerSelectedThread) % InOutConfiguration.MessengerExtraMessages.size();
            const size_t PickIdx   = static_cast<size_t>(InOutConfiguration.MessengerSentMessageCount + InOutConfiguration.MessengerEmojiIndex) % kQuickReplies.size();
            InOutConfiguration.MessengerExtraMessages[ThreadIdx].emplace_back(kQuickReplies[PickIdx]);
            InOutConfiguration.MessengerSentMessageCount = static_cast<uint8_t>(InOutConfiguration.MessengerSentMessageCount + 1u);
            InOutConfiguration.MessengerChatScrollPx = 0.0f;
            break;
        }
        case HmiTouchCommand::MessengerScrollChatUp:
            InOutConfiguration.MessengerChatScrollPx = std::min(
                std::max(0.0f, InOutConfiguration.MessengerChatMaxScrollPx),
                InOutConfiguration.MessengerChatScrollPx + 128.0f);
            break;
        case HmiTouchCommand::MessengerScrollChatDown:
            InOutConfiguration.MessengerChatScrollPx = std::max(
                0.0f, InOutConfiguration.MessengerChatScrollPx - 128.0f);
            break;
        case HmiTouchCommand::MessengerScrollChatToBottom:
            InOutConfiguration.MessengerChatScrollPx = 0.0f;
            break;
        case HmiTouchCommand::MessengerScrollThreadsUp:
            InOutConfiguration.MessengerThreadScrollPx = std::max(
                0.0f, InOutConfiguration.MessengerThreadScrollPx - 104.0f);
            break;
        case HmiTouchCommand::MessengerScrollThreadsDown:
            InOutConfiguration.MessengerThreadScrollPx = std::min(
                std::max(0.0f, InOutConfiguration.MessengerThreadMaxScrollPx),
                InOutConfiguration.MessengerThreadScrollPx + 104.0f);
            break;
        case HmiTouchCommand::MessengerToggleVoiceCall:
            InOutConfiguration.MessengerVoiceCallActive = !InOutConfiguration.MessengerVoiceCallActive;
            if (InOutConfiguration.MessengerVoiceCallActive) InOutConfiguration.MessengerVideoCallActive = false;
            else InOutConfiguration.MessengerCallTimerSec = 0.0f;
            break;
        case HmiTouchCommand::MessengerToggleVideoCall:
            InOutConfiguration.MessengerVideoCallActive = !InOutConfiguration.MessengerVideoCallActive;
            if (InOutConfiguration.MessengerVideoCallActive) InOutConfiguration.MessengerVoiceCallActive = false;
            else InOutConfiguration.MessengerCallTimerSec = 0.0f;
            break;
        case HmiTouchCommand::MessengerCyclePhotoOffset:
            InOutConfiguration.MessengerPhotoPageOffset = static_cast<uint8_t>((InOutConfiguration.MessengerPhotoPageOffset + 1u) % 3u);
            break;


        //------------------------------------------------------------------------------------------
        //                     FRONTIEROS v3.7.2 COMMAND SET (148u .. 255u)
        //------------------------------------------------------------------------------------------

        case HmiTouchCommand::ToggleControlShade:
            InOutConfiguration.ControlShadeVisible = !InOutConfiguration.ControlShadeVisible;
            break;
        case HmiTouchCommand::DismissLockScreen:
            InOutConfiguration.LockOverlayEngaged = false;
            break;
        case HmiTouchCommand::EngageLockScreen:
            InOutConfiguration.LockOverlayEngaged = true;
            break;
        case HmiTouchCommand::DismissHeadsUpBanner:
            InOutConfiguration.WelcomeBannerVisible = false;
            break;
        case HmiTouchCommand::StepVolumeDown:
            InOutConfiguration.MasterVolumePercent = static_cast<uint8_t>(
                std::max(0, static_cast<int>(InOutConfiguration.MasterVolumePercent) - 5));
            break;
        case HmiTouchCommand::StepVolumeUp:
            InOutConfiguration.MasterVolumePercent = static_cast<uint8_t>(
                std::min(100, static_cast<int>(InOutConfiguration.MasterVolumePercent) + 5));
            break;
        case HmiTouchCommand::TogglePushToTalk:
            // Dual-purpose: dock/shade PTT opens Team Radio when not already on it
            if (!InOutConfiguration.PushToTalkTransmitting)
            {
                InOutConfiguration.PushToTalkTransmitting = true;
                if (InOutConfiguration.ActivePage != HmiPageCategory::MediaAcoustics)
                {
                    InOutConfiguration.ActivePage          = HmiPageCategory::MediaAcoustics;
                    InOutConfiguration.LauncherAllAppsOpen = false;
                }
            }
            else
            {
                InOutConfiguration.PushToTalkTransmitting = false;
            }
            break;
        case HmiTouchCommand::ClearNotificationList:
            InOutConfiguration.WelcomeBannerVisible = false;
            break;
        case HmiTouchCommand::LaunchCockpitClusterApp:
            InOutConfiguration.ActivePage          = HmiPageCategory::CockpitClusterApp;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::LaunchEnergyPowertrainApp:
            InOutConfiguration.ActivePage          = HmiPageCategory::EnergyPowertrainApp;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::LaunchWalletFinanceApp:
            InOutConfiguration.ActivePage          = HmiPageCategory::WalletFinanceApp;
            InOutConfiguration.LauncherAllAppsOpen = false;
            break;
        case HmiTouchCommand::ToggleTuneSeeThrough:
            InOutConfiguration.TuneSeeThroughActive = !InOutConfiguration.TuneSeeThroughActive;
            break;
        case HmiTouchCommand::SelectCameraPreset0:
            InOutConfiguration.VehicleCameraAnglePreset = 0u;
            break;
        case HmiTouchCommand::SelectCameraPreset1:
            InOutConfiguration.VehicleCameraAnglePreset = 1u;
            break;
        case HmiTouchCommand::SelectCameraPreset2:
            InOutConfiguration.VehicleCameraAnglePreset = 2u;
            break;
        case HmiTouchCommand::SelectCameraPreset3:
            InOutConfiguration.VehicleCameraAnglePreset = 3u;
            break;
        case HmiTouchCommand::SelectCameraPreset4:
            InOutConfiguration.VehicleCameraAnglePreset = 4u;
            break;
        case HmiTouchCommand::SelectTuneTab0:
            InOutConfiguration.TuneActiveTab = 0u;
            break;
        case HmiTouchCommand::SelectTuneTab1:
            InOutConfiguration.TuneActiveTab = 1u;
            break;
        case HmiTouchCommand::SelectTuneTab2:
            InOutConfiguration.TuneActiveTab = 2u;
            break;
        case HmiTouchCommand::SelectTuneTab3:
            InOutConfiguration.TuneActiveTab = 3u;
            break;
        case HmiTouchCommand::SelectTuneTab4:
            InOutConfiguration.TuneActiveTab = 4u;
            break;
        case HmiTouchCommand::SelectTuneTab5:
            InOutConfiguration.TuneActiveTab = 5u;
            break;
        case HmiTouchCommand::SelectTuneTab6:
            InOutConfiguration.TuneActiveTab = 6u;
            break;
        case HmiTouchCommand::SelectTuneTab7:
            InOutConfiguration.TuneActiveTab = 7u;
            break;
        case HmiTouchCommand::RevertTuneConfiguration:
            InOutConfiguration.SuspensionStiffness01 = 0.68f;
            InOutConfiguration.DriveProfile          = VehicleDriveProfile::Sport;
            InOutConfiguration.StabilityEscEnabled   = true;
            InOutConfiguration.TractionTcsEnabled    = true;
            InOutConfiguration.ActiveAeroEnabled     = true;
            InOutConfiguration.AntiRollFirmActive    = true;
            break;
        case HmiTouchCommand::ApplyTuneConfiguration:
            break;
        case HmiTouchCommand::TogglePaintNightPreview:
            InOutConfiguration.PaintNightPreviewActive = !InOutConfiguration.PaintNightPreviewActive;
            break;
        case HmiTouchCommand::SelectPaintSkin0:
            InOutConfiguration.PaintSkinIndex = 0u;
            break;
        case HmiTouchCommand::SelectPaintSkin1:
            InOutConfiguration.PaintSkinIndex = 1u;
            break;
        case HmiTouchCommand::SelectPaintSkin2:
            InOutConfiguration.PaintSkinIndex = 2u;
            break;
        case HmiTouchCommand::SelectPaintSkin3:
            InOutConfiguration.PaintSkinIndex = 3u;
            break;
        case HmiTouchCommand::SelectPaintSkin4:
            InOutConfiguration.PaintSkinIndex = 4u;
            break;
        case HmiTouchCommand::SelectPaintSkin5:
            InOutConfiguration.PaintSkinIndex = 5u;
            break;
        case HmiTouchCommand::SelectPaintSkin6:
            InOutConfiguration.PaintSkinIndex = 6u;
            break;
        case HmiTouchCommand::SelectPaintZone0:
            InOutConfiguration.PaintZoneIndex = 0u;
            break;
        case HmiTouchCommand::SelectPaintZone1:
            InOutConfiguration.PaintZoneIndex = 1u;
            break;
        case HmiTouchCommand::SelectPaintZone2:
            InOutConfiguration.PaintZoneIndex = 2u;
            break;
        case HmiTouchCommand::SelectPaintZone3:
            InOutConfiguration.PaintZoneIndex = 3u;
            break;
        case HmiTouchCommand::SelectPaintZone4:
            InOutConfiguration.PaintZoneIndex = 4u;
            break;
        case HmiTouchCommand::SelectPaintZone5:
            InOutConfiguration.PaintZoneIndex = 5u;
            break;
        case HmiTouchCommand::SelectPaintSwatch0:
        case HmiTouchCommand::SelectPaintSwatch1:
        case HmiTouchCommand::SelectPaintSwatch2:
        case HmiTouchCommand::SelectPaintSwatch3:
        case HmiTouchCommand::SelectPaintSwatch4:
        case HmiTouchCommand::SelectPaintSwatch5:
        case HmiTouchCommand::SelectPaintSwatch6:
        case HmiTouchCommand::SelectPaintSwatch7:
        case HmiTouchCommand::SelectPaintSwatch8:
        case HmiTouchCommand::SelectPaintSwatch9:
        {
            const uint8_t SwatchIndex = static_cast<uint8_t>(
                static_cast<uint8_t>(Command) - static_cast<uint8_t>(HmiTouchCommand::SelectPaintSwatch0));
            InOutConfiguration.PaintSwatchIndex = SwatchIndex;
            InOutConfiguration.PaintBodyRed     = kPaintSwatches[SwatchIndex].Tint.Red;
            InOutConfiguration.PaintBodyGreen   = kPaintSwatches[SwatchIndex].Tint.Green;
            InOutConfiguration.PaintBodyBlue    = kPaintSwatches[SwatchIndex].Tint.Blue;
            break;
        }
        case HmiTouchCommand::ApplyPaintConfiguration:
            break;
        case HmiTouchCommand::ToggleLightingInteriorTab:
            InOutConfiguration.LightingInteriorTab = !InOutConfiguration.LightingInteriorTab;
            break;
        case HmiTouchCommand::SelectLightingZone0:
            InOutConfiguration.LightingZoneIndex = 0u;
            break;
        case HmiTouchCommand::SelectLightingZone1:
            InOutConfiguration.LightingZoneIndex = 1u;
            break;
        case HmiTouchCommand::SelectLightingZone2:
            InOutConfiguration.LightingZoneIndex = 2u;
            break;
        case HmiTouchCommand::SelectLightingZone3:
            InOutConfiguration.LightingZoneIndex = 3u;
            break;
        case HmiTouchCommand::SelectLightingZone4:
            InOutConfiguration.LightingZoneIndex = 4u;
            break;
        case HmiTouchCommand::SelectLightingZone5:
            InOutConfiguration.LightingZoneIndex = 5u;
            break;
        case HmiTouchCommand::SelectLightingZone6:
            InOutConfiguration.LightingZoneIndex = 6u;
            break;
        case HmiTouchCommand::SelectLightingScene0:
            InOutConfiguration.LightingSceneIndex = 0u;
            break;
        case HmiTouchCommand::SelectLightingScene1:
            InOutConfiguration.LightingSceneIndex = 1u;
            break;
        case HmiTouchCommand::SelectLightingScene2:
            InOutConfiguration.LightingSceneIndex = 2u;
            break;
        case HmiTouchCommand::SelectLightingScene3:
            InOutConfiguration.LightingSceneIndex = 3u;
            break;
        case HmiTouchCommand::SelectLightingScene4:
            InOutConfiguration.LightingSceneIndex = 4u;
            break;
        case HmiTouchCommand::SelectLightingScene5:
            InOutConfiguration.LightingSceneIndex = 5u;
            break;
        case HmiTouchCommand::ToggleLightingActiveZone:
            InOutConfiguration.LightingZoneEnableMask = static_cast<uint8_t>(
                InOutConfiguration.LightingZoneEnableMask ^
                (1u << std::min<uint8_t>(InOutConfiguration.LightingZoneIndex, 6u)));
            break;
        case HmiTouchCommand::SelectCockpitModeLive:
            InOutConfiguration.CockpitPreviewMode = 0u;
            break;
        case HmiTouchCommand::SelectCockpitModeSweep:
            InOutConfiguration.CockpitPreviewMode = 1u;
            break;
        case HmiTouchCommand::SelectCockpitModeIdle:
            InOutConfiguration.CockpitPreviewMode = 2u;
            break;
        case HmiTouchCommand::SelectPowertrainGas:
            InOutConfiguration.EnergyPowertrainMode = 0u;
            break;
        case HmiTouchCommand::SelectPowertrainDiesel:
            InOutConfiguration.EnergyPowertrainMode = 1u;
            break;
        case HmiTouchCommand::SelectPowertrainHybrid:
            InOutConfiguration.EnergyPowertrainMode = 2u;
            break;
        case HmiTouchCommand::SelectPowertrainElectric:
            InOutConfiguration.EnergyPowertrainMode = 3u;
            break;
        case HmiTouchCommand::SelectChargerOption0:
            InOutConfiguration.EnergyChargerSelection = 0u;
            break;
        case HmiTouchCommand::SelectChargerOption1:
            InOutConfiguration.EnergyChargerSelection = 1u;
            break;
        case HmiTouchCommand::SelectChargerOption2:
            InOutConfiguration.EnergyChargerSelection = 2u;
            break;
        case HmiTouchCommand::SelectChargerOption3:
            InOutConfiguration.EnergyChargerSelection = 3u;
            break;
        case HmiTouchCommand::StepChargeLimitDown:
            InOutConfiguration.EnergyTargetChargePct = static_cast<uint8_t>(
                std::max(50, static_cast<int>(InOutConfiguration.EnergyTargetChargePct) - 5));
            break;
        case HmiTouchCommand::StepChargeLimitUp:
            InOutConfiguration.EnergyTargetChargePct = static_cast<uint8_t>(
                std::min(100, static_cast<int>(InOutConfiguration.EnergyTargetChargePct) + 5));
            break;
        case HmiTouchCommand::TriggerChargingSession:
            InOutConfiguration.EnergyChargingSessionActive = !InOutConfiguration.EnergyChargingSessionActive;
            break;
        case HmiTouchCommand::ConnectEndpointEos:
            InOutConfiguration.OnlineServerSelection   = 1u;
            InOutConfiguration.OnlineLobbyReadyActive  = false;
            break;
        case HmiTouchCommand::ConnectEndpointPhoton:
            InOutConfiguration.OnlineServerSelection   = 2u;
            InOutConfiguration.OnlineLobbyReadyActive  = false;
            break;
        case HmiTouchCommand::ConnectEndpointGameLift:
            InOutConfiguration.OnlineServerSelection   = 3u;
            InOutConfiguration.OnlineLobbyReadyActive  = false;
            break;
        case HmiTouchCommand::ConnectEndpointDedicated:
            InOutConfiguration.OnlineServerSelection   = 4u;
            InOutConfiguration.OnlineLobbyReadyActive  = false;
            break;
        case HmiTouchCommand::ToggleOnlineReadyStatus:
            InOutConfiguration.OnlineLobbyReadyActive = !InOutConfiguration.OnlineLobbyReadyActive;
            break;
        case HmiTouchCommand::DisconnectOnlineEndpoint:
            InOutConfiguration.OnlineServerSelection  = 0u;
            InOutConfiguration.OnlineLobbyReadyActive = false;
            break;
        case HmiTouchCommand::SelectWalletSection0:
            InOutConfiguration.WalletSectionTab = 0u;
            break;
        case HmiTouchCommand::SelectWalletSection1:
            InOutConfiguration.WalletSectionTab = 1u;
            break;
        case HmiTouchCommand::SelectWalletSection2:
            InOutConfiguration.WalletSectionTab = 2u;
            break;
        case HmiTouchCommand::WalletDepositDemoFunds:
            InOutConfiguration.WalletBalanceDollars += 500.0f;
            break;
        case HmiTouchCommand::SelectWalletTier0:
            InOutConfiguration.WalletTierSelection = 0u;
            break;
        case HmiTouchCommand::SelectWalletTier1:
            InOutConfiguration.WalletTierSelection = 1u;
            break;
        case HmiTouchCommand::SelectWalletTier2:
            InOutConfiguration.WalletTierSelection = 2u;
            break;
        case HmiTouchCommand::SelectWalletTier3:
            InOutConfiguration.WalletTierSelection = 3u;
            break;
        case HmiTouchCommand::SwapExchangeCurrencies:
        {
            const uint8_t HeldCoin = InOutConfiguration.ExchangeSellCoinIndex;
            InOutConfiguration.ExchangeSellCoinIndex = InOutConfiguration.ExchangeBuyCoinIndex;
            InOutConfiguration.ExchangeBuyCoinIndex  = HeldCoin;
            break;
        }
        case HmiTouchCommand::CycleExchangeSellCoin:
            InOutConfiguration.ExchangeSellCoinIndex = static_cast<uint8_t>(
                (InOutConfiguration.ExchangeSellCoinIndex + 1u) % 5u);
            break;
        case HmiTouchCommand::CycleExchangeBuyCoin:
            InOutConfiguration.ExchangeBuyCoinIndex = static_cast<uint8_t>(
                (InOutConfiguration.ExchangeBuyCoinIndex + 1u) % 5u);
            break;
        case HmiTouchCommand::ExchangePresetQuarter:
            InOutConfiguration.ExchangeInputQuantity = InOutConfiguration.WalletVoltCoinBalance * 0.25f;
            break;
        case HmiTouchCommand::ExchangePresetHalf:
            InOutConfiguration.ExchangeInputQuantity = InOutConfiguration.WalletVoltCoinBalance * 0.50f;
            break;
        case HmiTouchCommand::ExchangePresetThreeQuarter:
            InOutConfiguration.ExchangeInputQuantity = InOutConfiguration.WalletVoltCoinBalance * 0.75f;
            break;
        case HmiTouchCommand::ExchangePresetMaximum:
            InOutConfiguration.ExchangeInputQuantity = InOutConfiguration.WalletVoltCoinBalance;
            break;
        case HmiTouchCommand::ExchangeClearInput:
            InOutConfiguration.ExchangeInputQuantity = 0.0f;
            break;
        case HmiTouchCommand::ExchangeDigit1:
        case HmiTouchCommand::ExchangeDigit2:
        case HmiTouchCommand::ExchangeDigit3:
        case HmiTouchCommand::ExchangeDigit4:
        {
            const float DigitValue = static_cast<float>(
                static_cast<uint32_t>(Command) - static_cast<uint32_t>(HmiTouchCommand::ExchangeDigit1) + 1u);
            InOutConfiguration.ExchangeInputQuantity = std::min(
                999999.0f, InOutConfiguration.ExchangeInputQuantity * 10.0f + DigitValue);
            break;
        }
        case HmiTouchCommand::ExchangeExecuteSwap:
            InOutConfiguration.WalletVoltCoinBalance = std::max(
                0.0f, InOutConfiguration.WalletVoltCoinBalance - InOutConfiguration.ExchangeInputQuantity);
            InOutConfiguration.ExchangeInputQuantity = 0.0f;
            break;
        case HmiTouchCommand::None:
        default:
            break;
    }

    if (Command != HmiTouchCommand::None)
    {
        InOutConfiguration.TouchPulse01 = 1.0f;
    }
}
std::span<const uint8_t> CenterConsoleHmiEncoder::InspectWaveformTexelsRgba8() const noexcept
{
    return WaveformTexelsRgba8_;
}

} // namespace Frontier::Components::Instrumentation
