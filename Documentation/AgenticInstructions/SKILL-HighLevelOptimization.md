<!--PARSE:HIGH-LEVEL-OPTIMIZATION-RULES v1.0
# Machine-readable protocol index. Stable keys; one rule per line: KEY = VALUE.
skill.id                    = SKILL-HighLevelOptimization
skill.scope                 = .h,.cpp,.slang
step.1.magic_numbers        = mandatory_before_optimization
step.1.fields               = what,how,why,unit,coupling
step.2.pillars              = algebraic_factorization,frequency_precomputation,execution_reordering
gate.mathematical_parity    = exact_identity_or_bounded_radiometric_delta_le_1pct
gate.zero_simplification    = mandatory
gate.review_table_first     = when_requested_or_cross_cutting
PARSE:END-->

# High-Level Optimization & Magic-Number Annotation Skill

> **TL;DR**: Code that already appears micro-optimized (bit-packed words, `groupshared` stacks, `[unroll]` loops) routinely hides **2x–5x high-level speedups** and **silent cross-boundary bugs** behind opaque literals, redundant per-tap evaluations, uncancelled algebraic ratios, and over-serialized execution order. Always execute **Step 1 (Magic-Number `What` / `How` / `Why` Annotation & Cross-Site Coupling Check)** *before* **Step 2 (Algebraic Factorization · Frequency-Hierarchy Precomputation · Execution-Sequence Reorganization)**.

---

## 🔴 0. Core Invariants

| Gate | Requirement |
| :--- | :--- |
| **1. Zero Visual or Physical Downgrade** | Every optimization must preserve **1:1 mathematical or physical output** (`Exact Identity` preferred; bounded polynomial/rational approximations must document worst-case error and pass Frontier's `<= 1%` radiometric delta gate). Never delete lighting lobes, shadow rays, or solver terms to fake speed (`CLAUDE.md` §2.1). |
| **2. Decode Constants Before Refactoring** | Never factorize, hoist, or reorder code containing unexplained numeric literals, bit shifts, or magic thresholds until **Step 1** documents what each constant is, how it acts, why that value was chosen, and which C++/`.slang` partner lines share it. |
| **3. Naming & Emoji Compliance** | Every newly introduced constant, struct, function, or local variable must pass [`SKILL-Naming.md`](SKILL-Naming.md) and [`../BannedWordsVocabulary.md`](../BannedWordsVocabulary.md) (zero `And`, zero `Cache`, zero kinship terms, unit-suffixed constants per [`SKILL-Formatting.md`](SKILL-Formatting.md) §4, approved markers from [`SKILL-Emoji.md`](SKILL-Emoji.md) only). |

---

## 📝 1. Step 1 — Magic-Number Semantic Annotation (`What` · `How` · `Why`)

Before optimizing any C++20 or `.slang` unit, locate every non-trivial literal (`0.035`, `12.47393`, `0xFF000000u`, `1.0e-4`, `22.0`, `(1u << 13u)`, LUT strides, polynomial coefficients, bilateral sigmas, and array capacities) and document or promote it to a unit-tagged `constexpr` / `static const` with three mandatory facts:

| Required Dimension | Question Answered | Concrete Example |
| :--- | :--- | :--- |
| **1. WHAT** *(Identity & Units)* | What physical, geometric, statistical, IEEE-754, or bit-packed quantity is this number? | `kMinGgxAlphaRoughness = 0.035` (`[unitless alpha = Roughness^2]`, corresponds to perceptual roughness `0.187`). |
| **2. HOW** *(Mechanical Action)* | How does it transform or gate the expression (floor, smoothstep band, variance divisor, bitfield mask, log2 exposure bias)? | Clamps denominator `(NDotH^2 * (Alpha^2 - 1) + 1)^2` away from singular impulse peaks on mirror surfaces. |
| **3. WHY** *(Design Rationale & Coupling)* | Why this specific magnitude, and what breaks if changed or desynchronized across files? | Prevents FP16/RGB9E5 specular firefly overflow (`<= 65000`) under 1-spp point-light evaluation; coupled with `SurfelDirectLighting.slang` and `SurfelGiCommon.slang`. |

### 🔍 1.1 Mandatory Cross-Site Constant & Uniform Coupling Check

During Step 1, trace every packed uniform slot (`float4`, `uint4`, push constant, bitmask, and struct stride) from its **C++ writer** to every **`.slang` reader**:
- Verify **slot index**, **bit shift/mask**, **coordinate-frame handedness / axis convention** (`+Z` Up vs `+Y` Up), and **stored representation** (e.g. `HalfSpanMeters` vs `InverseHalfSpanMeters`, linear RGB vs sRGB).
- Flag any paired shaders (e.g. Matte vs Specular resolve tiles) whose shared physical formula uses divergent magic constants (`0.35` vs `0.03`) unless physically justified and documented.

---

## 💡 2. Step 2 — Three-Pillar High-Level Optimization Discovery

Micro-optimized code still leaks massive GPU/CPU throughput across **function boundaries**, **frequency levels**, and **dispatch/branch ordering**. Audit every target file systematically across all three pillars below.

### Pillar I — Algebraic Factorization & Transcendental Reduction

Inline helper definitions symbolically on paper and look for operations that cancel, merge, or collapse:

| Technique | Pattern to Spot | High-Level Transformation |
| :--- | :--- | :--- |
| **1. Cross-Function Ratio Cancellation** | Caller computes `Scale = A / B` and multiplies a callee whose internal numerator already multiplies by `B` (e.g. `SurfelD_GGX(NDotH, AlphaP) * (Alpha^2 / AlphaP^2)` or `(1 - A) * (P + 1)` where `A = (1 - r)/(1 + r)` and `P = 1 + 2r`). | Cancel `B / B` algebraically (`AlphaP^2` cancels identically; `(1 - A)(P + 1)` collapses to `4r`), eliminating divisions and singular intermediate spikes. |
| **2. Exponential & Log Product Merging** | Multiple bilateral weights multiplied per tap: `exp(-A / SigA) * exp(-B / SigB) * exp(-C / SigC)`. | Precompute `NegLog2InvSig = -1.44269504 / Sig` outside the loop; collapse $N$ `exp()` + $N$ divisions into **one** `exp2(mad(A, kA, mad(B, kB, C * kC)))`. |
| **3. Lie-Group / Linear Operator Composition** | Sequential rotations $R(\theta_2) R(-\theta_1)\mathbf{v}$, or sequential linear color transforms `Sat2(Sat1(MInv * v))`, or `log2(M * (Exposure * c))`. | Compose rotations into one relative angle $\Delta\theta = \theta_2 - \theta_1$ (`50%` fewer `sin`/`cos` & muls); multiply constant $3\times 3$ matrices at compile time; fold uniform `log2(Exposure)` + `/ Range` into one `mad`. |
| **4. Horner / Estrin Polynomial & Integer Powers** | Expanded polynomials (`c6*V4*V2 + c5*V4*V + ...`) or `pow(x, 2.0)`, `pow(x, 10.0)`, `pow(x, 12.0)`. | Rewrite polynomials in nested `mad` Horner form (`6` FMAs for degree 6); replace integer `pow` with binary squaring (`x2 = x*x; x4 = x2*x2; ...`), saving `log2` + `exp2` SFU stalls. |
| **5. Single-`rsqrt` Reuse & Vector Identity Reduction** | Separate `length(v)`, `v / len`, `sqrt(d2)`, or `sqrt(1 - dot(a, b)^2)` after `length(cross(a, b))`, or `(Center + Half) - (Center - Half)`. | Compute `InvLen = rsqrt(dot(v, v))`, `Len = d2 * InvLen`, `Unit = v * InvLen`; reuse `length(cross(a, b))` directly as `sin(theta)` for unit vectors; simplify `(C + H - P) - (C - H - P)` to `2 * H`. |
| **6. Isometric Coordinate-Frame Reduction** | Reconstructing 3D world-space positions inside a screen-space ray-march loop just to take dot products and squared distances. | Transform ray origin and direction into orthonormal camera-view space **once** before the loop; dot products and distances are isometric under $SO(3)$, cutting per-step reconstruction from ~15 FMAs to 3 muls. |

---

### Pillar II — Frequency-Hierarchy Precomputation & Lookup Reuse

Rank every expression against Frontier's **7-Level Execution Frequency Ladder**:

```text
[L0 Compile-Time] -> [L1 Content/BVH Build] -> [L2 Scene/Light Upload] -> [L3 Frame UBO / Instance Buffer]
                  -> [L4 Workgroup LDS]     -> [L5 Outer Pixel/Surfel] -> [L6 Inner Loop / Ray / Filter Tap]
```

🔴 **Frequency Hoisting Rule**: *Never compute an expression at level `L` when all of its inputs are already known at level `L - k` (`k >= 1`).*

| Shift | What to Hoist or Reuse | Typical Payoff |
| :--- | :--- | :--- |
| **`L6 -> L5`** *(Inner Loop -> Pixel)* | Receiver-only BRDF terms (`DielecF0`, `F0`, `Alpha`, `Alpha^2`, `NDotV`, Smith-GGX `NDotV*(1-Alpha)+Alpha`, `reflect(-V, N)`), view-projection UV scales, bilateral `-log2(e)/Sigma` reciprocals. | Computed **1x** per pixel instead of **8x–64x** across luminaire, pod, Hi-Z, or A-Trous loops. |
| **`L6 -> L5`** *(2-Level Prefix / Register Forwarding)* | Repeated 36-bin linear CDF scans in VRAM; duplicate 4-neighbor cross reads between SVGF variance pre-filter and Step-0 3x3 A-Trous loop; parent BVH node VRAM reloads when `(BaseChild24 << 8) \| Mask8` fits in the 32-bit stack word. | `4x` fewer global buffer loads on guided rays; zero duplicate texture fetches; `2` fewer global `float4` reads per BVH stack pop. |
| **`L5 -> L4`** *(Thread VRAM -> Workgroup `groupshared`)* | `8x8` tile culling of `LightPods` against already-computed `sTileBounds`; `10x10` cooperative neighborhood preload in `3x3` temporal/spatial denoisers (`100` loads vs `576` per tile). | Up to **5.76x** reduction in L1 texture fetch pressure and tile-wide skip of out-of-range pods. |
| **`L5 -> L3`** *(Per-Pixel GPU -> Per-Frame CPU UBO / Instance Table)* | Per-instance rigid-body `(CosNegDYaw, SinNegDYaw, OffsetXY, DeltaZ)` in `GpuSurfelInstanceMotion32`; pre-normalized `SunDir`; sRGB-converted `SelectionOutlineColor`; pre-inverted clipmap cell scales. | Moves `sin`/`cos`, `pow(c, 1/2.4)`, `normalize`, and divisions from **millions of GPU pixels** to **1–200 CPU structs** per frame. |
| **`L5/L3 -> L2/L1`** *(Per-Frame/Pixel -> Scene Upload / Mesh Build)* | Orthonormal unit axes + `InvRangeSq` in `GpuSurfelLuminaire64`; per-`ClusterPyramid` emissive presence flag (instead of rescanning all mesh triangles every frame); binding already-built CPU acceleration buffers (`LightTree`) on GPU; `std::nth_element` (`O(N)`) instead of `std::sort` (`O(N log N)`) in median BVH builders. | Eliminates per-frame `O(Triangles)` CPU scans, `rsqrt`/divisions at 4 GPU light call sites, and turns `O(N)` GPU light loops into `O(log N)`. |

---

### Pillar III — Execution-Sequence Reorganization

Even when every formula is minimal, **running operations in the wrong order** wastes lanes, memory bandwidth, and GPU command-processor slots:

| Scope | Anti-Pattern to Eliminate | Reorganized Execution Sequence |
| :--- | :--- | :--- |
| **1. Branch Predicate Ordering** | Calling `acos`, `atan2`, 4-tap LUT gathers, `PackRgb9e5`, or `SurfelPrimaryCameraRay` *before* range windowing, importance comparison (`ImpW > TopImp3`), or sky-pixel classification. | Order gates strictly by **`RejectionProbability / Cost` descending**: bitmask/bounds check -> squared-distance/horizon check -> cheap polynomial attenuation -> memory load -> transcendentals/packing. |
| **2. Sorted-Prefix Loop Termination** | Using `continue` when scanning compact descending slots (`TopIdx0..3`) where `0xFFFFFFFF` guarantees all remaining slots are empty. | Replace `continue` with **`break`** so coherent warps retire immediately on tiles with `< 4` lights. |
| **3. Pre-Intersection BVH Filtering** | Intersecting all triangles in a BLAS, fetching `64 B` shading + `80 B` material structs, and skipping the whole BLAS when the closest hit is thin glass. | Test the per-triangle opacity bit (`kCwbvhOpaqueShadowBit`) *inside* the inner BLAS loop **before** Möller-Trumbore math—saving memory stalls and preserving valid opaque hits behind glass in mixed-material meshes. |
| **4. Ellipsoid / Range Division Deferral** | Computing `(TanDistSq + NormSc^2) / (SRad * SRad) >= 1.0` with a per-surfel division before culling. | Test `TanDistSq + NormSc^2 >= RadSq` with `1` multiply first; compute `* InvRadSq` only for surviving surfels inside the ellipsoid. |
| **5. GPU Command Graph & Barrier Minimization** | Issuing global `COMPUTE -> COMPUTE` barriers between mutually independent passes (`SurfelRadiosity`, `DirectLighting`, `DepthPyramid + HiZGtao`), scattering tiny `vkCmdFillBuffer` clears mid-frame, or blitting `DisplayRgba8 -> DisplayOutputImage2D` via `vkCmdCopyImage` when the resolve shader already accepts an external output view. | Batch counter clears at top-of-frame; synchronize strictly on true read-after-write edges so independent compute dispatches overlap across GPU compute units; bind the final target image view directly into Resolve. |

---

## 📝 3. Mandatory Output Format for Optimization Audits

Whenever auditing a module or proposing high-level optimizations for user review, present findings in Markdown Studio using:
1. **Master Ranked Summary Table** (`ID` · `Pillar` · `Exact File:Lines` · `Bottleneck` · `Factored / Hoisted / Reordered Fix` · `Exactness` · `Impact`).
2. **Priority-0 Correctness / Coupling Findings** uncovered by Step 1 Magic-Number cross-checking.
3. **Step 1 Magic-Number Reference Ledger** (`File:Line` · `Literal` · `What` · `How` · `Why` · `Coupling / Mismatch`).
4. **Step 2 Detailed Derivations** grouped into **Pillar I (Factorizations)**, **Pillar II (Precomputations & Lookup Reuse)**, and **Pillar III (Execution-Sequence Reorganization)** with exact before/after formulas and line ranges.

---

## 🧩 4. Copy-Pasteable Standalone Prompt (For Any Module or Shader Suite)

```markdown
Execute Frontier's Two-Step High-Level Optimization Protocol (`SKILL-HighLevelOptimization.md`) on `<TARGET_FILES_OR_MODULE>`:

### Step 1 — Magic-Number Semantic Audit (`What` · `How` · `Why` · `Coupling`)
1. Inspect every numeric literal, bitmask/shift, clamp floor, bilateral sigma, polynomial coefficient, and struct/UBO slot across `<TARGET_FILES_OR_MODULE>` and its C++ <-> `.slang` boundary.
2. Document for each constant:
   - **WHAT** physical, geometric, statistical, or bit-layout quantity it represents (with explicit units),
   - **HOW** it gates or transforms the expression,
   - **WHY** that specific value exists (stability, perceptual error bound, IEEE-754 range, paper fit), and
   - **COUPLING**: verify C++ writers and all `.slang` readers agree on slot index, bit layout, handedness, and units (e.g. span vs inverse-span, linear vs sRGB, matching thresholds across paired shaders).

### Step 2 — Three-Pillar High-Level Optimization Discovery (Even in Micro-Optimized Code)
Assume local micro-optimizations already exist; hunt specifically for structural, cross-function, and cross-frequency wins:
1. **Algebraic Factorizations**:
   - Inline helper functions symbolically to expose numerator/denominator cancellations (`B / B`), trig group compositions (`R(a) * R(-b) = R(a - b)`), compile-time constant matrix products, Horner polynomial nesting, integer-exponent `pow(x, N)` binary squaring, `exp(a)*exp(b) -> exp2((a+b)*log2(e))` with pre-scaled `-log2(e)/Sigma`, single-`rsqrt` reuse, and isometric view-space reductions.
2. **Precomputation, Hoisting & Lookup Reuse**:
   - Map every calculation onto the 7-level frequency ladder (`Compile-Time -> Build -> Scene Upload -> Frame UBO/Instance -> Workgroup LDS -> Pixel/Surfel -> Inner Tap/Ray`) and hoist any invariant computation to the coarsest valid level.
   - Eliminate duplicate global buffer/texture loads via register forwarding, `groupshared` halo preloads, 2-level row/column prefix sums, bit-packed traversal stack entries, and binding any prebuilt CPU acceleration data that GPU shaders currently ignore.
3. **Execution-Sequence Reorganization**:
   - Reorder conditionals by `RejectionProbability / EvaluationCost` descending so bitmasks, range squares, and importance gates execute before memory gathers, transcendentals (`acos`, `atan2`, `log2`, `exp2`), `PackRgb9e5`, or sky-only ray setup.
   - Replace `continue` with `break` on sorted candidate prefixes, push opacity masks before triangle intersection, and remove unnecessary GPU `vkCmdPipelineBarrier`, mid-frame `vkCmdFillBuffer`, and full-screen `vkCmdCopyImage` stalls by scheduling strictly along true read-after-write dependencies.

### Deliverable Rules
- Preserve 1:1 physical and visual fidelity (`CLAUDE.md` §2.1 — zero rendering simplifications).
- Cite exact `File:Line` ranges, show exact before/after math, and rank every finding by measured/estimated GPU & CPU impact in Markdown Studio.
```
