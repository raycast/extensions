// Display Chaos Index visualization with official scale

import { Color, Detail } from "@raycast/api";

// The official Chaos Index scale
const LEVELS = [
  {
    max: 20,
    emoji: "🟢",
    color: Color.Green,
    label: "Cool and stable",
    summary: "The world is cool and stable (minimal chaos)",
  },
  {
    max: 40,
    emoji: "🟡",
    color: Color.Yellow,
    label: "Warming up",
    summary: "The world is warming up with mild turbulence",
  },
  {
    max: 60,
    emoji: "🟠",
    color: Color.Orange,
    label: "Hot with moderate chaos",
    summary: "The world is hot with moderate chaos",
  },
  {
    max: 80,
    emoji: "🔴",
    color: Color.Red,
    label: "Very hot and unstable",
    summary: "The world is very hot with high instability",
  },
  {
    max: 100,
    emoji: "🔥",
    color: Color.Red,
    label: "On fire with severe chaos",
    summary: "The world is on fire with severe chaos",
  },
];

export function getChaosLevel(score: number) {
  return LEVELS.find((level) => score <= level.max) ?? LEVELS[LEVELS.length - 1];
}

interface ChaosIndexDetailProps {
  score: number;
  description: string;
}

export function ChaosIndexDetail({ score, description }: ChaosIndexDetailProps) {
  const level = getChaosLevel(score);
  const filled = Math.round(score / 5);
  const bar = level.emoji.repeat(filled) + "◌".repeat(20 - filled);
  const scale = LEVELS.map(
    (item, index) => `- **${index === 0 ? 0 : LEVELS[index - 1].max + 1}-${item.max}:** ${item.label} ${item.emoji}`,
  ).join("\n");

  const markdown = `# Global Chaos Index

${level.emoji} ${level.summary}

${bar} ${score}%

## Analysis
${description}

## Scale
${scale}`;

  return (
    <Detail
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Score" text={`${score}/100`} />
          <Detail.Metadata.TagList title="Level">
            <Detail.Metadata.TagList.Item text={level.label} color={level.color} />
          </Detail.Metadata.TagList>
        </Detail.Metadata>
      }
    />
  );
}
