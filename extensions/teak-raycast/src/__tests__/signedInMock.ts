import { seedTeakSignIn } from "./raycastApiMock";

/**
 * A Raycast session that is already signed in, so a command test reaches the
 * API without driving the browser sign-in: a fresh saved sign-in is used as
 * it is, without asking the network.
 */
export const mockSignedInTeak = (accessToken = "test-access-token") => {
  void seedTeakSignIn({ accessToken });
};
