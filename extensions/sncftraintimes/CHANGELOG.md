# SncfTrainTimes Changelog

## [Redesign and menu bar] - {PR_MERGE_DATE}

- Follow specific trains and see the next one in a new "Followed Trains" menu bar command
- Home screen with followed trains and the next departure of each journey
- Trains screen redesign: status per train, departure hour picker, route timeline, line, train number, delay cause and CO₂
- Cancelled trains stay visible in red
- Add the return journey of a journey in one shortcut, and come back to the list after adding a journey
- Clear screens for an invalid API key and for outdated journeys
- SNCF changed its station IDs on 24/11/2026: re-add journeys saved before 24/11/2026
- Upgrade to Raycast API 2.x

## [Initial Version] - 2023-05-23

- Initial version of the project
  - Add Command to add journeys
  - List Command to list journeys
    - Get 5 next trains for each journey
      - Get details for each train (departure time, arrival time, delay, etc.)


