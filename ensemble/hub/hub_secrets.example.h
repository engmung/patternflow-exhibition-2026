// Patternflow Ensemble hub - this installation's Wi-Fi.
//
// Copy to hub_secrets.h (gitignored) and edit. The panels need the same
// network name and password: in the panel tree's patternflow_secrets.h
// (PF_WIFI_SSID / PF_WIFI_PASS), or typed in on each panel's Wi-Fi page.
#pragma once

// The hub's own hotspot (the default way).
#define HUB_AP_SSID "PatternflowEnsemble"
#define HUB_AP_PASS "change-this-password"   // 8 to 63 characters

// The room's Wi-Fi, for a hub that starts on it without ever having been
// told by a console. Leave this alone and use the console's Setup page: it
// gives the network to the panels as well.
// #define HUB_STA_SSID "venue-router"
// #define HUB_STA_PASS "its-password"
