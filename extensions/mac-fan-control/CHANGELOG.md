# Mac Fan Control Changelog

## [Menu Bar Temperature] - {PR_MERGE_DATE}

- The Fan Menu Bar can now show the hottest, CPU or GPU temperature instead of the fan speed, chosen with the new **Menu Bar Value** preference

## [In-App Setup] - 2026-12-02

- New **Set Up Fan Control** command: installs the helper and its passwordless write rule with
  one administrator prompt, so no terminal setup is needed
- Fan Status, Cool Until Below, Thermal Trigger, Set Fan Speed, Set Fans to Maximum, Set Fans to
  Automatic and the menu bar offer the setup action when the helper is missing

## [Thermal Trigger] - 2026-11-25

- New **Thermal Trigger** command: arm a hysteresis thermostat that spins the fans to a chosen
  speed at a trigger temperature and hands them back to firmware below a release temperature,
  with the sensor group (hottest die, CPU or GPU) configurable
- Fan Status and the menu bar show whether a trigger is armed or holding, and can cancel it
- The Fan Menu Bar keeps its speeds and temperatures up to date while the menu stays open

## [Initial Version] - 2026-11-17

- Show live fan speed, control mode and CPU/GPU temperature
- Force every fan to a percentage of its own hardware RPM range
- Cool Until Below: hold a speed until the hottest sensor drops below a temperature, then release the fans to firmware
- Apply maximum speed or hand all fans back to SMC firmware control in one keystroke
- Menu bar command with current RPM, temperatures, any active cooldown, and quick actions
