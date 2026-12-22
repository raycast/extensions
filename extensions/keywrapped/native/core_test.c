/* cc -o /tmp/core_test core_test.c && /tmp/core_test */
#include <stdio.h>
#include "core.h"
static char got[4096];
static void rec(const char *n) { strcat(got, n); strcat(got, " "); }
static Core c; static int64_t t; static uint64_t f; static int bad;
static const int CODES[MODS] = {59,56,55,58,62,60,54,61,63};
static void start(void) { core_init(&c, rec); got[0] = 0; t = 1000; f = 0; }
static void mod(int m, bool on, int dt) { t += dt; f = on ? f|MOD_BIT[m] : f&~MOD_BIT[m];
    if (f & 6) f |= SHIFT_FLAG; else f &= ~(uint64_t)SHIFT_FLAG; core_modifier(&c, t, CODES[m], f); }
static void hyper(bool on, int dt) { mod(LCTRL,on,dt); mod(LOPT,on,1); mod(LCMD,on,1); mod(LSHIFT,on,1); }
static void key(int code, bool on, int dt) { t += dt; core_key(&c, t, code, f, on, false); }
static void check(const char *what, const char *want) { core_tick(&c, t += 1000);
    bool ok = !strcmp(got, want); bad += !ok; printf("%s %s\n", ok ? "ok  " : "FAIL", what);
    if (!ok) printf("     got  %s\n     want %s\n", got, want); }
int main(void) {
    start(); key(0,1,9); key(1,1,60); key(0,0,30); key(1,0,40); check("rolling a then s", "a s ");
    start(); key(51,1,9); for (int i=0;i<20;i++) core_key(&c, t+=30, 51, 0, true, true); key(51,0,5); check("holding Delete is one press", "delete_or_backspace ");
    start(); mod(LSHIFT,1,9); key(0,1,80); key(0,0,50); key(18,1,80); key(18,0,50); mod(LSHIFT,0,40); check("Shift held for A and !", "left_shift a ! ");
    start(); mod(LCMD,1,9); key(8,1,90); key(8,0,60); mod(LCMD,0,50); check("Cmd+C", "left_command c ");
    start(); hyper(1,9); check("Hyper on its own", "hyper ");
    start(); hyper(1,9); hyper(0,150); key(123,1,1); key(123,0,70); hyper(1,1); hyper(0,2) ; key(123,1,1); key(123,0,70); hyper(1,1); hyper(0,300); check("Hyper+H twice, put back on key up", "hyper left_arrow left_arrow ");
    start(); hyper(1,9); hyper(0,150); key(123,1,1); hyper(1,1); key(123,0,70); hyper(0,300); check("Hyper+H, put back at once", "hyper left_arrow ");
    start(); hyper(1,9); hyper(0,150); key(123,1,1); key(125,1,90); key(123,0,40); key(125,0,60); hyper(1,1); hyper(0,300); check("Hyper+H rolled into J", "hyper left_arrow down_arrow ");
    start(); hyper(1,9); hyper(0,150); mod(LSHIFT,1,1); key(18,1,1); key(18,0,70); mod(LSHIFT,0,1); hyper(1,1); hyper(0,300); check("Hyper+Q types !", "hyper ! ");
    start(); hyper(1,9); mod(LCTRL,0,150); mod(LOPT,0,1); mod(LCMD,0,1); key(18,1,1); key(18,0,70); mod(LCTRL,1,1); mod(LOPT,1,1); mod(LCMD,1,1); hyper(0,300); check("Hyper+Q when Shift simply stays down", "hyper ! ");
    start(); mod(LCTRL,1,9); key(105,1,1); key(105,0,60); mod(LCTRL,0,1); check("Globe sends Ctrl+F13", "f13 ");
    start(); mod(LSHIFT,1,9); key(0,1,80); mod(LSHIFT,0,30); key(1,1,10); key(0,0,20); key(1,0,60); mod(LSHIFT,1,200); key(2,1,90); key(2,0,40); mod(LSHIFT,0,50); check("fast Shift release still counts the next Shift", "left_shift a s left_shift d ");
    start(); mod(LCTRL,1,9); mod(LOPT,1,1); key(4,1,100); key(4,0,50); mod(LCTRL,0,50); mod(LOPT,0,1); check("Ctrl+Opt home-row pair", "left_control left_option h ");
    start(); mod(RCTRL,1,9); mod(ROPT,1,1); mod(RCMD,1,1); mod(RSHIFT,1,1); check("right-hand Hyper", "hyper ");
    start(); core_modifier(&c, 2000, 57, 0x10000); check("Caps Lock", "caps_lock ");
    puts(bad ? "FAILED" : "all passed"); return bad != 0; }
