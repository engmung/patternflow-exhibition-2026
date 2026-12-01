// ═══════════════════════════════════════════════════════════
// Patternflow Ensemble - the node graph, as the hub runs it
//
// On the console a person wires nodes: a MIDI controller here, some
// arithmetic, a panel's knobs there. What reaches the hub is that graph
// flattened into a small program - registers of numbers and one instruction
// per node - and this runs it: twenty-five times a second, ONCE FOR EVERY
// PANEL, with that panel's own number, place and knobs to hand. So one
// controller can feed every panel, and a line of arithmetic on a panel's
// place turns it into a wave across the room.
//
//   in     MIDI controllers the program names (channel + number, 0..1),
//          time, the panel (number, order, place, a random number of its
//          own, its knobs as it reports them)
//   out    the panel's knobs (0..1), its pattern (a number), its brightness
//          (0..1) - each only where the program writes it, to the panels the
//          program says, and sent on only when the value changes: a hand on
//          a knob keeps it until the program's value for it moves again
//
// A controller's message is an event, not only a value. Two things follow.
// The same value said again is given again, to the outputs that controller
// feeds: a pad that says 127 at every press puts the knob back each time,
// whatever a hand or another panel did to it in between (and a hand keeps a
// knob only until its own controller speaks, not until any does). And a
// press and its release inside one step of the graph (forty milliseconds)
// are not lost: the program is run on the press, and on the release the
// step after.
//
// The graph has a switch, and it starts off. The switch says which of two
// ways a host's MIDI goes, and it is never both:
//   off   the plain way (pfe_midi.h: a panel's channel is its number). A
//         program that is there is kept, drives nothing and takes no
//         controller.
//   on    through the wires only. A controller the program names feeds it;
//         one no wire uses moves nothing, and neither does a Program Change.
//         (Read the plain way behind the graph's back, a controller on
//         channel 1 was panel 1's knob the moment its wire was cut.)
// Nodes are for when somebody wants them.
//
// The program (bytes, from console/graph.js):
//   'P' 'F' 'G' 1, registers, controllers, then per controller
//   { channel 1..16, number 0..127, value until it is first heard 0..127 },
//   then instructions (below) up to END.
//
// No Arduino here, and no libm: the hub, the PC tests and the console's demo
// run the same arithmetic to the last bit.
//
// License: MIT
// ═══════════════════════════════════════════════════════════
#pragma once
#include <stddef.h>
#include <stdint.h>

#include "pfe_conductor.h"

namespace pfe {

constexpr size_t GRAPH_MAX_BYTES = 2048;
constexpr int GRAPH_MAX_REGS = 128;
constexpr int GRAPH_MAX_CC = 32;
constexpr int GRAPH_MAX_STATE = 32;        // instructions that remember (SMOOTH, PHASE)
constexpr uint32_t GRAPH_TICK_MS = 40;
constexpr int GRAPH_GLIDE_MS = 50;         // a panel moves to each new value over about a tick
constexpr uint32_t GRAPH_MONITOR_MS = 200;

// Instructions. Operands are register numbers unless said otherwise.
enum GraphOp : uint8_t {
  G_END = 0,
  G_CONST,      // dst, float32 (little-endian)
  G_CC,         // dst, controller slot
  G_TIME,       // dst                          seconds since the program started
  G_PANEL,      // dst, what (GraphPanel)
  G_KNOB,       // dst, knob 0..3               this panel's knob as it reports it, 0..1
  G_ADD, G_SUB, G_MUL, G_DIV, G_MIN, G_MAX, G_POW, G_MOD, G_GT, G_LT,   // dst, a, b
  G_ABS, G_NEG, G_SIN, G_COS, G_FLOOR, G_ROUND, G_FRACT, G_SQRT, G_SIGN, G_NOISE,   // dst, a
  G_CLAMP,      // dst, a, lo, hi
  G_MIX,        // dst, a, b, t
  G_SELECT,     // dst, cond, a, b              cond > 0.5 ? a : b
  G_SMOOTH,     // dst, a, seconds              follows a, getting there in about that long
  G_PHASE,      // dst, rate                    0..1 round and round, `rate` times a second
  G_TARGET,     // count, then that many panel numbers (0: every panel): who the OUTs after it are for
  G_OUT,        // a, what (GraphOut)
  G_OP_COUNT
};
enum GraphPanel : uint8_t { GP_ID = 0, GP_ORDER, GP_ORDER01, GP_X, GP_Y, GP_Z, GP_RANDOM, GP_COUNT, GP_WHAT_COUNT };
enum GraphOut : uint8_t { GO_K1 = 0, GO_K2, GO_K3, GO_K4, GO_PATTERN, GO_BRIGHT, GO_WHAT_COUNT };

// ── Arithmetic without a library ────────────────────────────────────────
namespace gmath {
constexpr float GPI = 3.14159265358979f;
inline float floorF(float x) {
  if (!(x > -2.0e9f && x < 2.0e9f)) return x;
  const long i = (long)x;
  return (float)((float)i > x ? i - 1 : i);
}
inline float sinF(float x) {
  if (!(x > -1.0e6f && x < 1.0e6f)) return 0.0f;
  x -= 2.0f * GPI * floorF(x / (2.0f * GPI) + 0.5f);           // into -pi..pi
  if (x > GPI / 2) x = GPI - x;
  else if (x < -GPI / 2) x = -GPI - x;
  const float x2 = x * x;
  return x * (1.0f + x2 * (-1.0f / 6 + x2 * (1.0f / 120 + x2 * (-1.0f / 5040 + x2 * (1.0f / 362880)))));
}
inline float logF(float x) {                                  // natural, for x > 0
  uint32_t bits;
  __builtin_memcpy(&bits, &x, 4);
  const int e = (int)((bits >> 23) & 255) - 127;
  bits = (bits & 0x007FFFFFu) | 0x3F800000u;
  float m;
  __builtin_memcpy(&m, &bits, 4);                             // 1..2
  const float y = (m - 1.0f) / (m + 1.0f), y2 = y * y;
  return 2.0f * y * (1.0f + y2 * (1.0f / 3 + y2 * (1.0f / 5 + y2 * (1.0f / 7 + y2 * (1.0f / 9))))) + (float)e * 0.69314718f;
}
inline float expF(float x) {
  if (x > 80.0f) return 5.0e34f;
  if (x < -80.0f) return 0.0f;
  const float n = floorF(x / 0.69314718f + 0.5f);
  const float f = x - n * 0.69314718f;                        // -0.35..0.35
  const float p = 1.0f + f * (1.0f + f * (0.5f + f * (1.0f / 6 + f * (1.0f / 24 + f * (1.0f / 120 + f * (1.0f / 720))))));
  uint32_t bits = (uint32_t)((int)n + 127) << 23;
  float scale;
  __builtin_memcpy(&scale, &bits, 4);
  return p * scale;
}
inline float powF(float a, float b) {
  if (b == 0.0f) return 1.0f;
  if (a <= 0.0f) return 0.0f;                                  // no roots of negatives here
  return expF(b * logF(a));
}
// A number between 0 and 1 that wanders smoothly as x moves along.
inline float noiseF(float x) {
  auto at = [](long i) {
    uint32_t h = (uint32_t)i * 0x9E3779B1u;
    h ^= h >> 15; h *= 0x85EBCA77u; h ^= h >> 13;
    return (float)(h & 0xFFFFFF) / 16777215.0f;
  };
  const float fl = floorF(x);
  const float f = x - fl, s = f * f * (3.0f - 2.0f * f);
  const long i = (long)fl;
  return at(i) + (at(i + 1) - at(i)) * s;
}
}  // namespace gmath

// A scene called over MIDI: a Note On (not its release) on channel 16 - the
// channel that is every panel - from C1 (36) upward, a semitone a scene. A
// DAW launches a clip with that one note in it and the ensemble changes with
// the music. -1: this message calls none.
constexpr int SCENE_NOTE_CHANNEL = 16;
// All the scenes' programs together. Not 2 KB a scene: that was 16 KB of the
// hub's memory held whether or not a scene kept anything, and the hub had
// none to spare (2026-11-22: with it, the hub could no longer open a
// connection to a panel). A graph of a dozen nodes is 150 bytes.
constexpr size_t GRAPH_KEPT_BYTES = 4096;
constexpr int SCENE_NOTE_FIRST = 36;
inline int sceneOfNote(const uint8_t* m, size_t len) {
  if (len < 3 || (m[0] & 0xF0) != 0x90 || (m[0] & 0x0F) != SCENE_NOTE_CHANNEL - 1 || (m[2] & 0x7F) == 0) return -1;
  const int slot = (m[1] & 0x7F) - SCENE_NOTE_FIRST;
  return slot >= 0 && slot < SCENES ? slot : -1;
}

// Where each controller starts is a byte of the program, and it is not what
// the program is: it is where the controller was when the program was sent,
// or when a scene kept it. Two programs that differ only there are the same
// program with its controllers elsewhere.
inline bool isStartByte(const uint8_t* b, size_t n, size_t i) {
  return n > 5 && i >= 6 && i < 6 + (size_t)b[5] * 3 && (i - 6) % 3 == 2;
}
inline bool sameProgram(const uint8_t* a, size_t na, const uint8_t* b, size_t nb) {
  if (na != nb) return false;
  for (size_t i = 0; i < na; i++)
    if (a[i] != b[i] && !(isStartByte(a, na, i) && isStartByte(b, nb, i))) return false;
  return true;
}
// A program's fingerprint, for telling two apart over the console (FNV-1a
// with the controllers' starting values left out; console/app.js works out
// the same, drawingMark). 0 is "no program", so never a program's.
inline uint32_t programMark(const uint8_t* b, size_t n) {
  if (!n) return 0;
  uint32_t h = 2166136261u;
  for (size_t i = 0; i < n; i++) { h ^= isStartByte(b, n, i) ? (uint8_t)0 : b[i]; h *= 16777619u; }
  return h ? h : 1;
}

class Graph {
 public:
  void begin(Conductor* c, const ConductorIo& io) {
    c_ = c;
    io_ = io;
  }

  // ── A program arriving ────────────────────────────────────────────────
  // In pieces (the console sends base64 lines): start, more, end. `end`
  // answers with what is wrong, or nullptr and the program is running.
  void stageStart(size_t want) {
    stageLen_ = 0;
    stageWant_ = want <= GRAPH_MAX_BYTES ? want : 0;
  }
  bool stageMore(const uint8_t* data, size_t n) {
    if (!stageWant_ || stageLen_ + n > stageWant_) { stageWant_ = 0; return false; }
    copyBytes(stage_ + stageLen_, data, n);
    stageLen_ += n;
    return true;
  }
  const char* stageEnd(uint32_t nowMs) {
    if (!stageWant_ || stageLen_ != stageWant_) { stageWant_ = 0; return "the program did not arrive whole"; }
    stageWant_ = 0;
    return load(stage_, stageLen_, nowMs);
  }

  // The whole program at once (from the hub's flash, or `stageEnd`).
  const char* load(const uint8_t* bytes, size_t n, uint32_t nowMs) {
    const char* problem = check(bytes, n);
    if (problem) return problem;
    copyBytes(code_, bytes, n);
    len_ = n;
    regs_ = code_[4];
    ccCount_ = code_[5];
    for (int i = 0; i < ccCount_; i++) cc_[i] = ccSeen_[i] = (float)code_[6 + i * 3 + 2] / 127.0f;
    ccFresh_ = ccWaiting_ = heard_ = 0;
    start_ = 6 + (size_t)ccCount_ * 3;
    restart(nowMs);
    prime_ = false;
    changed_ = say_ = true;
    return nullptr;
  }
  void clear() {
    len_ = 0;
    changed_ = say_ = true;
  }
  bool active() const { return len_ > 0; }            // there is a program (running or not)
  // The switch. Off: nothing is driven and no controller is the graph's.
  void setEnabled(bool on, uint32_t nowMs) {
    if (on == enabled_) return;
    enabled_ = on;
    changed_ = say_ = true;
    prime_ = false;
    if (on) restart(nowMs);                           // everything it writes is sent afresh
  }
  bool enabled() const { return enabled_; }
  bool running() const { return len_ > 0 && enabled_; }
  const uint8_t* bytes() const { return code_; }
  size_t size() const { return len_; }
  // The hub's glue keeps the program in flash: has it changed since this was last asked?
  bool takeChanged() { const bool was = changed_; changed_ = false; return was; }
  int controllers() const { return len_ ? ccCount_ : 0; }
  void controller(int i, int* channel, int* number) const {
    *channel = code_[6 + i * 3];
    *number = code_[6 + i * 3 + 1];
  }

  // ── MIDI in ───────────────────────────────────────────────────────────
  // A controller's value, 0..127. True if the program names it.
  bool onCC(int channel, int number, int value, uint32_t nowMs) {
    bool mine = false;
    for (int i = 0; len_ && enabled_ && i < ccCount_; i++) {
      if (code_[6 + i * 3] != channel || code_[6 + i * 3 + 1] != number) continue;
      const float v = (float)clampTo<int>(value, 0, 127) / 127.0f;
      const uint32_t bit = 1u << i;
      // A value the program has not been run on yet, and now one that turns
      // back from it (up and down again, a tap): that one waits a step, so
      // the first is seen. Going on the same way just goes on.
      const float seen = ccSeen_[i], unseen = cc_[i];
      const bool turnsBack = (ccFresh_ & bit) && ((unseen > seen && v < unseen) || (unseen < seen && v > unseen));
      if ((ccWaiting_ & bit) || turnsBack) { ccNext_[i] = v; ccWaiting_ |= bit; }
      else { cc_[i] = v; ccFresh_ |= bit; }
      heard_ |= bit;
      mine = true;
    }
    if (monitor_) sayMidi(channel, number, value, nowMs);
    return mine;
  }
  // A raw message from a MIDI port. True: it is not for the plain mapping.
  // That is the switch's say and not the wiring's: with the graph on, nothing
  // a host sends is read the plain way, whether the program names it or not
  // (and whether there is a program or not). Only controllers feed a graph.
  bool onMidi(const uint8_t* m, size_t len, uint32_t nowMs) {
    if (len >= 3 && (m[0] & 0xF0) == 0xB0) onCC((m[0] & 0x0F) + 1, m[1] & 0x7F, m[2] & 0x7F, nowMs);
    return enabled_;
  }

  // The console is looking: say what comes in over MIDI, and what the
  // registers hold for panel number `panelId` (0: the first one online).
  void setMonitor(bool on, int panelId) {
    monitor_ = on;
    monitorId_ = panelId;
    for (auto& s : seen_) s.ms = 0;
  }

  // ── Scenes ────────────────────────────────────────────────────────────
  // A scene of the conductor's is every panel's pattern and knobs. Kept with
  // it here, when the person asks, is the program that was running and
  // whether the switch was on - calling the scene brings those back too. A
  // scene saved without is a scene of patterns and knobs, and leaves the
  // program alone.
  // False: the scenes' programs together would be too long (the scene then
  // keeps what it kept before).
  //
  // Where the controllers are now is the scene's too, kept in the program's
  // own "starts at" bytes: a knob the graph drives is then, when the scene is
  // called, where it was when the scene was saved - like every other knob -
  // and goes on from there when its controller next speaks. (Before, a call
  // left the controllers where they last were, and the knobs they drive came
  // back as whatever that made them: "some of it is saved and some is not",
  // 2026-11-26.)
  bool keep(int slot) {
    if (slot < 0 || slot >= SCENES || !put(slot, code_, len_, enabled_)) return false;
    Kept& k = kept_[slot];
    for (int i = 0; k.len && i < ccCount_; i++) {
      const float v = (ccWaiting_ & (1u << i)) ? ccNext_[i] : cc_[i];
      pool_[k.at + 6 + i * 3 + 2] = (uint8_t)clampTo<int>((int)(v * 127.0f + 0.5f), 0, 127);
    }
    keptChanged_ |= (uint8_t)(1u << slot);
    return true;
  }
  // A scene saved without its nodes: one graph serves every scene, and the
  // scene still keeps where that graph's controllers were - as a program of
  // nothing but its list of controllers. Called, it leaves the running
  // program alone and puts the controllers it knows back, so the knobs the
  // graph drives are as the scene was saved (2026-11-26: without this they
  // came back as wherever the controllers happened to be).
  bool keepControllers(int slot) {
    if (slot < 0 || slot >= SCENES) return false;
    uint8_t b[7 + GRAPH_MAX_CC * 3];
    const int count = len_ ? ccCount_ : 0;
    size_t n = 0;
    b[n++] = 'P'; b[n++] = 'F'; b[n++] = 'G'; b[n++] = 1; b[n++] = 1; b[n++] = (uint8_t)count;
    for (int i = 0; i < count; i++) {
      const float v = (ccWaiting_ & (1u << i)) ? ccNext_[i] : cc_[i];
      b[n++] = code_[6 + i * 3];
      b[n++] = code_[6 + i * 3 + 1];
      b[n++] = (uint8_t)clampTo<int>((int)(v * 127.0f + 0.5f), 0, 127);
    }
    b[n++] = G_END;
    if (!put(slot, b, n, enabled_)) return false;
    keptChanged_ |= (uint8_t)(1u << slot);
    return true;
  }
  // Nothing but a list of controllers: what keepControllers keeps (no graph compiles to that).
  static bool controllersOnly(const uint8_t* b, size_t n) { return n >= 7 && n == 7 + (size_t)b[5] * 3; }

  void drop(int slot) {
    if (slot < 0 || slot >= SCENES || !kept_[slot].has) return;
    take(slot);
    keptChanged_ |= (uint8_t)(1u << slot);
    say_ = true;
  }
  // From the hub's flash. A program this hub does not understand is not kept.
  bool setKept(int slot, const uint8_t* bytes, size_t n, bool enabled) {
    if (slot < 0 || slot >= SCENES || (n && check(bytes, n))) return false;
    return put(slot, bytes, n, enabled);
  }
  // The program that was staged (stageStart, stageMore), kept under a scene
  // instead of run: a console putting a scene back. And "no program", kept.
  const char* stageKeep(int slot, bool enabled) {
    if (slot < 0 || slot >= SCENES) { stageWant_ = 0; return "no such scene"; }
    if (!stageWant_ || stageLen_ != stageWant_) { stageWant_ = 0; return "the program did not arrive whole"; }
    stageWant_ = 0;
    const char* problem = check(stage_, stageLen_);
    if (problem) return problem;
    if (!put(slot, stage_, stageLen_, enabled)) return "the scenes' graphs together are too long for the hub";
    keptChanged_ |= (uint8_t)(1u << slot);
    return nullptr;
  }
  bool keepNone(int slot, bool enabled) {
    if (slot < 0 || slot >= SCENES || !put(slot, code_, 0, enabled)) return false;
    keptChanged_ |= (uint8_t)(1u << slot);
    return true;
  }
  // What a scene keeps, in pieces, for a console's copy. "len" -1: it keeps none.
  void sayKept(int slot) {
    if (slot < 0 || slot >= SCENES) return;
    const Kept& k = kept_[slot];
    size_t at = 0;
    do {
      const size_t n = k.has && k.len - at > 240 ? 240 : (k.has ? k.len - at : 0);
      char text[324];
      const size_t chars = n ? base64Encode(pool_ + k.at + at, n, text) : 0;
      Out o(line_, sizeof(line_));
      o.str("{\"t\":\"scenep\",\"slot\":").i32(slot).str(",\"len\":").i32(k.has ? (int32_t)k.len : -1);
      o.str(",\"en\":").u32(k.has && k.enabled ? 1 : 0).str(",\"at\":").u32((uint32_t)at).str(",\"d\":\"").raw(text, chars).str("\"}");
      if (!o.overflow && io_.line) io_.line(io_.ctx, o.buf, o.len);
      at += 240;
    } while (k.has && at < k.len);
  }
  // kept: the scene keeps the program (its nodes). keptAny: it keeps something - the program, or only where
  // the controllers were - which is what goes to the flash and to a console's copy.
  bool keptAny(int slot) const { return slot >= 0 && slot < SCENES && kept_[slot].has; }
  bool kept(int slot) const { return keptAny(slot) && !controllersOnly(pool_ + kept_[slot].at, kept_[slot].len); }
  const uint8_t* keptBytes(int slot) const { return pool_ + (keptAny(slot) ? kept_[slot].at : 0); }
  size_t keptSize(int slot) const { return keptAny(slot) ? kept_[slot].len : 0; }
  bool keptEnabled(int slot) const { return keptAny(slot) && kept_[slot].enabled; }
  size_t keptRoom() const { return GRAPH_KEPT_BYTES - poolUsed_; }      // bytes left for the scenes' programs
  // The hub's glue keeps them in flash: a bit for every scene whose program has changed since this was last asked.
  uint8_t takeKeptChanged() { const uint8_t was = keptChanged_; keptChanged_ = 0; return was; }

  // Calling a scene: the panels' part is the conductor's; the program's is
  // here, with the controllers where the scene has them.
  bool recallScene(int slot, bool ripple, int origin, int glideMs, uint32_t nowMs) {
    if (!c_ || !c_->sceneRecall(slot, ripple, origin, glideMs)) return false;
    if (kept_[slot].has) {
      const Kept& k = kept_[slot];
      const uint8_t* bytes = pool_ + k.at;
      if (controllersOnly(bytes, k.len)) {
        // No program of its own: the one that is running stays, and those of its
        // controllers the scene knows go to where it has them.
        for (int j = 0; j < bytes[5]; j++)
          for (int i = 0; len_ && i < ccCount_; i++)
            if (code_[6 + i * 3] == bytes[6 + j * 3] && code_[6 + i * 3 + 1] == bytes[6 + j * 3 + 1]) putController(i, bytes[6 + j * 3 + 2], nowMs);
      } else {
        if (!k.len) clear();
        else if (!sameProgram(bytes, k.len, code_, len_)) {
          load(bytes, k.len, nowMs);
          for (int i = 0; monitor_ && i < ccCount_; i++) sayMidi(code_[6 + i * 3], code_[6 + i * 3 + 1], code_[6 + i * 3 + 2], nowMs);
        } else {
          // The program that is running already: it is not started again (an LFO
          // keeps its place), and only the controllers go to where the scene has them.
          for (int i = 0; i < ccCount_; i++) putController(i, bytes[6 + i * 3 + 2], nowMs);
        }
        setEnabled(k.enabled, nowMs);
      }
    }
    // What the scene holds is what shows: at its next step the graph only
    // notes what it would give, and gives nothing - until a controller speaks
    // or a value of its own moves (an LFO goes on moving). Giving its values
    // afresh here put the knobs it drives wherever the graph had them, over
    // what the scene was saved with.
    prime_ = true;
    say_ = true;
    return true;
  }
  // What is running and what each scene keeps, as marks a console can compare:
  // "run" the running program's (0: none), "k" each scene's (-1: it keeps
  // none), "room" the bytes left for the scenes' programs.
  void say() {
    say_ = false;
    Out o(line_, sizeof(line_));
    o.str("{\"t\":\"sn\",\"run\":").u32(programMark(code_, len_)).str(",\"en\":").u32(enabled_ ? 1 : 0).str(",\"k\":[");
    for (int s = 0; s < SCENES; s++) {
      if (s) o.ch(',');
      if (kept(s)) o.u32(programMark(pool_ + kept_[s].at, kept_[s].len)); else o.i32(-1);
    }
    o.str("],\"room\":").u32((uint32_t)keptRoom()).ch('}');
    if (!o.overflow && io_.line) io_.line(io_.ctx, o.buf, o.len);
  }

  // ── Every pass of the hub's loop ──────────────────────────────────────
  void tick(uint32_t nowMs) {
    if (say_) say();
    if (!c_ || !len_ || !enabled_) return;
    const uint32_t dtMs = since(nowMs, lastMs_);
    if (dtMs < GRAPH_TICK_MS) return;
    lastMs_ = nowMs;
    const float dt = (float)(dtMs > 250 ? 250 : dtMs) / 1000.0f;
    const float time = (float)since(nowMs, startMs_) / 1000.0f;

    int count = 0;
    for (int i = 0; i < MAX_PANELS; i++) count += c_->panel(i).used ? 1 : 0;
    const bool monitorDue = monitor_ && since(nowMs, monitorMs_) >= GRAPH_MONITOR_MS;
    bool monitored = false;

    for (int i = 0; i < MAX_PANELS; i++) {
      const Panel& p = c_->panel(i);
      if (!p.used || !p.online) continue;
      int order = 0;                                   // how many panels have a lower number
      for (int j = 0; j < MAX_PANELS; j++) order += c_->panel(j).used && c_->panel(j).id < p.id ? 1 : 0;
      float out[GO_WHAT_COUNT];
      uint32_t from[GO_WHAT_COUNT];                    // the controllers each output's value comes from
      uint8_t wrote = 0;
      run(i, p, order, count, time, dt, out, from, &wrote);

      // Given when the value has changed - or when a controller it comes
      // from has spoken since the last step, the same value or not.
      int knob[KNOBS] = {-1, -1, -1, -1};
      bool any = false;
      for (int k = 0; k < KNOBS; k++) {
        if (!(wrote & (1 << k))) continue;
        const int v = clampTo<int>((int)(out[k] * (float)KNOB_MAX + 0.5f), 0, KNOB_MAX);
        if (prime_ && !(from[k] & heard_)) { sent_[i][k] = (int16_t)v; continue; }
        if (v == sent_[i][k] && !(from[k] & heard_)) continue;
        sent_[i][k] = (int16_t)v;
        knob[k] = v;
        any = true;
      }
      int pattern = -1;
      if (wrote & (1 << GO_PATTERN)) {
        const int v = clampTo<int>((int)gmath::floorF(out[GO_PATTERN] + 0.5f), 0, NO_PATTERN - 1);
        if (prime_ && !(from[GO_PATTERN] & heard_)) sent_[i][GO_PATTERN] = (int16_t)v;
        else if (v != sent_[i][GO_PATTERN] || (from[GO_PATTERN] & heard_)) { sent_[i][GO_PATTERN] = (int16_t)v; pattern = v; any = true; }
      }
      if (any) c_->setPanel(i, pattern, knob, GRAPH_GLIDE_MS);
      if (wrote & (1 << GO_BRIGHT)) {
        const int v = BRIGHTNESS_MIN + (int)(clampTo<float>(out[GO_BRIGHT], 0.0f, 1.0f) * (float)(255 - BRIGHTNESS_MIN) + 0.5f);
        if (prime_ && !(from[GO_BRIGHT] & heard_)) sent_[i][GO_BRIGHT] = (int16_t)v;
        else if (v != sent_[i][GO_BRIGHT] || (from[GO_BRIGHT] & heard_)) { sent_[i][GO_BRIGHT] = (int16_t)v; c_->setBrightness(i, v); }
      }

      if (monitorDue && !monitored && (monitorId_ == 0 || p.id == monitorId_)) {
        monitored = true;
        sayRegisters(p.id);
      }
    }
    if (monitorDue) monitorMs_ = nowMs;
    prime_ = false;

    // The controllers: what the program has now been run on, and the values
    // that waited for this step to be over (a tap's release) come up.
    for (int i = 0; i < ccCount_; i++) ccSeen_[i] = cc_[i];
    ccFresh_ = heard_ = 0;
    for (int i = 0; i < ccCount_; i++) {
      if (!(ccWaiting_ & (1u << i))) continue;
      cc_[i] = ccNext_[i];
      ccFresh_ |= 1u << i;
      heard_ |= 1u << i;
    }
    ccWaiting_ = 0;
  }

  // What is wrong with a program, or nullptr. Nothing that passes can read
  // or write outside its registers, its controllers or its own bytes.
  static const char* check(const uint8_t* b, size_t n) {
    if (n < 7 || n > GRAPH_MAX_BYTES) return "not a program (size)";
    if (b[0] != 'P' || b[1] != 'F' || b[2] != 'G' || b[3] != 1) return "not a program (or of another version)";
    const int regs = b[4], ccs = b[5];
    if (regs < 1 || regs > GRAPH_MAX_REGS) return "too many registers";
    if (ccs > GRAPH_MAX_CC) return "too many MIDI controllers";
    size_t pc = 6 + (size_t)ccs * 3;
    if (pc >= n) return "no instructions";
    for (int i = 0; i < ccs; i++) {
      const uint8_t* e = b + 6 + i * 3;
      if (e[0] < 1 || e[0] > 16 || e[1] > 127 || e[2] > 127) return "a MIDI controller out of range";
    }
    int states = 0;
    for (;;) {
      if (pc >= n) return "no END";
      const uint8_t op = b[pc];
      if (op == G_END) return pc + 1 == n ? nullptr : "bytes after END";
      if (op >= G_OP_COUNT) return "an instruction this hub does not know";
      int regOps = 0, extra = 0;                       // operands that are registers, and bytes that are not
      if (op == G_CONST) { regOps = 1; extra = 4; }
      else if (op == G_CC) { regOps = 1; extra = 1; }
      else if (op == G_TIME) regOps = 1;
      else if (op == G_PANEL || op == G_KNOB) { regOps = 1; extra = 1; }
      else if (op >= G_ADD && op <= G_LT) regOps = 3;
      else if (op >= G_ABS && op <= G_NOISE) regOps = 2;
      else if (op == G_CLAMP || op == G_MIX || op == G_SELECT) regOps = 4;
      else if (op == G_SMOOTH) { regOps = 3; states++; }
      else if (op == G_PHASE) { regOps = 2; states++; }
      else if (op == G_TARGET) {
        if (pc + 1 >= n) return "cut short";
        extra = 1 + b[pc + 1];
      } else if (op == G_OUT) { regOps = 1; extra = 1; }
      if (pc + 1 + (size_t)regOps + (size_t)extra > n) return "cut short";
      for (int r = 0; r < regOps; r++)
        if (b[pc + 1 + r] >= regs) return "a register out of range";
      const uint8_t arg = extra ? b[pc + 1 + regOps] : 0;
      if (op == G_CC && arg >= ccs) return "a MIDI controller the program does not list";
      if (op == G_PANEL && arg >= GP_WHAT_COUNT) return "an unknown thing about a panel";
      if (op == G_KNOB && arg >= KNOBS) return "a knob out of range";
      if (op == G_OUT && arg >= GO_WHAT_COUNT) return "an unknown output";
      if (states > GRAPH_MAX_STATE) return "too many nodes that remember (smooth, LFO)";
      pc += 1 + (size_t)regOps + (size_t)extra;
    }
  }

 private:
  // A controller put where a scene has it (0..127): the program reads it there from now on, and a console
  // that is watching sees its fader go there.
  void putController(int i, uint8_t value, uint32_t nowMs) {
    const uint32_t bit = 1u << i;
    code_[6 + i * 3 + 2] = value;
    cc_[i] = ccSeen_[i] = (float)value / 127.0f;
    ccFresh_ &= ~bit;
    ccWaiting_ &= ~bit;
    heard_ &= ~bit;
    changed_ = true;
    if (monitor_) sayMidi(code_[6 + i * 3], code_[6 + i * 3 + 1], value, nowMs);
  }

  // The scenes' programs lie end to end in one pool. Taking one out closes
  // the gap; putting one in replaces what the scene kept (and is refused,
  // with nothing changed, if it would not fit).
  void take(int slot) {
    Kept& k = kept_[slot];
    if (k.has && k.len) {
      const size_t from = (size_t)k.at + k.len;
      for (size_t i = from; i < poolUsed_; i++) pool_[i - k.len] = pool_[i];
      for (int s = 0; s < SCENES; s++)
        if (kept_[s].has && kept_[s].at > k.at) kept_[s].at = (uint16_t)(kept_[s].at - k.len);
      poolUsed_ -= k.len;
    }
    k.has = false;
    k.len = 0;
    k.at = 0;
  }
  bool put(int slot, const uint8_t* bytes, size_t n, bool enabled) {
    Kept& k = kept_[slot];
    if (n > keptRoom() + (k.has ? k.len : 0)) return false;
    take(slot);
    k.has = true;
    k.enabled = enabled;
    k.len = (uint16_t)n;
    k.at = (uint16_t)poolUsed_;
    copyBytes(pool_ + poolUsed_, bytes, n);
    poolUsed_ += n;
    say_ = true;
    return true;
  }

  void restart(uint32_t nowMs) {
    startMs_ = nowMs;
    lastMs_ = nowMs - GRAPH_TICK_MS;
    for (int i = 0; i < MAX_PANELS; i++) {
      for (int s = 0; s < GRAPH_MAX_STATE; s++) { state_[i][s] = 0.0f; fresh_[i][s] = true; }
      for (int o = 0; o < GO_WHAT_COUNT; o++) sent_[i][o] = -1;
    }
  }

  static float random01(const uint8_t uid[6]) {
    uint32_t h = 2166136261u;
    for (int i = 0; i < 6; i++) { h ^= uid[i]; h *= 16777619u; }
    h ^= h >> 15; h *= 0x85EBCA77u; h ^= h >> 13;
    return (float)(h & 0xFFFFFF) / 16777215.0f;
  }

  // The program once, for one panel.
  // `from`: for each output written, a bit for every controller its value
  // was worked out from (carried along register by register, in `via_`).
  void run(int index, const Panel& p, int order, int count, float time, float dt, float* out, uint32_t* from,
           uint8_t* wrote) {
    float* r = reg_;
    uint32_t* m = via_;
    for (int i = 0; i < regs_; i++) { r[i] = 0.0f; m[i] = 0; }
    const uint8_t* b = code_;
    size_t pc = start_;
    int state = 0;
    bool mine = true;                                  // the panel is among those the OUTs are for
    for (;;) {
      const uint8_t op = b[pc];
      const uint8_t* a = b + pc + 1;
      switch (op) {
        case G_END: return;
        case G_CONST: { float v; __builtin_memcpy(&v, a + 1, 4); r[a[0]] = v; m[a[0]] = 0; pc += 6; break; }
        case G_CC: r[a[0]] = cc_[a[1]]; m[a[0]] = 1u << a[1]; pc += 3; break;
        case G_TIME: r[a[0]] = time; m[a[0]] = 0; pc += 2; break;
        case G_PANEL: {
          float v = 0.0f;
          switch (a[1]) {
            case GP_ID: v = (float)p.id; break;
            case GP_ORDER: v = (float)order; break;
            case GP_ORDER01: v = count > 1 ? (float)order / (float)(count - 1) : 0.0f; break;
            case GP_X: v = p.x; break;
            case GP_Y: v = p.y; break;
            case GP_Z: v = p.z; break;
            case GP_RANDOM: v = random01(p.uid); break;
            default: v = (float)count; break;
          }
          r[a[0]] = v;
          m[a[0]] = 0;
          pc += 3;
          break;
        }
        case G_KNOB: r[a[0]] = (float)p.rep.knob[a[1]] / (float)KNOB_MAX; m[a[0]] = 0; pc += 3; break;
        // Two values in, one out. (The value first, then where it comes from:
        // the result may be one of its own operands' registers.)
#define PFE_G2(expr) { const float v = (expr); const uint32_t w = m[a[1]] | m[a[2]]; r[a[0]] = v; m[a[0]] = w; pc += 4; break; }
        case G_ADD: PFE_G2(r[a[1]] + r[a[2]])
        case G_SUB: PFE_G2(r[a[1]] - r[a[2]])
        case G_MUL: PFE_G2(r[a[1]] * r[a[2]])
        case G_DIV: PFE_G2(r[a[2]] != 0.0f ? r[a[1]] / r[a[2]] : 0.0f)
        case G_MIN: PFE_G2(r[a[1]] < r[a[2]] ? r[a[1]] : r[a[2]])
        case G_MAX: PFE_G2(r[a[1]] > r[a[2]] ? r[a[1]] : r[a[2]])
        case G_POW: PFE_G2(gmath::powF(r[a[1]], r[a[2]]))
        case G_MOD: PFE_G2(r[a[2]] != 0.0f ? r[a[1]] - r[a[2]] * gmath::floorF(r[a[1]] / r[a[2]]) : 0.0f)
        case G_GT: PFE_G2(r[a[1]] > r[a[2]] ? 1.0f : 0.0f)
        case G_LT: PFE_G2(r[a[1]] < r[a[2]] ? 1.0f : 0.0f)
#undef PFE_G2
#define PFE_G1(expr) { const float v = (expr); const uint32_t w = m[a[1]]; r[a[0]] = v; m[a[0]] = w; pc += 3; break; }
        case G_ABS: PFE_G1(absF(r[a[1]]))
        case G_NEG: PFE_G1(-r[a[1]])
        case G_SIN: PFE_G1(gmath::sinF(r[a[1]]))
        case G_COS: PFE_G1(gmath::sinF(r[a[1]] + gmath::GPI / 2))
        case G_FLOOR: PFE_G1(gmath::floorF(r[a[1]]))
        case G_ROUND: PFE_G1(gmath::floorF(r[a[1]] + 0.5f))
        case G_FRACT: PFE_G1(r[a[1]] - gmath::floorF(r[a[1]]))
        case G_SQRT: PFE_G1(r[a[1]] > 0.0f ? sqrtF(r[a[1]]) : 0.0f)
        case G_SIGN: PFE_G1(r[a[1]] > 0.0f ? 1.0f : (r[a[1]] < 0.0f ? -1.0f : 0.0f))
        case G_NOISE: PFE_G1(gmath::noiseF(r[a[1]]))
#undef PFE_G1
        case G_CLAMP: {
          const float lo = r[a[2]] < r[a[3]] ? r[a[2]] : r[a[3]], hi = r[a[2]] < r[a[3]] ? r[a[3]] : r[a[2]];
          const float v = r[a[1]] < lo ? lo : (r[a[1]] > hi ? hi : r[a[1]]);
          const uint32_t w = m[a[1]] | m[a[2]] | m[a[3]];
          r[a[0]] = v;
          m[a[0]] = w;
          pc += 5;
          break;
        }
        case G_MIX: {
          const float v = r[a[1]] + (r[a[2]] - r[a[1]]) * r[a[3]];
          const uint32_t w = m[a[1]] | m[a[2]] | m[a[3]];
          r[a[0]] = v;
          m[a[0]] = w;
          pc += 5;
          break;
        }
        case G_SELECT: {
          const float v = r[a[1]] > 0.5f ? r[a[2]] : r[a[3]];
          const uint32_t w = m[a[1]] | m[a[2]] | m[a[3]];
          r[a[0]] = v;
          m[a[0]] = w;
          pc += 5;
          break;
        }
        case G_SMOOTH: {
          float& s = state_[index][state];
          const float goal = r[a[1]], secs = r[a[2]];
          const uint32_t w = m[a[1]] | m[a[2]];
          if (fresh_[index][state] || !(secs > 0.001f)) s = goal;            // starts where its input is
          else s += (goal - s) * (dt >= secs ? 1.0f : 1.0f - gmath::expF(-3.0f * dt / secs));
          fresh_[index][state] = false;
          r[a[0]] = s;
          m[a[0]] = w;
          state++;
          pc += 4;
          break;
        }
        case G_PHASE: {
          float& s = state_[index][state];
          const uint32_t w = m[a[1]];
          if (!fresh_[index][state]) s += r[a[1]] * dt;
          fresh_[index][state] = false;
          s -= gmath::floorF(s);
          r[a[0]] = s;
          m[a[0]] = w;
          state++;
          pc += 3;
          break;
        }
        case G_TARGET: {
          mine = a[0] == 0;
          for (int i = 0; i < a[0]; i++) mine = mine || a[1 + i] == p.id;
          pc += 2 + a[0];
          break;
        }
        case G_OUT:
          if (mine) { out[a[1]] = r[a[0]]; from[a[1]] = m[a[0]]; *wrote |= (uint8_t)(1 << a[1]); }
          pc += 3;
          break;
        default: return;                               // check() let none of these through
      }
    }
  }

  // ── What the console sees while it is looking ─────────────────────────
  void sayMidi(int channel, int number, int value, uint32_t nowMs) {
    // A turning controller sends a hundred a second; twenty-five a second of
    // each is plenty to see it by.
    int slot = 0;
    for (int i = 0; i < SEEN; i++) {
      if (seen_[i].ms && seen_[i].channel == channel && seen_[i].number == number) { slot = i; break; }
      if (seen_[i].ms == 0 || since(nowMs, seen_[i].ms) > since(nowMs, seen_[slot].ms)) slot = i;
    }
    Seen& s = seen_[slot];
    const bool same = s.ms && s.channel == channel && s.number == number;
    if (same && since(nowMs, s.ms) < 40) { s.held = (int8_t)value; return; }
    s.channel = (uint8_t)channel;
    s.number = (uint8_t)number;
    s.ms = nowMs ? nowMs : 1;
    s.held = -1;
    Out o(line_, sizeof(line_));
    o.str("{\"t\":\"mi\",\"ch\":").i32(channel).str(",\"cc\":").i32(number).str(",\"v\":").i32(value).ch('}');
    if (!o.overflow && io_.line) io_.line(io_.ctx, o.buf, o.len);
  }
  void sayRegisters(int panelId) {
    // The value a controller stopped on, if the last line about it said an earlier one.
    for (auto& s : seen_) {
      if (s.ms && s.held >= 0) {
        Out o(line_, sizeof(line_));
        o.str("{\"t\":\"mi\",\"ch\":").i32(s.channel).str(",\"cc\":").i32(s.number).str(",\"v\":").i32(s.held).ch('}');
        if (!o.overflow && io_.line) io_.line(io_.ctx, o.buf, o.len);
        s.held = -1;
      }
    }
    Out o(line_, sizeof(line_));
    o.str("{\"t\":\"nv\",\"p\":").i32(panelId).str(",\"v\":[");
    for (int i = 0; i < regs_; i++) { if (i) o.ch(','); o.num(reg_[i]); }
    o.str("]}");
    if (!o.overflow && io_.line) io_.line(io_.ctx, o.buf, o.len);
  }

  Conductor* c_ = nullptr;
  ConductorIo io_;
  uint8_t code_[GRAPH_MAX_BYTES];
  size_t len_ = 0, start_ = 0;
  int regs_ = 0, ccCount_ = 0;
  float cc_[GRAPH_MAX_CC];                         // each controller's value, as the program reads it
  float ccSeen_[GRAPH_MAX_CC];                     // ... as the program last ran on it
  float ccNext_[GRAPH_MAX_CC];                     // ... and one waiting for the next step (ccWaiting_)
  uint32_t ccFresh_ = 0;                           // a bit per controller: cc_ holds a value no step has run on yet
  uint32_t ccWaiting_ = 0;                         // ... ccNext_ holds one to come up after this step
  uint32_t heard_ = 0;                             // ... it has spoken since the last step
  float reg_[GRAPH_MAX_REGS];
  uint32_t via_[GRAPH_MAX_REGS];                   // beside each register: the controllers its value comes from
  float state_[MAX_PANELS][GRAPH_MAX_STATE];
  bool fresh_[MAX_PANELS][GRAPH_MAX_STATE];
  int16_t sent_[MAX_PANELS][GO_WHAT_COUNT];        // what this graph last gave each panel (-1: nothing yet)
  uint32_t startMs_ = 0, lastMs_ = 0;
  bool changed_ = false;
  bool enabled_ = false;

  uint8_t stage_[GRAPH_MAX_BYTES];
  size_t stageLen_ = 0, stageWant_ = 0;

  struct Kept { bool has = false; bool enabled = false; uint16_t len = 0, at = 0; };
  Kept kept_[SCENES];                              // the program each scene keeps, if it keeps one: where in the pool
  uint8_t pool_[GRAPH_KEPT_BYTES];
  size_t poolUsed_ = 0;
  uint8_t keptChanged_ = 0;
  bool say_ = false;                               // the `sn` line is due
  bool prime_ = false;                             // a scene was just called: the next step notes its values and gives none

  bool monitor_ = false;
  int monitorId_ = 0;
  uint32_t monitorMs_ = 0;
  static constexpr int SEEN = 8;
  struct Seen { uint8_t channel = 0, number = 0; int8_t held = -1; uint32_t ms = 0; };
  Seen seen_[SEEN];
  char line_[1024];
};

}  // namespace pfe
