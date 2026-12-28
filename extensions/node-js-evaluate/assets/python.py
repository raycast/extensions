import sys

source = sys.stdin.read()
namespace = {"__name__": "__main__"}
if sys.argv[1] == "expression":
    value = eval(compile(source.strip(), "<expression>", "eval"), namespace)
    with open(3, "w", encoding="utf-8") as result:
        result.write(f"{type(value).__name__}\n{value}")
else:
    exec(compile(source, "<snippet>", "exec"), namespace)
