# Mac Timeline for Raycast

What changed on this Mac since it last worked? **Show Mac Timeline** lists installations, macOS updates, security data updates, configuration profile changes and restarts, newest first.

Everything is read locally, without admin rights, network access or a background process. On many Macs only administrators can read the profile log and the restart log, though. For an account that cannot read them, earlier profile installations and removals are missing (see [Configuration profiles](#configuration-profiles)), and of the restarts only the last start of the Mac is shown.

## Using it

- Pick a time range in the dropdown: today, since yesterday, the last 7 days (default) or the last 30.
- Filter to software, system, security, profile or bookmarked events from the action panel. Every filter, including bookmarked, stays within the selected time range. Bookmarks are stored locally.
- Search by name, package ID or the installing process, and profiles also by profile ID, organization and install source.
- **Reset Filters** (⌘⇧R) clears the search text and the category filter and returns to the last 7 days.
- **Show History** lists the records of the same package within the selected time range. It is offered only when there are at least two.
- **Copy Summary** gives one line for a support ticket.

## Sources and their limits

| Source | What it shows | What it cannot show |
| --- | --- | --- |
| `/Library/Receipts/InstallHistory.plist` | Installer packages, macOS updates, security data | Apps copied by hand, removals |
| `/var/log/install.log` and `install.log.*.gz` | Versions the install history lacks | Installations older than the logs that are left |
| `last reboot` | When the Mac started | Why it restarted, or anything older than the log. On most Macs only administrators can read it. |
| `sysctl kern.boottime` | The last start, when the restart log cannot be read | Anything earlier, or why the Mac started |
| `/Library/Logs/MCXTools.log` | Profile installations and removals | Contents. No year or time zone. The file may be missing. On many Macs only administrators can read it. |
| `system_profiler` | Installed profiles with exact installation date and settings | Today's state only. It can come back empty shortly after a restart. |

### Missing versions

Many records in the install history have no version. For those with package IDs, the version is looked up in `install.log` (files changed in the last 60 days, read only when a version is missing). A logged installation belongs to a record if it has exactly the same set of package IDs and was finished within 2 seconds of it. The version is then

- the package version, if all packages of the installation have the same one, or
- if none has a real version (empty or zeros only), the one version number in the installer file name. A name with two different numbers, such as a binary delta, gives none.

Otherwise, or if several matching installations disagree, the version stays unknown. A version from the install history is never replaced. The details show where a version comes from. One taken from the installer may differ from what the app itself shows. A log file that cannot be read is reported under **Source Problems** as **Install Log**.

The version of the app installed today is never used in place of a missing one.

### Comparing records

Software records are compared if

- each has exactly one package ID and it is the same one, or
- both have the same set of several package IDs **and** the same recorded name. A version at the very end of the name is ignored, so "Command Line Tools for Xcode 27.2" matches "… 27.3".

A shared name alone or a partial overlap of IDs is never enough, and a record with several IDs and no name is not compared. macOS updates and records without an ID are not compared either; security data is compared only through a single ID. **Show History** is limited to records with a single package ID.

The label of a software record says only what the log proves:

| Label | Meaning |
| --- | --- |
| Installation Recorded | No comparable earlier record. It may still not be the first installation. |
| Updated / Downgraded | Both versions are dotted numbers and the new one is higher / lower (1.10 is higher than 1.9), or they differ only in a numeric suffix after a hyphen (`6.3.3-1199` is higher than `6.3.3-1016`). |
| Version Changed | The versions differ, but their order is unclear (such as `1.0b1` and `1.0`). |
| Same Version | Both records have exactly the same version. |
| Install or Update | There is an earlier record, but a version is missing, so what changed is unknown. |

A previous version is the one last recorded at an earlier time, not necessarily the one installed just before. It may be older than the selected time range. If the records of that earlier time disagree on the version, or only some have one, no version comparison is shown.

Security data is recognized by name (XProtect, MRT, Gatekeeper, security updates and responses). Other configuration data is listed as software.

Restarts whose local time does not exist, or occurs twice because the clock was set back, are not shown; they are counted under **Source Problems**, as are other unreadable entries.

If the restart log lists nothing for your account, only the last start of the Mac is shown, with **Boot Time** as its source, and **Notes** says that earlier restarts are missing. A bookmark on it also applies to that restart in the restart log.

### Configuration profiles

Profile history comes from the log, which has been compared with the installed profiles: their exact installation dates show which time zone the log was written in. Without such a date nearby, the current time zone is assumed. The year follows from the date of the file. Only profiles of the computer and of your own user are shown.

Without read access to the log, the profiles installed now are still shown, each with the date of its last installation. Earlier installations and removals are missing, which is listed under **Notes**, not as a problem. With the comparison turned on (see below), changes and removals are noticed from then on. The extension never asks for admin rights and keeps no copy of the log, so its entries appear only while your account can read it. If the report of installed profiles fails too, only what the comparison recorded is left.

| Label | Meaning |
| --- | --- |
| Profile Installed | No earlier installation on record since the last recorded removal. Without the log there may have been one. |
| Profile Reinstalled or Updated | Installed before, and no comparison is available |
| Profile Updated | Another UUID, or the comparison shows changed settings |
| Profile Reinstalled | Same UUID, compared without a difference |
| Profile Removed | Removed |

**Show History** lists the entries of a profile within the selected time range.

A bookmark on a profile entry is found with and without the log, with these limits:

- The log and the report may date an installation a few seconds apart. A bookmark is matched across up to 3 seconds, and goes to neither of two installations that are equally close.
- Without the log, two installations of a profile a few seconds apart cannot be told apart, so the installation still there may show the bookmark of the earlier one.
- Earlier versions gave entries of the computer and of the user logged in the same second one shared ID. A bookmark that has nothing but this ID is no longer shown.

#### Comparing settings

Which setting changed is only known if you turn the comparison on, with **Compare Profile Settings** or the command **Record Profile Changes**. From then on the state is compared whenever you open the timeline. The command also does it every hour, but Raycast starts that only after you have run **Record Profile Changes** once (the message after turning the comparison on offers **Start Hourly Check**) or enabled its background refresh in the extension preferences. **Delete Stored Profile Data** removes the stored data and turns it off; a report being read at that moment is not recorded.

#### What is stored

Nothing while the comparison is off. While it is on, one entry in Raycast's encrypted local storage holds, for the last report and for each recorded change:

| Stored readably | Stored only as a salted hash | Not stored |
| --- | --- | --- |
| Scope, profile name, profile ID, UUID (also the previous one), organization, install source and date, payload types, report times, and whether a setting was added, removed or changed | Every setting value, including numbers such as `0` and `1`, payload identifiers, and every setting name the extension does not know | Readable setting values, before or after a change |

Only a fixed list of names that Apple defines, such as `minLength` or `askForPassword`, is stored and shown readably. All others appear as "hidden name 1", "hidden name 2" and so on, numbered within one entry. The timeline therefore shows that a setting changed, but not how. The salt is stored with the hashes: they keep values from being read, but someone who can open the stored data could try guesses, which for short values such as numbers is easy.

Data of an earlier version, which kept plain numbers and all setting names readable, is rewritten on first use. Recorded states and changes are kept. Copies made before, such as backups, are not affected.

Changes and states older than 30 days are deleted the next time the comparison runs. Until then, and while nothing runs, they stay stored. Deleting the data keeps your bookmarks, which are stored separately as hashed event IDs, and leaves a random marker without any profile data, so that a run begun before the deletion does not record again. While the data is written, a lock folder without content exists in the extension's support folder; one left behind by a crash is taken over after 10 seconds.

If all profiles of the computer or of the user suddenly disappear from the report, it is treated as failed and reported under **Source Problems**, so that no false removals appear. That also holds if they really were all removed; the log still shows those removals, if your account can read it. If any profile of the computer or of the user cannot be read, none of that scope is recorded, its last recorded state is kept, and this is reported. A profile that was given a new UUID and removed again between two reports is listed as removed twice, once from the log and once from the comparison.
