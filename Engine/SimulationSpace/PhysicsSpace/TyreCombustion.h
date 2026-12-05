/*============================================================================================================================================
                                                          TYRECOMBUSTION.H
============================================================================================================================================*/
// 🧩 Finite rubber-fuel combustion with bulk-heat exposure, cooling extinction and no airborne ignition

#pragma once

#include <algorithm>

namespace Frontier::SimulationSpace::PhysicsSpace
{

struct TyreCombustionState
{
    float ExposureSec      = 0.0f; // [s]   - Continuous loaded bulk-rubber heating
    float Intensity01      = 0.0f; // [0..1]- Burning intensity
    float FuelRemaining01  = 1.0f; // [0..1]- Finite combustible rubber budget, never replenished during a run
};

inline void AdvanceTyreCombustion(
    TyreCombustionState& State, float BulkTemperatureK, float IgnitionTemperatureK,
    float SlidingPowerW, float AvailableTread01, float DeltaSeconds) noexcept;

inline void AdvanceTyreCombustion(
    TyreCombustionState& State, const float BulkTemperatureK, const float IgnitionTemperatureK,
    const float SlidingPowerW, const float AvailableTread01, const float DeltaSeconds) noexcept
{
    const float Dt = std::clamp(DeltaSeconds, 0.0f, 0.05f);
    State.FuelRemaining01 = std::min(State.FuelRemaining01, std::clamp(AvailableTread01, 0.0f, 1.0f));
    const bool Heated = BulkTemperatureK >= IgnitionTemperatureK && SlidingPowerW >= 4000.0f && State.FuelRemaining01 > 0.01f;
    State.ExposureSec = Heated ? std::min(12.0f, State.ExposureSec + Dt) : 0.0f;
    const bool Ignited = State.ExposureSec >= 10.0f;
    if (Ignited)
    {
        State.Intensity01 = std::min(1.0f, State.Intensity01 + Dt * 0.25f);
    }
    else
    {
        // Stopping the external heat input must break the fire/self-heating loop, including airborne wheels.
        const float Decay = BulkTemperatureK < IgnitionTemperatureK - 40.0f ? 0.65f : 0.35f;
        State.Intensity01 = std::max(0.0f, State.Intensity01 - Dt * Decay);
    }
    State.FuelRemaining01 = std::max(0.0f, State.FuelRemaining01 - Dt * State.Intensity01 * 0.06f);
    if (State.FuelRemaining01 <= 0.01f)
    {
        State.Intensity01 = 0.0f;
        State.ExposureSec = 0.0f;
    }
}

} // namespace Frontier::SimulationSpace::PhysicsSpace
