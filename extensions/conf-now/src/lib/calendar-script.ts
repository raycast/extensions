// AppleScriptObjC source, run through runAppleScript (Raycast does not allow reading assets as scripts)
export const GET_CALENDAR_EVENTS_SCRIPT = `
-- Outputs a JSON array of today's calendar events (local time), fetched via
-- EventKit.
--
-- Arguments: optional calendar names to restrict the search to.
-- Output: [{"title", "startDate", "endDate", "isAllDay", "location", "notes", "url"}]
--         or {"error": "..."} when calendar access is not granted.

use AppleScript version "2.4"
use scripting additions
use framework "Foundation"
use framework "EventKit"

-- EKAuthorizationStatus values
property kNotDetermined : 0
property kAuthorized : 3 -- also EKAuthorizationStatusFullAccess on macOS 14+

on toJSON(theObject)
	set {theData, theError} to current application's NSJSONSerialization's dataWithJSONObject:theObject options:0 |error|:(reference)
	if theData is missing value then error (theError's localizedDescription() as text)
	return (current application's NSString's alloc()'s initWithData:theData encoding:(current application's NSUTF8StringEncoding)) as text
end toJSON

on errorJSON(message)
	return toJSON(current application's NSDictionary's dictionaryWithObject:message forKey:"error")
end errorJSON

on valueOrEmpty(theValue)
	if theValue is missing value then return ""
	return theValue
end valueOrEmpty

on run argv
	set listOfCalNames to {}
	if class of argv is list then set listOfCalNames to argv

	set theEKEventStore to current application's EKEventStore's alloc()'s init()

	-- Ask for calendar access if it has not been decided yet, then wait for
	-- the user to answer the system prompt
	set authStatus to (current application's EKEventStore's authorizationStatusForEntityType:0) as integer
	if authStatus is kNotDetermined then
		try
			-- macOS Sonoma and newer
			theEKEventStore's requestFullAccessToEventsWithCompletion:(missing value)
		on error
			-- macOS Ventura and older
			theEKEventStore's requestAccessToEntityType:0 completion:(missing value)
		end try
		repeat 300 times
			delay 0.2
			set authStatus to (current application's EKEventStore's authorizationStatusForEntityType:0) as integer
			if authStatus is not kNotDetermined then exit repeat
		end repeat
		-- A fresh store is required to see events after access was granted
		set theEKEventStore to current application's EKEventStore's alloc()'s init()
	end if
	if authStatus is not kAuthorized then
		return errorJSON("Calendar access is not granted. Allow Raycast in System Settings > Privacy & Security > Calendars.")
	end if

	set nowDate to current application's NSDate's |date|()
	set theCalendar to current application's NSCalendar's currentCalendar()
	set todaysDate to theCalendar's dateBySettingHour:0 minute:0 |second|:0 ofDate:nowDate options:0
	set tomorrowsDate to theCalendar's dateByAddingUnit:(current application's NSCalendarUnitDay) value:1 toDate:todaysDate options:0

	set theCalendars to theEKEventStore's calendarsForEntityType:0
	if (count of listOfCalNames) > 0 then
		set theNSPredicate to current application's NSPredicate's predicateWithFormat_("title IN %@", listOfCalNames)
		set calsToSearch to theCalendars's filteredArrayUsingPredicate:theNSPredicate
		if (count of calsToSearch) < 1 then return "[]"
	else
		set calsToSearch to theCalendars
	end if

	set thePred to theEKEventStore's predicateForEventsWithStartDate:todaysDate endDate:tomorrowsDate calendars:calsToSearch
	set theEvents to (theEKEventStore's eventsMatchingPredicate:thePred)
	set theEvents to theEvents's sortedArrayUsingSelector:"compareStartDateWithEvent:"

	-- Local time without offset; parsed as local time on the JS side
	set dateFormatter to current application's NSDateFormatter's alloc()'s init()
	dateFormatter's setLocale:(current application's NSLocale's localeWithLocaleIdentifier:"en_US_POSIX")
	dateFormatter's setDateFormat:"yyyy-MM-dd'T'HH:mm:ss"

	set eventObjects to current application's NSMutableArray's array()
	repeat with theEvent in theEvents
		set eventURL to theEvent's |URL|()
		if eventURL is missing value then
			set eventURLString to ""
		else
			set eventURLString to eventURL's absoluteString()
		end if
		set eventObject to current application's NSMutableDictionary's dictionary()
		(eventObject's setObject:(valueOrEmpty(theEvent's title())) forKey:"title")
		(eventObject's setObject:(dateFormatter's stringFromDate:(theEvent's startDate())) forKey:"startDate")
		(eventObject's setObject:(dateFormatter's stringFromDate:(theEvent's endDate())) forKey:"endDate")
		(eventObject's setObject:(theEvent's isAllDay()) forKey:"isAllDay")
		(eventObject's setObject:(valueOrEmpty(theEvent's location())) forKey:"location")
		(eventObject's setObject:(valueOrEmpty(theEvent's notes())) forKey:"notes")
		(eventObject's setObject:eventURLString forKey:"url")
		(eventObjects's addObject:eventObject)
	end repeat

	return toJSON(eventObjects)
end run
`;
