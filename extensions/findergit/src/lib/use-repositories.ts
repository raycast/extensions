import { useCallback, useEffect, useRef, useState } from "react";
import { isDeepStrictEqual } from "util";
import { asFailure, FinderGitFailure } from "./failure";
import { Reading, readRepositories } from "./findergit";

/** How often an open list asks again: FinderGit writes a change about a second after it. */
const AGAIN = 5000;

type State = { reading: Reading | null; failure: FinderGitFailure | null };

/**
 * The answer, with each repository that did not change as the object it already was, so that its row
 * is not drawn again; and the state itself when none did. While FinderGit follows them, `asOf` is no
 * news: it is shown only for a list that is not of now.
 */
function next(before: State, { reading, failure }: State, readAt: number): State {
  if (!reading) {
    const isSame = failure?.kind === before.failure?.kind && failure?.detail === before.failure?.detail;
    return isSame ? before : { reading: before.reading && { ...before.reading, readAt }, failure };
  }
  const known = new Map(before.reading?.repositories.map((repository) => [repository.path, repository]));
  const repositories = reading.repositories.map((repository) => {
    const old = known.get(repository.path);
    return isDeepStrictEqual(old, repository) ? old! : repository;
  });
  const isSame =
    !before.failure &&
    before.reading?.live === reading.live &&
    (reading.live || before.reading.asOf === reading.asOf) &&
    before.reading.repositories.length === repositories.length &&
    before.reading.repositories.every((repository, index) => repository === repositories[index]);
  return isSame ? before : { reading: { ...reading, repositories }, failure: null };
}

/**
 * The repositories, kept up to date while the view is open. Each question is one short process on
 * this Mac that reads one file. After a failure the last list stays beside it, for the view to say
 * that it is one.
 */
export function useRepositories() {
  const [state, setState] = useState<State>({ reading: null, failure: null });
  const [isLoading, setIsLoading] = useState(true);
  const lastAsked = useRef(0);
  /** An answer with nothing new changes no state, and is an answer all the same. */
  const lastRead = useRef(0);

  const read = useCallback(async () => {
    const turn = ++lastAsked.current;
    const answer: State = await readRepositories().then(
      (reading) => ({ reading, failure: null }),
      (error) => ({ reading: null, failure: asFailure(error) }),
    );
    // a slow answer never replaces the one to a later question
    if (turn !== lastAsked.current) return;
    if (answer.reading) lastRead.current = answer.reading.readAt;
    const readAt = lastRead.current;
    setState((before) => next(before, answer, readAt));
    setIsLoading(false);
  }, []);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    let isOver = false;
    // counted from the end of the last question: a slow one is not asked twice at once
    const keepReading = async () => {
      await read();
      if (!isOver) timer = setTimeout(keepReading, AGAIN);
    };
    void keepReading();
    return () => {
      isOver = true;
      clearTimeout(timer);
      lastAsked.current++;
    };
  }, [read]);

  const refresh = useCallback(() => {
    setIsLoading(true);
    void read();
  }, [read]);

  return { ...state, isLoading, refresh };
}
