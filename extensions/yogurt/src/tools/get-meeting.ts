import { api } from "../lib/meetings";
type Input = {
  /** Meeting ID returned by search or list meetings. */ id: string;
};
export default async function getMeeting(input: Input) {
  return api.meeting(input.id);
}
