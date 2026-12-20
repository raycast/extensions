import { withToolOrg } from "../lib/ai-tools";
import { searchUsers } from "../lib/sfdx";

type Input = {
  /** Part of a name, email or username. Leave empty to list recently active users and recently deactivated ones. */
  searchTerm?: string;
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

/**
 * Find Salesforce users by name, email or username, with profile, role, whether they're active or frozen, and
 * their last login. Returns user IDs for get-login-history.
 */
export default async function tool(input: Input = {}) {
  return withToolOrg(input.org, async (org) => {
    const users = await searchUsers(input.searchTerm?.trim() ?? "", org.target);
    return {
      users: users.map((u) => ({
        id: u.Id,
        name: u.Name,
        username: u.Username,
        email: u.Email,
        profile: u.Profile?.Name,
        role: u.UserRole?.Name,
        isActive: u.IsActive,
        isFrozen: u.IsFrozen || undefined,
        userType: u.UserType,
        lastLogin: u.LastLoginDate ?? "never",
      })),
    };
  });
}
