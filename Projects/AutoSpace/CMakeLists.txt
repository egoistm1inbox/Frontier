# ============================================================================================================================================
#                                                     PROJECTS/AUTOSPACE/CMAKELISTS.TXT
# ============================================================================================================================================
# 🧩 Standalone project build target for AutoSpace (isolated from Engine/; domain-organized single-level Studio Lobbies)

add_library(AutoSpaceProject STATIC
    Source/Policies/LobbyPolicy.cpp
    Source/Policies/AutoSpacePolicies.cpp
    Source/Geometry/WorkspaceProceduralSurface.cpp
    Source/Levels/WorkspaceLobbyWorldBuilder.cpp
    Source/Levels/Lobby1CycloramaLevel.cpp
    Source/Levels/Lobby2ForestSceneLevel.cpp
    Source/Levels/Lobby3RacingGarageLevel.cpp
    Source/Levels/Lobby4TrainingGroundLevel.cpp
    Source/Levels/Lobby5EditorialBtsLevel.cpp
    Source/Levels/Lobby6SymmetricalBounceHmiLevel.cpp
    Source/Levels/Lobby7WarehouseCornerCoveLevel.cpp
    Source/Levels/Lobby8UnderwaterReefLevel.cpp
    Source/Cockpit/VehicleCockpitInstrumentation.cpp
    Source/Gameplay/LobbyLifecycle.cpp
    Source/Gameplay/AutoSpaceLifecycle.cpp
)
if(FRONTIER_PROFILE STREQUAL "Editor")
    target_sources(AutoSpaceProject PRIVATE
        Source/Editor/AutoSpaceEditorSceneAdapter.cpp
        Source/Serialization/AutoSpaceSpaceResourceRepository.cpp
    )
endif()
target_include_directories(AutoSpaceProject PUBLIC
    "${CMAKE_CURRENT_SOURCE_DIR}"
    "${CMAKE_SOURCE_DIR}"
)
target_link_libraries(AutoSpaceProject PUBLIC
    FrontierEngine
    FrontierCompileSettings
)
target_compile_definitions(AutoSpaceProject PUBLIC
    AUTOSPACE_PROJECT_ROOT_DIR="${CMAKE_CURRENT_SOURCE_DIR}"
)
target_compile_features(AutoSpaceProject PUBLIC cxx_std_20)

add_executable(AutoSpace
    Source/AutoSpaceLaunch.cpp
)
target_compile_definitions(AutoSpace PRIVATE
    "FRONTIER_REPO_ROOT_DIR=\"${CMAKE_SOURCE_DIR}\""
    "FRONTIER_COMPILED_SHADER_DIR=\"${CMAKE_BINARY_DIR}/CompiledShaders\""
)
target_link_libraries(AutoSpace PRIVATE AutoSpaceProject)
target_compile_features(AutoSpace PRIVATE cxx_std_20)
if(TARGET FrontierShaders)
    add_dependencies(AutoSpace FrontierShaders)
endif()
if(COMMAND frontier_stage_eos_runtime)
    frontier_stage_eos_runtime(AutoSpace)
endif()
option(AutoSpaceBuildLevelLoadingValidation "Build the AutoSpace disk-backed level-loading measurement program" OFF)
option(AutoSpaceBuildVehicleLookComparison "Build the ControlVehicle asset rebuild and HTML comparison exporter" OFF)
if(AutoSpaceBuildLevelLoadingValidation AND FRONTIER_PROFILE STREQUAL "Editor")
    add_executable(AutoSpaceLevelLoadingValidation
        "${CMAKE_SOURCE_DIR}/Exhibits/AutoSpaceLevelLoading/Code/LevelLoadingValidation.cpp")
    target_include_directories(AutoSpaceLevelLoadingValidation PRIVATE
        "${CMAKE_SOURCE_DIR}"
        "${CMAKE_CURRENT_SOURCE_DIR}")
    target_link_libraries(AutoSpaceLevelLoadingValidation PRIVATE AutoSpaceProject)
    if(BUILD_TESTING)
        add_test(
            NAME AutoSpaceLevelLoadingValidation
            COMMAND AutoSpaceLevelLoadingValidation "${CMAKE_CURRENT_SOURCE_DIR}" 5)
        set_tests_properties(AutoSpaceLevelLoadingValidation PROPERTIES WORKING_DIRECTORY "${CMAKE_SOURCE_DIR}")
    endif()
endif()
if(AutoSpaceBuildVehicleLookComparison AND FRONTIER_PROFILE STREQUAL "Editor")
    add_executable(AutoSpaceVehicleLookExport
        "${CMAKE_SOURCE_DIR}/Exhibits/AutoSpaceLevelLoading/Code/VehicleLookExport.cpp")
    target_include_directories(AutoSpaceVehicleLookExport PRIVATE "${CMAKE_SOURCE_DIR}")
    target_link_libraries(AutoSpaceVehicleLookExport PRIVATE AutoSpaceProject)
endif()

if(WIN32)
    target_link_options(AutoSpace PRIVATE "/STACK:8388608")
endif()
