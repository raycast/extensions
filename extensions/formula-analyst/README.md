# Formula Analyst

Answers from the [Formula Analyst](https://github.com/OhKazakh/formula-analyst) models, in Raycast. Every answer comes with the model's measured error, so you can see how far to trust it.

## Commands

- **Race Prediction**: the predicted finishing order of a race, charted against the result, and a scorecard of the winners the model called that season. Predictions are made after qualifying.
- **Title Chances**: each contender's chance of the drivers' title, from 10,000 simulated ends of the season, and what they still need.
- **Tire Loss**: the seconds each compound loses to wear over 10, 20 or 30 laps of a race.
- **Strategy Check**: a driver's real tire strategy against the model's quickest one-stop and two-stop plans.
- **Next Race Prediction**: the next race and its predicted winner in the menu bar (macOS only).

## Where the Data Comes From

Timing data comes from [OpenF1](https://openf1.org), by way of Formula Analyst, which trains its models on it and publishes their answers as static JSON files. The extension only downloads those files. It needs no account and collects nothing.

The **Data URL** preference lets you point it at your own copy of the files, made with `python -m scripts.export_api` in the Formula Analyst repository.

## Good to Know

- Tire models start in 2019, so earlier seasons have no Tire Loss or Strategy Check.
- Strategy gaps leave out traffic and safety cars. Treat a few seconds as a tie.

This is an unofficial fan project. It is not affiliated with Formula 1, the FIA or any team.
