import { call } from "../bearing";

/** Today's one thing, the last weekly review (wins, improvements, top priorities) and the last life check scores. */
export default () => call("get_rituals");
