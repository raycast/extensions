import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { randomInt, randomUUID } from "node:crypto";
import { useEffect, useRef, useState } from "react";

import {
  ApiError,
  describeActionError,
  getCoinBalance,
  type RewardRecord,
  type RewardPayload,
  sendReward,
} from "../lib/api";
import {
  DAILY_APP_SPEND_LIMIT,
  DAILY_USER_SPEND_LIMIT,
  MAX_REWARD,
  MIN_REWARD,
} from "../lib/rewards";
import { UI } from "../lib/strings";

export type RewardTarget =
  | { type: "post"; id: string; label: string }
  | { type: "comment"; id: string; label: string; content?: string };

interface RewardFormProps {
  target: RewardTarget;
  path?: string;
  isSelf?: boolean;
  existingReward?: RewardRecord;
  onRewarded?: (record: RewardRecord | null) => void | Promise<void>;
  popCount?: number;
}

interface RewardFormValues {
  amount: string;
}

const pendingIdempotencyKeys = new Map<string, string>();
const MAX_TARGET_LABEL_LENGTH = 36;

function createIdempotencyKey(): string {
  return randomUUID().replace(/-/g, "");
}

function pickRandomRewardAmount(): number {
  return randomInt(MIN_REWARD, MAX_REWARD + 1);
}

function truncateTargetLabel(label: string): string {
  const normalized = label.replace(/\s+/g, " ").trim();
  const characters = Array.from(normalized);
  if (characters.length <= MAX_TARGET_LABEL_LENGTH) return normalized;
  return `${characters.slice(0, MAX_TARGET_LABEL_LENGTH - 1).join("")}…`;
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function sendRewardWithRetry(
  payload: RewardPayload,
  idempotencyKey: string,
): Promise<RewardRecord | null> {
  try {
    return await sendReward(payload, idempotencyKey);
  } catch (error) {
    if (error instanceof ApiError && error.code === "idempotency_in_progress") {
      await wait(1_000);
      return sendReward(payload, idempotencyKey);
    }
    throw error;
  }
}

export function RewardForm({
  target,
  path,
  isSelf = false,
  existingReward,
  onRewarded,
  popCount = 1,
}: RewardFormProps) {
  const { pop } = useNavigation();
  const [amount, setAmount] = useState("");
  const [amountError, setAmountError] = useState<string>();
  const [isRandomAmount, setIsRandomAmount] = useState(false);
  const [balance, setBalance] = useState<number>();
  const [balanceError, setBalanceError] = useState<string>();
  const [balanceReloadKey, setBalanceReloadKey] = useState(0);
  const [isBalanceLoading, setIsBalanceLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const actionLock = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setIsBalanceLoading(true);
    setBalanceError(undefined);

    getCoinBalance(controller.signal)
      .then((coins) => {
        if (!controller.signal.aborted) setBalance(coins);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setBalance(undefined);
        setBalanceError(describeActionError(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsBalanceLoading(false);
      });

    return () => controller.abort();
  }, [balanceReloadKey]);

  const handleAmountChange = (value: string) => {
    setAmount(value);
    setAmountError(undefined);
  };

  const handleRandomAmountChange = (checked: boolean) => {
    setIsRandomAmount(checked);
    setAmountError(undefined);
  };

  const handleSubmit = async (values: RewardFormValues): Promise<boolean> => {
    if (actionLock.current) return false;
    if (isSelf) {
      await showToast({
        style: Toast.Style.Failure,
        title: UI.rewards.cannotRewardSelf,
      });
      return false;
    }
    if (existingReward) {
      await showToast({
        style: Toast.Style.Failure,
        title: UI.rewards.alreadyRewarded,
      });
      return false;
    }

    let rewardAmount: number;
    if (isRandomAmount) {
      rewardAmount = pickRandomRewardAmount();
    } else {
      const rawAmount = String(values.amount ?? "").trim();
      if (!/^\d+$/.test(rawAmount)) {
        setAmountError(UI.rewards.integerError(MIN_REWARD, MAX_REWARD));
        return false;
      }

      rewardAmount = Number(rawAmount);
      if (rewardAmount < MIN_REWARD || rewardAmount > MAX_REWARD) {
        setAmountError(UI.rewards.rangeError(MIN_REWARD, MAX_REWARD));
        return false;
      }
    }

    if (balance === undefined) {
      await showToast({
        style: Toast.Style.Failure,
        title: UI.rewards.balanceUnavailableTitle,
        message: UI.rewards.balanceUnavailableMessage,
      });
      return false;
    }

    if (rewardAmount > balance) {
      await showToast({
        style: Toast.Style.Failure,
        title: UI.rewards.insufficientBalanceTitle,
        message: UI.rewards.insufficientBalanceMessage(balance),
      });
      return false;
    }

    actionLock.current = true;
    try {
      if (!isRandomAmount) {
        const confirmed = await confirmAlert({
          title: UI.rewards.confirmTitle,
          message: UI.rewards.confirmMessage(target.label, rewardAmount),
          primaryAction: {
            title: UI.rewards.confirmAction(rewardAmount),
            style: Alert.ActionStyle.Destructive,
          },
          dismissAction: {
            title: UI.rewards.cancel,
            style: Alert.ActionStyle.Cancel,
          },
        });
        if (!confirmed) return false;
      }

      setIsSubmitting(true);
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: UI.rewards.submitting,
        message: isRandomAmount ? undefined : UI.common.coins(rewardAmount),
      });

      const payload: RewardPayload =
        target.type === "post"
          ? {
              type: "post",
              amount: rewardAmount,
              post_id: target.id,
              ...(path ? { path } : {}),
            }
          : {
              type: "comment",
              amount: rewardAmount,
              comment_id: target.id,
              ...(path ? { path } : {}),
            };
      const fingerprint = `${target.type}:${target.id}:${rewardAmount}:${path ?? ""}`;
      const idempotencyKey =
        pendingIdempotencyKeys.get(fingerprint) ?? createIdempotencyKey();
      pendingIdempotencyKeys.set(fingerprint, idempotencyKey);

      let succeeded = false;
      try {
        const record = await sendRewardWithRetry(payload, idempotencyKey);
        pendingIdempotencyKeys.delete(fingerprint);
        void Promise.resolve()
          .then(() => onRewarded?.(record))
          .catch(() => undefined);
        succeeded = true;
        toast.style = Toast.Style.Success;
        toast.title = UI.rewards.success(rewardAmount);
        toast.message = undefined;
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.status >= 400 &&
          error.status < 500 &&
          error.code !== "idempotency_in_progress"
        ) {
          pendingIdempotencyKeys.delete(fingerprint);
        }
        toast.style = Toast.Style.Failure;
        toast.title = UI.rewards.failed;
        toast.message = describeActionError(error);
      }

      if (succeeded) {
        const viewsToPop = Math.max(1, popCount);
        for (let step = 0; step < viewsToPop; step++) {
          pop();
        }
      }
      return succeeded;
    } finally {
      actionLock.current = false;
      setIsSubmitting(false);
    }
  };

  const balanceText =
    balance !== undefined
      ? UI.common.coins(balance)
      : (balanceError ??
        (isBalanceLoading ? UI.rewards.loadingBalance : UI.common.unknown));
  const targetLabel = truncateTargetLabel(target.label);

  return (
    <Form
      isLoading={isBalanceLoading || isSubmitting}
      navigationTitle={UI.rewards.navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={UI.rewards.confirmButton}
            icon={Icon.Gift}
            onSubmit={handleSubmit}
          />
          <Action
            title={UI.rewards.refreshBalance}
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => setBalanceReloadKey((value) => value + 1)}
          />
        </ActionPanel>
      }
    >
      <Form.Description title={UI.rewards.targetLabel} text={targetLabel} />
      {target.type === "comment" && target.content ? (
        <Form.Description
          title={UI.rewards.commentContentLabel}
          text={target.content}
        />
      ) : null}
      <Form.Description title={UI.rewards.balanceLabel} text={balanceText} />
      <Form.Checkbox
        id="randomAmount"
        label={UI.rewards.randomAmountLabel}
        value={isRandomAmount}
        info={UI.rewards.randomAmountInfo(MIN_REWARD, MAX_REWARD)}
        onChange={handleRandomAmountChange}
      />
      {!isRandomAmount ? (
        <Form.TextField
          id="amount"
          title={UI.rewards.amountLabel}
          placeholder={UI.rewards.amountPlaceholder(MIN_REWARD, MAX_REWARD)}
          value={amount}
          error={amountError}
          info={UI.rewards.amountInfo}
          onChange={handleAmountChange}
        />
      ) : null}
      <Form.Description
        title={UI.rewards.limitsLabel}
        text={UI.rewards.limitsDescription(
          MIN_REWARD,
          MAX_REWARD,
          DAILY_USER_SPEND_LIMIT,
          DAILY_APP_SPEND_LIMIT,
        )}
      />
    </Form>
  );
}
