import {
  Action,
  ActionPanel,
  Clipboard,
  closeMainWindow,
  Form,
  Icon,
  List,
  open,
  PopToRootType,
  showToast,
  Toast,
} from "@raycast/api";
import React, { createContext, ReactNode, useContext, useEffect, useRef, useState } from "react";

import {
  authorizeWithApp,
  checkZsh,
  CommandLineMissingError,
  extractOpErrorMessage,
  getCliPath,
  getInitialSignInStatus,
  isWindows,
  signIn,
  useAccounts,
  ZSH_PATH,
  ZshMissingError,
} from "../utils";
import { AuthenticationRequired } from "./AuthenticationRequired";
import { Error as ErrorGuide } from "./Error";
import { Guide } from "./Guide";

interface AuthContextType {
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
  // Some commands render a Form rather than a List, so they can keep that shell while auth runs
  // instead of flashing an empty List first.
  loadingView?: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children, loadingView }) => {
  try {
    getCliPath();
  } catch {
    return <Guide />;
  }

  // The CLI check shells out to 1Password, which can take seconds. Run it after the first paint
  // so the list can show its loading state instead of a blank window while it answers.
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState<boolean>(true);
  const [zshMissing] = useState<boolean>(!checkZsh());
  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(false);
  const [accountSelected, setAccountSelected] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState("");
  const { data, error, isLoading } = useAccounts(!accountSelected);
  const raycastProtocol = `${process.env.RAYCAST_SCHEME ?? "raycast"}://`;
  const onSubmit = async (values: Form.Values) => {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Signing in...",
    });

    try {
      signIn(`--account ${values.account}`);
      setIsAuthenticated(true);
      setAccountSelected(true);

      toast.style = Toast.Style.Success;
      toast.title = "Signed in";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to sign in";
      if (error instanceof Error) {
        toast.message = error.message;
        toast.primaryAction = {
          onAction: async (toast) => {
            await Clipboard.copy((error as Error).message);
            toast.hide();
          },
          title: "Copy logs",
        };
      }
    }
  };
  const authenticate = async () => {
    setIsAuthenticating(true);
    if (!isWindows) {
      await closeMainWindow({ popToRootType: PopToRootType.Suspended });
    }
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Authenticating...",
    });

    try {
      if (!isWindows && !ZSH_PATH) {
        throw new ZshMissingError("Zsh Binary Path Missing!");
      }

      if (!getCliPath()) {
        throw new CommandLineMissingError("1Password CLI is missing! Please install it before use.");
      }

      // Windows already tried the app in the initial check.
      if (isWindows || !authorizeWithApp()) {
        signIn();
      }
      setIsAuthenticated(true);
      setAccountSelected(true);
      toast.style = Toast.Style.Success;
      toast.title = "Authenticated!";
      return;
    } catch (err) {
      if (!(err instanceof Error)) {
        toast.style = Toast.Style.Failure;
        toast.title = "Error Authenticating.";
        toast.message = String(err);
        return;
      }

      setErrorMessage(extractOpErrorMessage(err.message));

      if (err.message.includes("multiple accounts found")) return setAccountSelected(false);
      toast.style = Toast.Style.Failure;
      toast.title = "Error Authenticating.";
    } finally {
      setIsAuthenticating(false);
      await open(raycastProtocol); // Password prompt causes Raycast to close, so we reopen it here
    }
  };

  // Development mode runs mount effects twice. The ref keeps the CLI probe and the sign-in flow
  // from starting twice; the check's result is still applied on the second effect run.
  const sessionCheckStarted = useRef(false);
  useEffect(() => {
    if (!isCheckingAuth || sessionCheckStarted.current) return;
    sessionCheckStarted.current = true;

    (async () => {
      let authenticated = false;
      try {
        authenticated = await getInitialSignInStatus();
      } catch {
        // Treat an unexpected failure as signed out and let `authenticate` surface the details.
      }

      setIsAuthenticated(authenticated);
      // Keep the loading list up while `authenticate` takes over so the sign-in screen never flashes.
      if (!authenticated) setIsAuthenticating(true);
      setIsCheckingAuth(false);
    })();
  }, [isCheckingAuth]);

  const authenticationStarted = useRef(false);
  useEffect(() => {
    if (!isCheckingAuth && !isAuthenticated && !zshMissing && !authenticationStarted.current) {
      authenticationStarted.current = true;
      authenticate();
    }
  }, [isAuthenticated, isCheckingAuth, zshMissing]);

  if (!accountSelected) {
    return (
      <Form
        actions={
          <ActionPanel>
            <Action.SubmitForm icon={Icon.Key} onSubmit={onSubmit} title="Sign in" />
          </ActionPanel>
        }
        isLoading={isLoading}
      >
        <Form.Dropdown autoFocus id="account" title="Account">
          {(data && !error ? data : []).map((account) => (
            <Form.Dropdown.Item
              key={account.account_uuid}
              title={`${account.url} - ${account.email}`}
              value={account.account_uuid}
            />
          ))}
        </Form.Dropdown>
      </Form>
    );
  }

  if (zshMissing) return <ErrorGuide />;

  if (isCheckingAuth || isAuthenticating) return loadingView ?? <List isLoading />;

  if (!isAuthenticated) return <AuthenticationRequired errorMessage={errorMessage} onRetry={() => authenticate()} />;

  return <AuthContext.Provider value={{ isAuthenticated }}>{children}</AuthContext.Provider>;
};
export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }

  return context;
};
