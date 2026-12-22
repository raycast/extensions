# HideMyEmail Changelog

## [Fix iCloud sign-in] - {PR_MERGE_DATE}

- Fixed an iCloud sign-in failure that returned HTTP 503.
- Retry the first sign-in step once if Apple returns error `-900007`.

## [Fix stuck loading toast on email creation] - 2026-12-11

- Hide the "Adding email..." toast after creating a new Hide My Email address and await copying it to the clipboard before showing the HUD

## [Fix iCloud sign-in] - 2026-11-21

- Fixed two-factor sign-in: a correct code answered with HTTP 409 is no longer rejected
- Sign-in failures now show Apple's actual reason instead of "Failed Login (503)"

## [Update] - 2026-09-22

- Added informative error message when user needs to update iCloud terms otherwise session can't be established
- Dependency version update
- Fixed some bugs


## [Windows Support] - 2026-09-02

- Added support for Raycast on Windows and update shortcuts

## [Update] - 2026-03-17

- Updated response message upon failed login

## [Update] - 2025-02-28

- Added option to configure what happens on copying email from address list

## [Update] - 2025-02-11

- Made it possible to search items in list-emails command by email address or note

## [Update] - 2025-02-10

- Added fallback to old iCloud login method since new authentication does not work for all users ([#16368](https://github.com/raycast/extensions/issues/16368), [#16451](https://github.com/raycast/extensions/issues/16451))
- Increased timeout time
- Added logout action
- Changed focus login form to password field to allow easy Passwords access

## [Update] - 2025-01-10

- Improved user experience through caching and optimistic updates
- Increased timeout limit for network requests to reduce failed requests
- Added icons for some actions
- Handled situation where session expires while using the extension
- Added more information in metadata section

## [Update] - 2024-12-20

- Fixed typo
- Changed default setting email list order
- Updated README

## [Update] - 2024-12-20

- Supports Chinese Apple ID accounts.

## [Initial Version] - 2024-12-16
