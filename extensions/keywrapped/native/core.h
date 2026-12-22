/* Decides which presses count. No macOS calls here, so it can be tested anywhere.
 *
 * It sees keys after Karabiner has remapped them. Karabiner sometimes works by
 * pressing or lifting modifiers itself, and those are not your key presses:
 *
 *   Hyper+Q -> "!"    lifts Hyper, presses Shift+1, puts Hyper back
 *   Hyper+H -> left   lifts Hyper, presses the arrow, puts Hyper back
 *
 * Such changes come within a few milliseconds of the key, far faster than
 * fingers do, so a modifier only counts if it stands on its own for GAP ms.
 */
#ifndef CORE_H
#define CORE_H
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

#define GAP 25        /* ms */
#define FORGET 3000   /* ms: stop expecting a lifted modifier to come back */

enum { LCTRL, LSHIFT, LCMD, LOPT, RCTRL, RSHIFT, RCMD, ROPT, FN, MODS };
static const char *const MOD_NAME[MODS] = {
    "left_control", "left_shift", "left_command", "left_option",
    "right_control", "right_shift", "right_command", "right_option", "fn"};
/* per-side bits in CGEventFlags (NX_DEVICE*KEYMASK), then the fn bit */
static const uint64_t MOD_BIT[MODS] = {0x1, 0x2, 0x8, 0x20, 0x2000, 0x4, 0x10, 0x40, 0x800000};
#define SHIFT_FLAG 0x20000

/* macOS virtual key code -> name, and the symbol typed with Shift */
static const struct { const char *name, *shifted; } KEY[128] = {
    [0]={"a"},[1]={"s"},[2]={"d"},[3]={"f"},[4]={"h"},[5]={"g"},[6]={"z"},[7]={"x"},
    [8]={"c"},[9]={"v"},[10]={"non_us_backslash"},[11]={"b"},[12]={"q"},[13]={"w"},
    [14]={"e"},[15]={"r"},[16]={"y"},[17]={"t"},[18]={"1","!"},[19]={"2","@"},
    [20]={"3","#"},[21]={"4","$"},[22]={"6","^"},[23]={"5","%"},[24]={"equal_sign","+"},
    [25]={"9","("},[26]={"7","&"},[27]={"hyphen","_"},[28]={"8","*"},[29]={"0",")"},
    [30]={"close_bracket","}"},[31]={"o"},[32]={"u"},[33]={"open_bracket","{"},[34]={"i"},
    [35]={"p"},[36]={"return_or_enter"},[37]={"l"},[38]={"j"},[39]={"quote","\""},[40]={"k"},
    [41]={"semicolon",":"},[42]={"backslash","|"},[43]={"comma","<"},[44]={"slash","?"},
    [45]={"n"},[46]={"m"},[47]={"period",">"},[48]={"tab"},[49]={"spacebar"},
    [50]={"grave_accent_and_tilde","~"},[51]={"delete_or_backspace"},[53]={"escape"},
    [64]={"f17"},[65]={"keypad_period"},[67]={"keypad_asterisk"},[69]={"keypad_plus"},
    [71]={"keypad_num_lock"},[75]={"keypad_slash"},[76]={"keypad_enter"},[78]={"keypad_hyphen"},
    [79]={"f18"},[80]={"f19"},[81]={"keypad_equal_sign"},[82]={"keypad_0"},[83]={"keypad_1"},
    [84]={"keypad_2"},[85]={"keypad_3"},[86]={"keypad_4"},[87]={"keypad_5"},[88]={"keypad_6"},
    [89]={"keypad_7"},[90]={"f20"},[91]={"keypad_8"},[92]={"keypad_9"},[96]={"f5"},[97]={"f6"},
    [98]={"f7"},[99]={"f3"},[100]={"f8"},[101]={"f9"},[103]={"f11"},[105]={"f13"},[106]={"f16"},
    [107]={"f14"},[109]={"f10"},[111]={"f12"},[113]={"f15"},[114]={"help"},[115]={"home"},
    [116]={"page_up"},[117]={"delete_forward"},[118]={"f4"},[119]={"end"},[120]={"f2"},
    [121]={"page_down"},[122]={"f1"},[123]={"left_arrow"},[124]={"right_arrow"},
    [125]={"down_arrow"},[126]={"up_arrow"}};

typedef struct {
    void (*count)(const char *name);
    bool down[128], held[MODS], lifted[MODS], waiting[MODS];
    int64_t released[MODS], since, last_key;
    int ndown;
} Core;

static void core_init(Core *c, void (*count)(const char *)) {
    memset(c, 0, sizeof *c);
    c->count = count;
    c->last_key = c->since = -1000000;
    for (int m = 0; m < MODS; m++) c->released[m] = -1000000;
}

/* Count the modifiers that have stood alone long enough. Call now and then. */
static void core_tick(Core *c, int64_t t) {
    if (t - c->since <= GAP) return;
    for (int side = 0; side < 8; side += 4) { /* all four together is Hyper */
        bool *w = c->waiting + side;
        if (w[0] && w[1] && w[2] && w[3]) {
            w[0] = w[1] = w[2] = w[3] = false;
            c->count("hyper");
        }
    }
    for (int m = 0; m < MODS; m++)
        if (c->waiting[m]) { c->waiting[m] = false; c->count(MOD_NAME[m]); }
}

static void core_modifier(Core *c, int64_t t, int code, uint64_t flags) {
    static const int CODES[MODS] = {59, 56, 55, 58, 62, 60, 54, 61, 63};
    core_tick(c, t);
    if (code == 57) { c->count("caps_lock"); return; }
    for (int m = 0; m < MODS; m++) {
        if (CODES[m] != code) continue;
        bool now = flags & MOD_BIT[m];
        if (now && !c->held[m]) {
            bool back = c->lifted[m] && t - c->last_key < FORGET &&
                        (c->ndown > 0 || t - c->last_key <= GAP);
            c->lifted[m] = false;
            if (!back) { c->waiting[m] = true; c->since = t; }
        } else if (!now && c->held[m]) {
            c->released[m] = t;
        }
        c->held[m] = now;
    }
}

static void core_key(Core *c, int64_t t, int code, uint64_t flags, bool down, bool repeat) {
    core_tick(c, t);
    if (code < 0 || code > 127) return;
    if (!down) {
        if (c->down[code]) { c->down[code] = false; c->ndown--; }
        c->last_key = t;
        return;
    }
    if (repeat) return; /* holding a key is one press */
    if (!c->down[code]) { c->down[code] = true; c->ndown++; }
    c->last_key = t;
    for (int m = 0; m < MODS; m++) {
        c->waiting[m] = false; /* pressed together with this key: part of a remap */
        if (t - c->released[m] <= GAP) c->lifted[m] = true;
    }
    if (KEY[code].name)
        c->count(KEY[code].shifted && (flags & SHIFT_FLAG) ? KEY[code].shifted : KEY[code].name);
}
#endif
