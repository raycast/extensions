import { AnswerView } from "./shared";

export default function Command() {
  return (
    <AnswerView
      navigationTitle="Lumantir · the world now"
      cacheKey="now"
      run={async (lm) => ({ type: "world", world: await lm.now() })}
    />
  );
}
