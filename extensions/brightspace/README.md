# Brightspace

Search Brightspace courses and browse assignment due dates on your Mac.

## Set up access

1. Ask your institution to approve a [Brightspace OAuth authorization-code application](https://docs.valence.desire2learn.com/basic/oauth2.html) for your account with the `enrollment:own_enrollment:read` and `dropbox:folders:read` scopes and refresh tokens enabled.
2. Configure the application with the [Raycast PKCE proxy](https://developers.raycast.com/api-reference/oauth#prerequisites). Save your school’s HTTPS site origin, approved client ID, and generated proxy URLs in extension preferences. Keep the token and refresh proxy URLs private.
3. Run **Connect Brightspace**, sign in through your institution, and confirm that your courses load.

The **OAuth Access Token** connection option accepts a user-authorized, read-only access token for testing. The token is saved in a password preference. Use the API versions supported by your institution.

## Commands

- **Search Courses** finds active and inactive courses, with a course detail action to browse assignments.
- **Browse Assignments** shows visible assignments across active courses. Filter by upcoming due date, past due date, or no due date.
- **Connect Brightspace** signs in and checks access to active courses.

The extension shows course-level assignment dates. Check Brightspace for quizzes, individual deadline extensions, and submission status.
