/*============================================================================================================================================
                                                     HERODRIVEKEYBOARDTRANSLATOR.H
============================================================================================================================================*/
// 🧩 Single-source AutoSpace keyboard -> Hero VehicleControlDirective translation shared by AutoSpace.exe and Play-in-Editor

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/SimulationSpace/PhysicsSpace/VehicleDynamicsSolver.h"

#include <cstdint>

namespace AutoSpace
{

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct HeroDriveKeyReading
{
    bool ForwardHeld      = false; // [-] - W / Up Arrow held
    bool BrakeHeld        = false; // [-] - S / Down Arrow held
    bool SteerLeftHeld    = false; // [-] - A / Left Arrow held
    bool SteerRightHeld   = false; // [-] - D / Right Arrow held
    bool HandbrakeHeld    = false; // [-] - Space held
    bool BurnoutHeld      = false; // [-] - B held (full throttle + light front brake hold)
    bool ShiftUpPressed   = false; // [-] - E / Left Shift pressed this tick
    bool ShiftDownPressed = false; // [-] - Q / Left Ctrl pressed this tick
};

//------------------------------------------------------------------------------------------------------------------------
//                                              HERO DRIVE KEYBOARD TRANSLATOR
//------------------------------------------------------------------------------------------------------------------------

class HeroDriveKeyboardTranslator
{
public:
    // Smooth progressive steering ramp, auto-reverse while braking near standstill, burnout & sequential shift requests.
    [[nodiscard]] Frontier::SimulationSpace::PhysicsSpace::VehicleControlDirective TranslateDriverKeys(
        const HeroDriveKeyReading& Keys,
        double                     WallDeltaSeconds,
        float                      ForwardSpeedMps) noexcept;

    // Advances Sport -> Drift (TCS/ESC Off) -> Safe and returns the matching AssignDriverAssists directive.
    [[nodiscard]] Frontier::SimulationSpace::PhysicsSpace::VehicleControlDirective ConstructNextAssistDirective() noexcept;

    void ResetSteeringRamp() noexcept { SmoothedSteerInput = 0.0f; }
    void AssignAssistModeIndex(uint32_t ModeIndex) noexcept { AssistModeIndex = ModeIndex % 3u; }

    [[nodiscard]] float    QuerySmoothedSteer() const noexcept { return SmoothedSteerInput; }
    [[nodiscard]] uint32_t QueryAssistModeIndex() const noexcept { return AssistModeIndex; }

private:
    float    SmoothedSteerInput = 0.0f; // [-1..1] - Ramped keyboard steering command
    uint32_t AssistModeIndex    = 0u;   // [idx]   - 0 = Sport, 1 = Drift (TCS/ESC Off), 2 = Safe
};

} // namespace AutoSpace
