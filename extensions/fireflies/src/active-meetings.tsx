import { ActiveMeetingsMenuBar } from "@/features/active-meetings/active-meetings-menubar";
import { withFirefliesAuth } from "@/shared/auth/oauth";

export default withFirefliesAuth(ActiveMeetingsMenuBar);
