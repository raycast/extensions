import "./cloud/webcrypto";
import { LaunchProps, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { initialTOTPState, TOTPModel } from "./cloud/model";
import { AccountActions } from "./components/AccountActions";
import { CodeList } from "./components/CodeList";
import { mapSecretsToJsonFormat } from "./helpers";

export default function Command({ launchContext }: LaunchProps) {
	const [state, setState] = useState(initialTOTPState);
	const model = useRef<TOTPModel | null>(null);
	const signedInNoticeShown = useRef(false);

	const { revalidate } = usePromise(async () => {
		if (model.current) {
			await model.current.refresh();
		} else {
			const current = new TOTPModel(setState);
			model.current = current;
			await current.start();
		}
	}, []);

	useEffect(() => {
		return () => {
			model.current?.dispose();
			model.current = null;
		};
	}, []);

	useEffect(() => {
		if (launchContext?.signedIn !== true || signedInNoticeShown.current) {
			return;
		}

		signedInNoticeShown.current = true;
		void showToast({ style: Toast.Style.Success, title: "Signed in" }).catch(() => undefined);
	}, [launchContext?.signedIn]);

	const accountActions = (
		<AccountActions
			state={state}
			onRefresh={async () => {
				await revalidate();
			}}
			onSignOut={(mode) => model.current?.signOut(mode)}
			onRemoveImportedEntries={() => model.current?.removeImportedEntries()}
		/>
	);

	const items = mapSecretsToJsonFormat(state.entries);

	return <CodeList items={items} state={state} managementActions={accountActions} />;
}
