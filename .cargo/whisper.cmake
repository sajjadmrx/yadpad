# The Rust cmake crate replaces CMake's release flags and drops optimisation under MSVC,
# which makes speech recognition many times slower. Put it back.
if(MSVC)
  add_compile_options($<$<CONFIG:Release>:/O2> $<$<CONFIG:Release>:/Ob2>)
  add_compile_definitions($<$<CONFIG:Release>:NDEBUG>)
endif()

# The Vulkan shader compiler is built as a nested project, deep enough to pass the Windows
# path limit. This puts it near the top of the build folder.
set_property(DIRECTORY PROPERTY EP_BASE ${CMAKE_BINARY_DIR}/ep)
