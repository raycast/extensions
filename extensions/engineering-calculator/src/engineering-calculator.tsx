import { Action, ActionPanel, List } from "@raycast/api";
import { useState } from "react";

type Unit = {
  label: string;
  group: string;
  factor: number;
  offset: number;
  target: string;
};

const units: Record<string, Unit> = Object.create(null);

function normalize(s: string) {
  return s
    .toLowerCase()
    .trim()
    .replace(/°/g, "")
    .replace(/²/g, "2")
    .replace(/³/g, "3")
    .replace(/\^/g, "")
    .replace(/·/g, ".")
    .replace(/μ/g, "µ")
    .replace(/\s+/g, "")
    .replace(/[()]/g, "")
    .replace(/−/g, "-");
}

function add(names: string, label: string, group: string, factor: number, target: string, offset = 0) {
  for (const name of names.split("|")) {
    units[normalize(name)] = {
      label,
      group,
      factor,
      offset,
      target,
    };
  }
}

// PRESSURE — Base unit: Pa
add("bar|bars", "bar", "pressure", 100000, "psi");
add("psi", "psi", "pressure", 6894.757293168, "bar");
add("kg/cm2|kgf/cm2", "kgf/cm²", "pressure", 98066.5, "bar");
add("pa", "Pa", "pressure", 1, "psi");
add("kpa", "kPa", "pressure", 1000, "psi");
add("mpa", "MPa", "pressure", 1000000, "psi");
add("mbar", "mbar", "pressure", 100, "psi");
add("atm", "atm", "pressure", 101325, "psi");
add("torr|mmhg", "mmHg", "pressure", 101325 / 760, "psi");
add("inhg", "inHg", "pressure", 3386.389, "psi");
add("inh2o|inwc", "inH₂O", "pressure", 249.08891, "psi");
add("mmh2o|mmwc", "mmH₂O", "pressure", 9.80665, "psi");

// GAUGE AND ABSOLUTE PRESSURE
add("barg", "barg", "gauge", 100000, "psig");
add("psig", "psig", "gauge", 6894.757293168, "barg");
add("kg/cm2g|kgf/cm2g", "kgf/cm²(g)", "gauge", 98066.5, "barg");
add("kpag", "kPag", "gauge", 1000, "psig");
add("mpag", "MPag", "gauge", 1000000, "psig");
add("pag", "Pag", "gauge", 1, "psig");
add("mbarg", "mbarg", "gauge", 100, "psig");
add("atmg", "atmg", "gauge", 101325, "psig");

add("bara", "bara", "absolute", 100000, "psia");
add("psia", "psia", "absolute", 6894.757293168, "bara");
add("kg/cm2a|kgf/cm2a", "kgf/cm²(a)", "absolute", 98066.5, "bara");
add("kpaa", "kPaa", "absolute", 1000, "psia");
add("mpaa", "MPaa", "absolute", 1000000, "psia");
add("paa", "Paa", "absolute", 1, "psia");
add("mbara", "mbara", "absolute", 100, "psia");
add("atma", "atma", "absolute", 101325, "psia");

// TEMPERATURE — Base unit: Kelvin
add("c|degc|celsius", "°C", "temperature", 1, "f", 273.15);
add("f|degf|fahrenheit", "°F", "temperature", 5 / 9, "c", 255.3722222222222);
add("k|kelvin", "K", "temperature", 1, "c");
add("r|rankine", "°R", "temperature", 5 / 9, "k");

// VOLUMETRIC FLOW — Base unit: m³/h
add("m3/h|m3/hr|m3h", "m³/h", "flow", 1, "l/s");
add("m3/s", "m³/s", "flow", 3600, "m3/h");
add("m3/min", "m³/min", "flow", 60, "m3/h");
add("l/s|lps", "L/s", "flow", 3.6, "m3/h");
add("l/min|lpm", "L/min", "flow", 0.06, "m3/h");
add("l/h|l/hr|lph", "L/h", "flow", 0.001, "m3/h");
add("gpm|usgpm|usgal/min", "US GPM", "flow", 0.22712470704, "m3/h");
add("igpm", "UK GPM", "flow", 0.2727654, "m3/h");
add("cfm|acfm|ft3/min", "CFM", "flow", 1.69901079552, "m3/h");
add("cfh|acfh|ft3/h", "CFH", "flow", 0.028316846592, "m3/h");
add("bbl/d|bpd|bbl/day", "bbl/d", "flow", 0.158987294928 / 24, "m3/h");
add("bbl/h", "bbl/h", "flow", 0.158987294928, "m3/h");

// STANDARD GAS FLOW
add("scfh", "SCFH", "standardflow", 1, "scfm");
add("scfm", "SCFM", "standardflow", 60, "scfh");
add("scfd", "SCFD", "standardflow", 1 / 24, "scfh");
add("mscfd", "MSCFD", "standardflow", 1000 / 24, "scfh");
add("mmscfd", "MMSCFD", "standardflow", 1000000 / 24, "scfh");

// METRIC STANDARD FLOW
add("sm3/h|scmh", "Sm³/h", "metricstandard", 1, "sl/s");
add("sl/s|slps", "SL/s", "metricstandard", 3.6, "sm3/h");
add("sl/min|slpm", "SL/min", "metricstandard", 0.06, "sm3/h");

// NORMAL GAS FLOW
add("nm3/h|nm3/hr|ncmh", "Nm³/h", "normalflow", 1, "nl/s");
add("nm3/min", "Nm³/min", "normalflow", 60, "nm3/h");
add("nm3/s", "Nm³/s", "normalflow", 3600, "nm3/h");
add("nl/s|nlps", "NL/s", "normalflow", 3.6, "nm3/h");
add("nl/min|nlpm", "NL/min", "normalflow", 0.06, "nm3/h");
add("nl/h", "NL/h", "normalflow", 0.001, "nm3/h");

// MASS FLOW — Base unit: kg/h
add("kg/h|kg/hr|kgh", "kg/h", "massflow", 1, "lb/h");
add("kg/s", "kg/s", "massflow", 3600, "kg/h");
add("kg/min", "kg/min", "massflow", 60, "kg/h");
add("lb/h|lb/hr|lbh|lbm/h", "lb/h", "massflow", 0.45359237, "kg/h");
add("lb/min", "lb/min", "massflow", 27.2155422, "kg/h");
add("lb/s", "lb/s", "massflow", 1632.932532, "kg/h");
add("t/h|ton/h|ton/hr|tph|mt/h|tonne/h", "t/h", "massflow", 1000, "kg/h");

// LENGTH — Base unit: m
add("mm", "mm", "length", 0.001, "in");
add("cm", "cm", "length", 0.01, "in");
add("m|meter|metre", "m", "length", 1, "ft");
add('in|inch|inches|"', "in", "length", 0.0254, "mm");
add("ft|feet|foot|'", "ft", "length", 0.3048, "m");
add("yd|yard", "yd", "length", 0.9144, "m");
add("um|µm|micron", "µm", "length", 0.000001, "mm");
add("km", "km", "length", 1000, "mi");
add("mi|mile", "mi", "length", 1609.344, "km");

// DENSITY — Base unit: kg/m³
add("kg/m3", "kg/m³", "density", 1, "lb/ft3");
add("lb/ft3", "lb/ft³", "density", 16.018463374, "kg/m3");
add("g/cm3|g/cc", "g/cm³", "density", 1000, "kg/m3");
add("kg/l", "kg/L", "density", 1000, "kg/m3");
add("lb/gal", "lb/US gal", "density", 119.8264273, "kg/m3");

// MOLECULAR WEIGHT
add("kg/kmol", "kg/kmol", "molecular", 1, "g/mol");
add("g/mol", "g/mol", "molecular", 1, "kg/kmol");
add("lb/lbmol", "lb/lbmol", "molecular", 1, "kg/kmol");

// DYNAMIC VISCOSITY — Base unit: Pa·s
add("cp|centipoise", "cP", "viscosity", 0.001, "pa.s");
add("pa.s|pas", "Pa·s", "viscosity", 1, "cp");
add("mpa.s|mpas", "mPa·s", "viscosity", 0.001, "cp");
add("p|poise", "P", "viscosity", 0.1, "cp");

// KINEMATIC VISCOSITY
add("cst|mm2/s", "cSt", "kinematic", 0.000001, "m2/s");
add("m2/s", "m²/s", "kinematic", 1, "cst");
add("st|stokes", "St", "kinematic", 0.0001, "cst");

// VALVE FLOW COEFFICIENT
add("cv", "Cv", "coefficient", 0.865, "kv");
add("kv", "Kv", "coefficient", 1, "cv");

// VELOCITY
add("m/s", "m/s", "velocity", 1, "ft/s");
add("ft/s", "ft/s", "velocity", 0.3048, "m/s");
add("km/h|kph", "km/h", "velocity", 1 / 3.6, "m/s");
add("mph", "mph", "velocity", 0.44704, "km/h");

// FORCE
add("n", "N", "force", 1, "lbf");
add("kn", "kN", "force", 1000, "lbf");
add("lbf", "lbf", "force", 4.448221615, "n");
add("kgf", "kgf", "force", 9.80665, "n");

// TORQUE
add("nm|n.m", "N·m", "torque", 1, "ft-lb");
add("ft-lb|ft-lbf|lb-ft|ft.lbf", "ft·lbf", "torque", 1.355817948, "nm");
add("in-lb|in-lbf|lb-in", "in·lbf", "torque", 0.112984829, "nm");

// MASS
add("kg", "kg", "mass", 1, "lb");
add("g|gram", "g", "mass", 0.001, "kg");
add("lb|lbs", "lb", "mass", 0.45359237, "kg");
add("t|ton|tonne|mt", "t", "mass", 1000, "kg");
add("oz", "oz", "mass", 0.028349523125, "g");

// POWER
add("kw", "kW", "power", 1000, "hp");
add("hp", "hp", "power", 745.699872, "kw");
add("w", "W", "power", 1, "kw");
add("mw", "MW", "power", 1000000, "kw");

// AREA
add("mm2", "mm²", "area", 0.000001, "in2");
add("cm2", "cm²", "area", 0.0001, "in2");
add("in2", "in²", "area", 0.00064516, "mm2");
add("m2", "m²", "area", 1, "ft2");
add("ft2", "ft²", "area", 0.09290304, "m2");

// VOLUME — Base unit: L
add("l|liter|litre", "L", "volume", 1, "gal");
add("ml", "mL", "volume", 0.001, "l");
add("gal|usgal", "US gal", "volume", 3.785411784, "l");
add("igal|ukgal", "UK gal", "volume", 4.54609, "l");
add("m3", "m³", "volume", 1000, "l");
add("ft3", "ft³", "volume", 28.316846592, "m3");
add("bbl", "bbl", "volume", 158.987294928, "l");

// ENERGY
add("j", "J", "energy", 1, "kj");
add("kj", "kJ", "energy", 1000, "btu");
add("mj", "MJ", "energy", 1000000, "kwh");
add("btu", "BTU", "energy", 1055.05585262, "kj");
add("kwh", "kWh", "energy", 3600000, "mj");
add("kcal", "kcal", "energy", 4184, "kj");

// TIME
add("s|sec", "s", "time", 1, "min");
add("min|minute", "min", "time", 60, "s");
add("h|hr|hour", "h", "time", 3600, "min");
add("d|day", "days", "time", 86400, "h");

function formatNumber(n: number) {
  if (n !== 0 && Math.abs(n) < 0.000001) {
    return n.toExponential(6);
  }
  return n.toLocaleString("en-US", {
    maximumFractionDigits: 6,
  });
}

function calculate(input: string) {
  const match = input.trim().match(/^([+-]?(?:\d[\d,]*(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*(.+)$/i);

  if (!match) return { error: "Enter a value and unit" };

  const value = Number(match[1].replace(/,/g, ""));

  if (!Number.isFinite(value)) {
    return { error: "Invalid numerical value" };
  }

  const parts = match[2].trim().split(/\s+(?:to|in)\s+|\s*[=→]\s*/i);

  if (parts.length > 2) {
    return { error: "Enter only one destination unit" };
  }

  const source = units[normalize(parts[0])];

  if (!source) {
    return { error: "Source unit not recognized" };
  }

  const targetName = parts.length > 1 ? normalize(parts[1]) : normalize(source.target);

  const target = units[targetName];

  if (!target) {
    return { error: "Destination unit not recognized" };
  }

  // Preserve pressure reference and physical dimensions.
  if (source.group !== target.group) {
    const groups = [source.group, target.group];

    if (groups.includes("gauge") || groups.includes("absolute")) {
      return {
        error: "Pressure references must match",
      };
    }

    if (groups.some((g) => ["flow", "normalflow", "standardflow", "metricstandard"].includes(g))) {
      return {
        error: "Different flow reference conditions or dimensions",
      };
    }

    return { error: "Incompatible units" };
  }

  const base = value * source.factor + source.offset;
  const converted = (base - target.offset) / target.factor;

  if (!Number.isFinite(converted)) {
    return { error: "Result is outside numerical range" };
  }

  const result = `${formatNumber(converted)} ${target.label}`;

  return {
    source,
    target,
    value,
    converted,
    result,
    error: null,
  };
}

export default function Command() {
  const [input, setInput] = useState("");
  const calc = calculate(input);

  return (
    <List
      searchBarPlaceholder="13 bar, 1 kg/cm2 to psi..."
      onSearchTextChange={setInput}
      filtering={false}
      isShowingDetail={!!calc.result}
      throttle={false}
    >
      {calc.result && calc.source && calc.target ? (
        <List.Item
          title={calc.result}
          subtitle={input}
          detail={
            <List.Item.Detail
              markdown={`
# ${calc.result}

---

## ${formatNumber(calc.value)} ${calc.source.label}

↓ Converts to

# ${calc.result}

---

Engineering Calculator
              `}
            />
          }
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Result" content={calc.result} />
              <Action.CopyToClipboard title="Copy Numerical Value" content={String(calc.converted)} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          title={input ? calc.error || "Invalid Input" : "Engineering Calculator"}
          description="Try 13 bar, 1 kg/cm2 to psi, 250 F to K or 357 L/s to GPM"
        />
      )}
    </List>
  );
}
