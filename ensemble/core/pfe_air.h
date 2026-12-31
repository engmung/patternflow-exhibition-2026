// ═══════════════════════════════════════════════════════════
// Patternflow Ensemble - which Wi-Fi the hub is on
//
// The hub and its panels have to be on one network, and there are two to
// choose from:
//
//   own    the hub's hotspot. It needs nothing from the place it is in.
//   room   a Wi-Fi that is there already: the venue's, or a router brought
//          along. The panels find the hub on it by calling out, as they do
//          on the hotspot, and so does everybody else who is on it: a phone
//          sends a panel a pattern while the ensemble plays.
//
// A panel remembers several networks and goes from one that is gone to the
// next by itself (Patternflow's core_wifi.h), so it follows the hub without
// being told. What is decided here is where the hub goes, and that it does
// not stay anywhere alone:
//
//   - The room's Wi-Fi does not let it on (a wrong password, out of reach):
//     it keeps its hotspot, or opens it.
//   - It is on the room's Wi-Fi and none of the panels it had turns up. A
//     guest network that keeps its devices apart looks like this. It goes
//     back to its hotspot, and does not keep that network.
//   - The room's Wi-Fi goes away: it opens its hotspot.
//
// From its hotspot it goes to the room's Wi-Fi when the console says so and
// when it starts. After a start it goes on looking for a few minutes, since
// a router on the same switch takes longer to start than the hub does. Later
// than that it never moves by itself: that would be in the middle of a show.
//
// No Arduino here: the hub hands it a radio and the PC tests a pretend one.
//
// License: MIT
// ═══════════════════════════════════════════════════════════
#pragma once
#include <stddef.h>
#include <stdint.h>
#include <string.h>

#include "pfe_util.h"

namespace pfe {

// What it needs of the radio.
struct AirRadio {
  virtual ~AirRadio() {}
  virtual void openOwn() = 0;      // the hotspot up, and off any other Wi-Fi
  virtual void closeOwn() = 0;     // the hotspot down; the room's Wi-Fi stays
  virtual void join(const char* ssid, const char* pass) = 0;   // start getting onto a Wi-Fi, beside the hotspot if that is up
  virtual void leave() = 0;        // off that Wi-Fi, or stop trying; the hotspot stays if it is up
  virtual bool linked() = 0;       // on that Wi-Fi, with an address
  virtual uint8_t fails() = 0;     // tries that failed since join()
  virtual uint8_t reason() = 0;    // why the last of them did, as the driver numbers it (0: it did not say)
};

constexpr size_t AIR_SSID_MAX = 32;   // bytes of a network's name
constexpr size_t AIR_PASS_MAX = 63;   // what a panel takes as well (core_wifi_http.h)

// The driver's reasons (wifi_err_reason_t). For a wrong password most access
// points let the handshake run out of time. One in a studio said nothing at
// all, which comes out as 2 (2026-12-28), so what has no name of its own here
// asks about the password too.
constexpr uint8_t AIR_NOT_HEARD = 201;
inline const char* airWhy(uint8_t reason) {
  switch (reason) {
    case AIR_NOT_HEARD: return "not in the hub's reach. The hub and the panels hear 2.4 GHz only";
    case 15: case 23: case 202: case 204: return "it did not take the password";
    case 5: case 203: return "it takes no more devices";
    default: return "it did not let the hub on. Is the password right?";
  }
}

class Air {
 public:
  enum Where : uint8_t { NOWHERE, OWN, ROOM };

  struct Times {
    uint32_t silenceMs = 12000;    // after a start the hotspot stays off: panels from before it let go (hub_config.h)
    uint32_t joinMs = 20000;       // for getting onto the room's Wi-Fi,
    uint8_t tries = 3;             // ... or this many tries that failed
    uint32_t lostMs = 15000;       // the room's Wi-Fi gone for this long
    uint32_t settleMs = 5000;      // a panel counts as here for 3 s after its last word: one that is here after this is on the room's Wi-Fi
    uint32_t aloneMs = 90000;      // there for this long with none of the panels
    uint32_t againMs = 30000;      // after a start: looked for this often,
    uint32_t lookMs = 300000;      // ... until this long after it
  };

  void begin(AirRadio* radio, const Times& times, uint32_t nowMs) {
    radio_ = radio;
    times_ = times;
    startMs_ = nowMs;
  }

  // What the flash holds, before start().
  void keep(const char* ssid, const char* pass, bool startThere) {
    setText(ssid_, sizeof(ssid_), ssid);
    setText(pass_, sizeof(pass_), pass);
    use_ = startThere && ssid_[0];
  }

  void start(uint32_t nowMs) {
    if (!use_) return;             // tick() opens the hotspot when its silence is over
    looking_ = true;
    go(ssid_, pass_, 0, nowMs);
  }

  // The console: onto the room's Wi-Fi. No `ssid`: the one that is kept. No
  // `pass`: the kept one's own, if it is that. `panels`: how many are here
  // now. Returns what is wrong with it, or null: it is under way.
  const char* toRoom(const char* ssid, const char* pass, int panels, uint32_t nowMs) {
    if (!ssid || !ssid[0]) ssid = ssid_;
    if (!ssid[0]) return "ssid: the name of the room's Wi-Fi";
    const size_t name = strlen(ssid);
    if (name > AIR_SSID_MAX) return "ssid: 32 bytes at most";
    if (!pass) {
      if (strcmp(ssid, ssid_) != 0) return "pass: the hub does not know that network's password";
      pass = pass_;
    }
    const size_t word = strlen(pass);
    if (word && (word < 8 || word > AIR_PASS_MAX)) return "pass: 8 to 63 characters, or none for an open network";
    looking_ = false;
    if (where_ == ROOM && !trying_ && radio_->linked() && !strcmp(ssid, nowSsid_) && !strcmp(pass, nowPass_)) {
      changed_ = true;             // it is there already: said again
      return nullptr;
    }
    if (trying_ || where_ == ROOM) radio_->leave();
    if (where_ == ROOM) where_ = NOWHERE;
    go(ssid, pass, panels, nowMs);
    return nullptr;
  }

  // The console: the hotspot, now and from the next start on. The room's Wi-Fi is kept for another day.
  void toOwn() {
    looking_ = false;
    if (use_) { use_ = false; dirty_ = true; }
    stopTrying();
    why_ = nullptr;
    goHome();
    changed_ = true;
  }

  void forget() {
    toOwn();
    ssid_[0] = pass_[0] = 0;
    dirty_ = true;
  }

  // Every pass of the loop. `panels`: how many the hub hears by radio.
  void tick(uint32_t nowMs, int panels) {
    if (quiet_ && nowMs - startMs_ >= times_.silenceMs) quiet_ = false;
    if (trying_) {
      if (radio_->linked()) arrived(nowMs);
      else if (radio_->fails() >= times_.tries || nowMs - sinceMs_ >= times_.joinMs) {
        const uint8_t reason = radio_->reason();
        if (reason && reason != AIR_NOT_HEARD) looking_ = false;      // it is there and does not want the hub: asking on would only disturb the hotspot
        setText(whyOf_, sizeof(whyOf_), nowSsid_);
        why_ = airWhy(reason);
        stopTrying();
        goHome();
        changed_ = true;
      }
      return;
    }
    if (where_ == NOWHERE) {
      goHome();
      return;
    }
    if (where_ == OWN) {
      if (!looking_) return;
      if (nowMs - startMs_ >= times_.lookMs) looking_ = false;
      else if (nowMs - sinceMs_ >= times_.againMs) go(ssid_, pass_, panels, nowMs);
      return;
    }
    if (radio_->linked()) linkMs_ = nowMs;
    else if (nowMs - linkMs_ >= times_.lostMs) {
      back("it went away");
      return;
    }
    if (!trial_) return;
    const uint32_t there = nowMs - joinedMs_;
    if (there >= times_.settleMs && panels > 0) {
      trial_ = false;
      keepThis();
      changed_ = true;
    } else if (there >= times_.aloneMs) {
      looking_ = false;
      back("no panel was heard there. Some Wi-Fi keeps its devices apart, a guest network above all; or the panels do not know it");
    }
  }

  Where where() const { return where_; }
  bool trying() const { return trying_; }
  const char* room() const { return where_ == ROOM || trying_ ? nowSsid_ : ssid_; }
  const char* keptSsid() const { return ssid_; }
  const char* keptPass() const { return pass_; }
  bool startsThere() const { return use_; }
  // What went wrong last, and with which network; null: nothing.
  const char* why() const { return why_; }
  const char* whyOf() const { return whyOf_; }
  // Something to say to the consoles; something to write to flash.
  bool takeChanged() { const bool c = changed_; changed_ = false; return c; }
  bool takeDirty() { const bool d = dirty_; dirty_ = false; return d; }

  // {"t":"net",...}: where the hub is. No password is ever in it.
  void write(Out& o, const char* own, const char* ip) const {
    o.str("{\"t\":\"net\",\"at\":").json(where_ == OWN ? "own" : where_ == ROOM ? "room" : "none");
    o.str(",\"own\":").json(own).str(",\"room\":").json(room()).str(",\"ip\":").json(ip);
    o.str(",\"kept\":").json(ssid_).str(",\"start\":").json(use_ ? "room" : "own");
    if (trying_) o.str(",\"try\":1");
    if (trial_ && where_ == ROOM) o.str(",\"wait\":1");     // for the first panel to turn up there
    if (looking_ && where_ == OWN) o.str(",\"look\":1");
    if (why_) o.str(",\"not\":").json(whyOf_).str(",\"m\":").json(why_, 200);
    o.ch('}');
  }

 private:
  void go(const char* ssid, const char* pass, int panels, uint32_t nowMs) {
    if (ssid != nowSsid_) setText(nowSsid_, sizeof(nowSsid_), ssid);
    if (pass != nowPass_) setText(nowPass_, sizeof(nowPass_), pass);
    had_ = panels > 0;
    trial_ = false;
    trying_ = true;
    sinceMs_ = nowMs;
    if (!looking_) why_ = nullptr;
    radio_->join(nowSsid_, nowPass_);
    changed_ = true;
  }
  void stopTrying() {
    if (!trying_) return;
    trying_ = false;
    radio_->leave();
  }
  void arrived(uint32_t nowMs) {
    trying_ = false;
    if (where_ == OWN) radio_->closeOwn();
    where_ = ROOM;
    joinedMs_ = linkMs_ = nowMs;
    looking_ = false;
    why_ = nullptr;
    trial_ = had_;                 // nobody was here to follow it: then there is nobody to wait for
    if (!trial_) keepThis();
    changed_ = true;
  }
  void keepThis() {
    if (use_ && !strcmp(ssid_, nowSsid_) && !strcmp(pass_, nowPass_)) return;
    setText(ssid_, sizeof(ssid_), nowSsid_);
    setText(pass_, sizeof(pass_), nowPass_);
    use_ = true;
    dirty_ = true;
  }
  void back(const char* why) {
    setText(whyOf_, sizeof(whyOf_), nowSsid_);
    why_ = why;
    goHome();
    changed_ = true;
  }
  // The hotspot. Not before the silence after a start is over: tick() comes back to it.
  void goHome() {
    if (where_ == OWN) return;
    trial_ = false;
    if (where_ == ROOM) radio_->leave();
    where_ = NOWHERE;
    if (quiet_) return;
    radio_->openOwn();
    where_ = OWN;
    changed_ = true;
  }

  AirRadio* radio_ = nullptr;
  Times times_;
  Where where_ = NOWHERE;
  bool quiet_ = true;        // the silence after a start
  bool trying_ = false, trial_ = false, had_ = false, looking_ = false;
  bool use_ = false, changed_ = false, dirty_ = false;
  uint32_t startMs_ = 0;     // the hub started
  uint32_t sinceMs_ = 0;     // the last try began
  uint32_t joinedMs_ = 0;    // it got onto the room's Wi-Fi
  uint32_t linkMs_ = 0;      // ... and was last on it
  char ssid_[AIR_SSID_MAX + 1] = "", pass_[AIR_PASS_MAX + 1] = "";          // what the flash holds
  char nowSsid_[AIR_SSID_MAX + 1] = "", nowPass_[AIR_PASS_MAX + 1] = "";    // what is being tried, or used
  char whyOf_[AIR_SSID_MAX + 1] = "";
  const char* why_ = nullptr;
};

}  // namespace pfe
