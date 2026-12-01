// ═══════════════════════════════════════════════════════════
// PatternFlow - the ensemble, as a feature
//
// Several panels, one hub, and a hand on any of them moving the others.
// core_ensemble.h says what it does; this is only the descriptor.
//
// Hooks used: setup, onNetwork, loop, fillInput, claimsPattern, takePattern,
// appendStatus, drawOverlay, overlayActive.
//
// The descriptor has every member of Patternflow's after v3.12.0 (main,
// 2026-11-22), which added overlayActive at the end; against v3.12.0 itself
// the last line is one initialiser too many.
//
// License: MIT
// ═══════════════════════════════════════════════════════════
#pragma once

#include "../pf_feature.h"
#include "core_ensemble.h"

namespace PFFeatureEnsemble {

inline const PFFeature descriptor = {
    "ensemble",
    "ensemble",    // cap - /api/status says this panel plays in an ensemble
    PatternflowEnsemble::setup,
    PatternflowEnsemble::onNetwork,
    PatternflowEnsemble::loop,
    nullptr,       // observeFrame
    PatternflowEnsemble::fillInput,
    nullptr,       // onUserInput
    PatternflowEnsemble::claimsPattern,   // true only while handing over the hub's pattern
    PatternflowEnsemble::takePattern,
    nullptr,       // onSleep
    PatternflowEnsemble::requestSleep,    // the console's "sleep" and "wake"
    nullptr,       // shortName - not listed on the NETWORK screen
    nullptr,       // isRuntimeEnabled
    nullptr,       // setRuntimeEnabled
    PatternflowEnsemble::appendStatus,
    PatternflowEnsemble::drawOverlay,     // the panel's number, when the console asks
    nullptr,       // navPath
    nullptr,       // navLabel
    nullptr,       // navDesc
    nullptr,       // composeFrame
    nullptr,       // handleSelectInput
    nullptr,       // drawSelect
    nullptr,       // decorateSelect
    PatternflowEnsemble::overlayActive,   // only while the mark is up: every other frame may go to the other core
};

}  // namespace PFFeatureEnsemble
