# Endurance Hunters for Raycast

Run **Calculate Pace and Splits** with a distance in kilometres and elapsed time.
For example, enter `2.5` and `12:30` to see a pace of 5:00/km and elapsed times
of 5:00, 10:00 and 12:30. Use a decimal point or comma, up to four fractional
digits and a distance of 0.0001–1000 km. Enter time as minutes and seconds or
hours, minutes and seconds. Each split is calculated from the original duration
at constant speed and rounded to the nearest second.

The command runs locally. **Copy Pace and Splits** copies the Markdown table.
Only **Open Endurance Hunters Tools** launches the browser. It opens
[the tools page](https://endurance-hunters.ru/en/tools) without passing inputs
or results. The extension does not save workouts or access a diary.

## Локальная проверка

В команде **Calculate Pace and Splits** укажите километры и время. Для
полумарафона подойдут `21,0975` и `1:45:00`. В таблице показано время от
старта до каждого километра и финиша при равномерном темпе. Копирование и
открытие сайта доступны отдельно в меню действий. Значения остаются на
устройстве. При открытии сайта они не добавляются в ссылку.

## Development

Use Node.js 22.22.2 or newer in this directory.

```sh
npm ci
npm test
npm run check
```

Tests run the calculation suite, build the distribution into `dist/` with
the Raycast CLI and inspect the compiled command with a simulated Raycast API.
The checks cover TypeScript, ESLint and formatting. For a separate manual
check on a Mac with Raycast installed, run `npm run dev`, then try the example
above, invalid values and both actions.

## License

[MIT](LICENSE). This standalone extension and stopwatch icon are independent of the training diary.
