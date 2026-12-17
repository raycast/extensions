# Delta Changelog

## [Delta 0.33 Support] - {PR_MERGE_DATE}

- Fix Ask Delta, Ask About Thread and Ask Past Threads, which stopped working after Delta renamed the command behind them
- List the most recently active threads first instead of the most recently created, and show each thread's projects
- Find threads by project name in Search Threads
- Search the messages too when Ask Delta or Ask Past Threads finds no thread by title, summary or project
- Answer @delta questions about a period, like "this week", from the threads active in it rather than only those created in it

## [Initial Version] - 2026-11-18

- Add Search Threads to find Delta threads and open, share, invite people to, fork, archive or delete them
- Add Ask Delta in Search Threads to answer a question from the threads that best match it, in English or Russian
- Add Ask About Thread to ask about a single thread, with quick questions
- Add Ask Follow-Up and Create Thread from Answer on answers
- Add Create Thread to start a Delta thread with a draft prompt
- Add Open with Delta to open the selected Finder items in Delta
- Add Ask Past Threads to ask about your Delta threads from Raycast's root search or as a fallback command
- Add an Answer Model choice, asked on the first question and listing the models used in your recent threads
- Add Default Filter and Default Visibility preferences
- Show an Update row in Search Threads when a newer Delta is available
- Add Raycast AI tools to find, read, create and archive Delta threads with @delta
