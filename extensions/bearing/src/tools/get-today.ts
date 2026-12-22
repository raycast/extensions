import { call } from "../bearing";

/** Today in Bearing: the focus session running now, the schedule (time blocks and calendar events) and open tasks due today or overdue. */
export default () => call("get_today");
