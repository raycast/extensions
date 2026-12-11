import { LocalStorage } from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { ConfiguredProfile, isAccount } from "../accounts";
import { Account, Platform } from "../platforms/platform";

enum SelectionStatus {
  Loading,
  Ready,
}

type Selection = { status: SelectionStatus.Loading } | { status: SelectionStatus.Ready; key?: string };

export function useFeaturedProfile(profiles: ConfiguredProfile[], requested?: Platform) {
  const { platform, choices } = useMemo(() => {
    const accounts = profiles.filter(isAccount);
    const platform = requested ?? accounts[0]?.platform;
    return { platform, choices: accounts.filter((account) => account.platform === platform) };
  }, [profiles, requested]);
  const savedSelection = choices.length > 1 ? `featured-account:${platform}` : undefined;
  const [selection, setSelection] = useState<Selection>(
    savedSelection ? { status: SelectionStatus.Loading } : { status: SelectionStatus.Ready },
  );
  const writes = useRef(Promise.resolve());

  useEffect(() => {
    if (!savedSelection) {
      return;
    }

    let mounted = true;
    LocalStorage.getItem<string>(savedSelection)
      .catch(() => undefined)
      .then((key) => {
        if (mounted) {
          setSelection({ status: SelectionStatus.Ready, key });
        }
      });

    return () => {
      mounted = false;
    };
  }, [savedSelection]);

  async function choose(account: Account) {
    if (!savedSelection) {
      return;
    }

    const save = writes.current.then(async () => {
      await LocalStorage.setItem(savedSelection, account.key);
      setSelection({ status: SelectionStatus.Ready, key: account.key });
    });
    writes.current = save.catch(() => undefined);
    await save;
  }

  return {
    platform,
    choices,
    selected:
      selection.status === SelectionStatus.Ready
        ? (choices.find(({ key }) => key === selection.key) ?? choices[0])
        : undefined,
    isLoading: selection.status === SelectionStatus.Loading,
    choose,
  };
}
