import os
import sys

source = sys.stdin.read()
namespace = {"__name__": "__main__"}
if sys.argv[1] == "expression":
    value = eval(compile(source.strip(), "<expression>", "eval"), namespace)
    os.write(3, type(value).__name__.encode())
    print(value)
else:
    exec(compile(source, "<snippet>", "exec"), namespace)
