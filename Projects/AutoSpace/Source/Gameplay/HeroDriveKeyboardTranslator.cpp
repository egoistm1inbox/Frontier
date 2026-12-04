/*============================================================================================================================================
                                                    HERODRIVEKEYBOARDTRANSLATOR.CPP
============================================================================================================================================*/
// 🧩 Implementation of the AutoSpace keyboard drive translation (verbatim AutoSpace main-loop driving rules)

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Source/Gameplay/HeroDriveKeyboardTranslator.h"

#include <cmath>

namespace AutoSpace
{

using Frontier::SimulationSpace::PhysicsSpace::TractionAssistCategory;
using Frontier::SimulationSpace::PhysicsSpace::VehicleControlDirective;
using Frontier::SimulationSpace::PhysicsSpace::VehicleDirectiveCategory;

VehicleControlDirective HeroDriveKeyboardTranslator::TranslateDriverKeys(
    const HeroDriveKeyReading& Keys,
    double                     WallDeltaSeconds,
    float                      ForwardSpeedMps) noexcept
{
    VehicleControlDirective DriveDir {};
    DriveDir.Category = VehicleDirectiveCategory::DriverInput;

    // ① Smooth progressive keyboard steering with fast centre return
    const float TargetSteer = (Keys.SteerRightHeld ? 1.0f : 0.0f) - (Keys.SteerLeftHeld ? 1.0f : 0.0f);
    const float SteerRate   = (std::fabs(TargetSteer) > 0.01f) ? 4.8f : 6.8f;
    const float MaxStep     = SteerRate * static_cast<float>(WallDeltaSeconds);
    const float DeltaSteer  = TargetSteer - SmoothedSteerInput;
    if (std::fabs(DeltaSteer) <= MaxStep)
    {
        SmoothedSteerInput = TargetSteer;
    }
    else
    {
        SmoothedSteerInput += (DeltaSteer > 0.0f ? MaxStep : -MaxStep);
    }

    // ② Auto-reverse when holding Brake while nearly stationary
    const bool EngageReverse = Keys.BrakeHeld && !Keys.ForwardHeld && !Keys.BurnoutHeld && (ForwardSpeedMps < 0.75f);

    // ③ Pedal mapping (burnout holds light front brake under full rear throttle)
    if (Keys.BurnoutHeld)
    {
        DriveDir.ThrottleNormalized  = 1.0f;
        DriveDir.BrakeNormalized     = 0.06f;
        DriveDir.HandbrakeNormalized = 0.0f;
    }
    else if (EngageReverse)
    {
        DriveDir.ReverseRequested    = true;
        DriveDir.ThrottleNormalized  = 0.78f;
        DriveDir.BrakeNormalized     = 0.0f;
        DriveDir.HandbrakeNormalized = Keys.HandbrakeHeld ? 1.0f : 0.0f;
    }
    else
    {
        DriveDir.ThrottleNormalized  = Keys.ForwardHeld ? 1.0f : 0.0f;
        DriveDir.BrakeNormalized     = Keys.BrakeHeld ? 1.0f : 0.0f;
        DriveDir.HandbrakeNormalized = Keys.HandbrakeHeld ? 1.0f : 0.0f;
    }
    DriveDir.SteeringNormalized = SmoothedSteerInput;
    DriveDir.ShiftUpRequested   = Keys.ShiftUpPressed;
    DriveDir.ShiftDownRequested = Keys.ShiftDownPressed;
    return DriveDir;
}

VehicleControlDirective HeroDriveKeyboardTranslator::ConstructNextAssistDirective() noexcept
{
    AssistModeIndex = (AssistModeIndex + 1u) % 3u;

    VehicleControlDirective AssistCmd {};
    AssistCmd.Category = VehicleDirectiveCategory::AssignDriverAssists;
    if (AssistModeIndex == 0u)
    {
        AssistCmd.AbsEnabled  = true;
        AssistCmd.TcsCategory = TractionAssistCategory::Sport;
        AssistCmd.EscEnabled  = true;
    }
    else if (AssistModeIndex == 1u)
    {
        AssistCmd.AbsEnabled  = true;
        AssistCmd.TcsCategory = TractionAssistCategory::Off;
        AssistCmd.EscEnabled  = false;
    }
    else
    {
        AssistCmd.AbsEnabled  = true;
        AssistCmd.TcsCategory = TractionAssistCategory::Track;
        AssistCmd.EscEnabled  = true;
    }
    return AssistCmd;
}

} // namespace AutoSpace
