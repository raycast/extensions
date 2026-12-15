import { environment, LaunchType, OAuth } from "@raycast/api";
import { OAuthService } from "@raycast/utils";
import { createSession } from "./session";

// WakaTime requires a client secret for code exchange. Raycast's PKCE proxy handles it.
const client = new OAuth.PKCEClient({
  providerId: "wakatime",
  providerName: "WakaTime",
  providerIcon: "icon.png",
  redirectMethod: OAuth.RedirectMethod.Web,
  description: "Connect WakaTime to view your profile, coding activity, projects, and leaderboards.",
  revocationEndpoint:
    "https://oauth.raycast.com/v1/revoke/2.wOw_mRPfPRYBEwfsWswt26WM1OeoXD5qGupBQ7ErRZx9yo256R2kK9CWEc9eqqhxLAZtqSbmm2XrSH1eMrTgU-_2gl_hvvIxgCSazSqrmZR_yyPALzraKw8aZO4F4ZXg2p_B0McegEITXWDK7mUWRSKbW-Bu8BLUtINJomqF5eu8oBfnGFzjFJluZlBwDKMdKbWZtQwHQPd-U0u6hFXA6Lhxpyh7OlOT_MhLj0jnhNq-HYXgPxDkrLI",
});

export const service = new OAuthService({
  client,
  clientId: "Wiwg4AVQDq1KXDLvK98MnkSf",
  authorizeUrl:
    "https://oauth.raycast.com/v1/authorize/2.a4hMLngF5nxnKLXamGe-ySFm8VLx3X0EiRzgH4el94Lk6ieFwOyq1OEaWLLZ8tAdNQPhZoOANGfixJpJ86LSwt5bTSxS7Pt6dFENAvE8sA1FEsMXUJ2R9CY2HIY8pmsOQyVfTqu-fvZSsOLsRMFCoRSqJ7pGt7Llxc4o6KLkO5bl2DdlratJuShbS7VW3WyWJEDiVeqRW5aUV38Ok5vLKcSsKjUW8_4",
  tokenUrl:
    "https://oauth.raycast.com/v1/token/2.LX-trQGnd-kJC4WE_ced1zSot_O10TOWmD5Z7U3maWBfibKeWDBBOwPA3HSy9DpFjWg6iXdqCYFPqcDCLnJdsfHjAaL4yzMSnJPaAK_973auZprN5cR2V4Apa1bwz9lTk2KS6nbxNiyyujCYG0PMMV_JnU1ELUeAid5JggMLZyikpxt39_Bl4GJSclspoISLShLIiOcN_snKFU6iwl4D0CaOgQ",
  refreshTokenUrl:
    "https://oauth.raycast.com/v1/refresh-token/2.l8b0yn3usvytwbxofH5hsYHUIjfwr5Lj5L11m2pRTzl-VCgeIbyp6QEYQMi-a3KjoBbZbSz0AdWc88MoFFZiiuGexegsPoBdpuSI4XK2MoXP3u0SyNVf7vKx4V_mGe26jAwzXI6SjubTTMqXe2DICg2Hi2ORAkXeZ20B9E6hc_mJGOTm1gEei7cJYsrtI2V9g98gVVL5moBnxf2xpOAe1iW9QQ",
  scope: "read_summaries read_stats.projects read_private_leaderboards email",
});

export const session = createSession(service, environment.launchType === LaunchType.Background);
