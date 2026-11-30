#ifndef FAN_CONTROL_H
#define FAN_CONTROL_H

// The core's entry point, renamed from `main` by the target's define so the
// vendored source stays byte-identical to the released tag.
int fan_control_main(int argc, char **argv);

#endif
