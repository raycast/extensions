import { SearchMeetingsView } from "@/features/search-meetings/search-meetings-view";
import { withFirefliesAuth } from "@/shared/auth/oauth";

export default withFirefliesAuth(SearchMeetingsView);
