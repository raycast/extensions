import { Toast, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { ChildProcess, spawn } from "child_process";
import { unlink } from "fs/promises";
import { join } from "path";
import { useEffect, useRef, useState } from "react";
import { ErrorTypes } from "../types";
import {
  buildSoxCommand,
  checkSoxInstalled,
  ensureTempDirectory,
  generateAudioFilename,
  validateAudioFile,
} from "../utils/audio";

interface UseAudioRecorderReturn {
  isRecording: boolean;
  recordingDuration: number;
  recordingPath: string | null;
  error: string | null;
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<void>;
  cancelRecording: () => Promise<void>;
}

async function stopProcessAndWait(proc: ChildProcess, timeoutMs = 400): Promise<void> {
  if (proc.exitCode !== null || proc.killed) {
    return;
  }
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    proc.once("close", finish);
    proc.once("exit", finish);
    proc.kill("SIGINT");
  });
}

export function useAudioRecorder(): UseAudioRecorderReturn {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [recordingPath, setRecordingPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const activeAttemptIdRef = useRef(0);
  const recordingProcessRef = useRef<ChildProcess | null>(null);
  const inFlightRecordingPathRef = useRef<string | null>(null);
  const durationIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const startTimeRef = useRef<number>(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      activeAttemptIdRef.current += 1;

      const proc = recordingProcessRef.current;
      const orphanPath = inFlightRecordingPathRef.current;
      recordingProcessRef.current = null;
      inFlightRecordingPathRef.current = null;

      if (proc) {
        proc.kill("SIGINT");
      }
      if (durationIntervalRef.current) {
        clearInterval(durationIntervalRef.current);
        durationIntervalRef.current = null;
      }
      // Only unlink if an active recording was interrupted mid-capture on unmount; never delete completed WAV files
      if (proc && orphanPath) {
        unlink(orphanPath).catch(() => {
          // Best-effort cleanup of interrupted in-flight recording on unmount
        });
      }
    };
  }, []);

  const startRecording = async () => {
    if (recordingProcessRef.current) {
      recordingProcessRef.current.kill("SIGINT");
      recordingProcessRef.current = null;
    }
    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current);
      durationIntervalRef.current = null;
    }

    const attemptId = ++activeAttemptIdRef.current;
    const isCanceledOrUnmounted = () => !isMountedRef.current || activeAttemptIdRef.current !== attemptId;

    try {
      if (isCanceledOrUnmounted()) {
        return;
      }

      setError(null);
      setRecordingDuration(0);

      const soxPath = await checkSoxInstalled();
      if (isCanceledOrUnmounted()) {
        return;
      }
      if (!soxPath) {
        throw new Error(ErrorTypes.SOX_NOT_INSTALLED);
      }

      const tempDir = await ensureTempDirectory();
      if (isCanceledOrUnmounted()) {
        return;
      }

      const filename = generateAudioFilename();
      const outputPath = join(tempDir, filename);
      const commandArgs = buildSoxCommand(outputPath, soxPath);

      await showToast({
        style: Toast.Style.Success,
        title: "Recording started",
        message: "Speak into your microphone",
      });

      // Re-verify immediately before spawning SoX in case cancellation or unmount happened while awaiting setup/toast
      if (isCanceledOrUnmounted()) {
        return;
      }

      const proc = spawn(commandArgs[0], commandArgs.slice(1));

      if (isCanceledOrUnmounted()) {
        proc.kill("SIGINT");
        unlink(outputPath).catch(() => {
          // Ignore ENOENT
        });
        return;
      }

      recordingProcessRef.current = proc;

      proc.stderr?.on("data", (data) => {
        console.log("Sox stderr:", data.toString());
      });

      proc.on("error", (procError) => {
        console.error("Recording error:", procError);
        if (!isMountedRef.current || activeAttemptIdRef.current !== attemptId) {
          return;
        }
        setError(ErrorTypes.RECORDING_FAILED);
        inFlightRecordingPathRef.current = null;
        setRecordingPath(null);
        setIsRecording(false);
      });

      inFlightRecordingPathRef.current = outputPath;
      setRecordingPath(outputPath);
      setIsRecording(true);
      startTimeRef.current = Date.now();

      durationIntervalRef.current = setInterval(() => {
        if (!isMountedRef.current || activeAttemptIdRef.current !== attemptId) {
          return;
        }
        const elapsed = (Date.now() - startTimeRef.current) / 1000;
        setRecordingDuration(Math.floor(elapsed));
      }, 1000);
    } catch (err) {
      if (isCanceledOrUnmounted()) {
        return;
      }
      const errorMessage = err instanceof Error ? err.message : ErrorTypes.RECORDING_FAILED;
      setError(errorMessage);
      throw err instanceof Error ? err : new Error(errorMessage);
    }
  };

  const stopRecording = async () => {
    const proc = recordingProcessRef.current;
    if (!proc || !isRecording) {
      return;
    }

    const stopAttemptId = ++activeAttemptIdRef.current;

    try {
      recordingProcessRef.current = null;

      if (durationIntervalRef.current) {
        clearInterval(durationIntervalRef.current);
        durationIntervalRef.current = null;
      }

      await stopProcessAndWait(proc, 500);
      if (!isMountedRef.current || activeAttemptIdRef.current !== stopAttemptId) {
        return;
      }

      await showToast({
        style: Toast.Style.Success,
        title: "Recording stopped",
        message: "Processing audio...",
      });

      await new Promise((resolve) => setTimeout(resolve, 150));
      if (!isMountedRef.current || activeAttemptIdRef.current !== stopAttemptId) {
        return;
      }

      const targetPath = inFlightRecordingPathRef.current;
      if (targetPath) {
        const validation = await validateAudioFile(targetPath);
        if (!validation.isValid) {
          throw new Error(validation.error || ErrorTypes.AUDIO_INVALID);
        }
      }

      // Mark recording as finalized so unmount cleanup preserves the completed WAV file for Recording History
      inFlightRecordingPathRef.current = null;

      if (isMountedRef.current && activeAttemptIdRef.current === stopAttemptId) {
        setIsRecording(false);
      }
    } catch (err) {
      if (!isMountedRef.current || activeAttemptIdRef.current !== stopAttemptId) {
        return;
      }
      const errorMessage = err instanceof Error ? err.message : "Failed to stop recording";
      inFlightRecordingPathRef.current = null;
      setRecordingPath(null);
      setIsRecording(false);
      setError(errorMessage);
      await showFailureToast(err, { title: "Recording error" });
    }
  };

  const cancelRecording = async () => {
    // Increment attempt counter synchronously first so any in-flight startRecording aborts before spawning SoX
    activeAttemptIdRef.current += 1;

    const proc = recordingProcessRef.current;
    const pathToDelete = inFlightRecordingPathRef.current;

    recordingProcessRef.current = null;
    inFlightRecordingPathRef.current = null;

    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current);
      durationIntervalRef.current = null;
    }

    if (isMountedRef.current) {
      setRecordingPath(null);
      setIsRecording(false);
    }

    if (proc) {
      await stopProcessAndWait(proc, 400);
    }

    if (pathToDelete) {
      try {
        await unlink(pathToDelete);
      } catch {
        // Ignore ENOENT if cancelled before Sox wrote the output file
      }
    }
  };

  return {
    isRecording,
    recordingDuration,
    recordingPath,
    error,
    startRecording,
    stopRecording,
    cancelRecording,
  };
}
