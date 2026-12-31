import { withToolOrg } from "../lib/ai-tools";
import { getUserLoginHistory, isSalesforceId, searchUsers } from "../lib/sfdx";

type Input = {
  /** The user's ID, username, email or name. An ID from find-users is the most exact. */
  user: string;
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

/**
 * A user's last 20 login attempts: time, status (such as "Success" or "Invalid Password"), login type, source IP,
 * browser and platform. Use it for "why can't X log in?" or "when did X last log in?".
 */
export default async function tool(input: Input) {
  return withToolOrg(input.org, async (org) => {
    const wanted = input.user.trim();
    let userId = isSalesforceId(wanted) && wanted.startsWith("005") ? wanted : undefined;
    let userName: string | undefined;
    if (!userId) {
      const matches = await searchUsers(wanted, org.target);
      if (matches.length === 0) throw new Error(`No user matches "${wanted}".`);
      const exact = matches.find((u) =>
        [u.Username, u.Email, u.Name].some((v) => v?.toLowerCase() === wanted.toLowerCase()),
      );
      if (!exact && matches.length > 1) {
        return {
          ambiguous: true,
          message: `Several users match "${wanted}". Ask which one, or call again with an ID.`,
          candidates: matches.slice(0, 10).map((u) => ({ id: u.Id, name: u.Name, username: u.Username })),
        };
      }
      const user = exact ?? matches[0];
      userId = user.Id;
      userName = user.Name;
    }
    const logins = await getUserLoginHistory(userId, org.target);
    // Not `userId`: that's the signed-in user in every tool's answer.
    return {
      loginUserId: userId,
      userName,
      logins: logins.map((l) => ({
        time: l.LoginTime,
        status: l.Status,
        loginType: l.LoginType,
        sourceIp: l.SourceIp,
        browser: l.Browser,
        platform: l.Platform,
      })),
    };
  });
}
