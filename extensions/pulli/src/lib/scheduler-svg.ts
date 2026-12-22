import { environment } from "@raycast/api";
import { match } from "ts-pattern";
import type { Scheduler, SchedulerSettings, SchedulerStatus, Weekday } from "./generated/v1.generated";
import {
	cleanScheduleDescription,
	formatBoundaryTime,
	gateOf,
	hasClearableOverride,
	labelForStatus,
	nextBoundaryOf,
	schedulerTimeZone,
	WEEKDAYS_ORDERED,
} from "./scheduler-copy";

const SCHEDULER_CARD_WIDTH = 560;
const FONT = `font-family="-apple-system, BlinkMacSystemFont, Helvetica, sans-serif"`;

const WEEKDAY_BY_LABEL = new Map<string, Weekday>(WEEKDAYS_ORDERED.map((day) => [day.label, day.key]));
const wallClockFormatters = new Map<string, Intl.DateTimeFormat>();

interface Palette {
	isDark: boolean;
	cardFill: string;
	cardMutedFill: string;
	cardBorder: string;
	track: string;
	text: string;
	muted: string;
	subtle: string;
	green: string;
	blue: string;
	orange: string;
	gray: string;
	dotRing: string;
}

function paletteFor(appearance: "light" | "dark"): Palette {
	const isDark = appearance === "dark";
	return {
		isDark,
		cardFill: isDark ? "rgba(255,255,255,0.045)" : "rgba(255,255,255,0.34)",
		cardMutedFill: isDark ? "rgba(255,255,255,0.02)" : "rgba(255,255,255,0.14)",
		cardBorder: isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.065)",
		track: isDark ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.075)",
		text: isDark ? "rgba(255,255,255,0.92)" : "rgba(20,20,22,0.88)",
		muted: isDark ? "rgba(255,255,255,0.52)" : "rgba(20,20,22,0.52)",
		subtle: isDark ? "rgba(255,255,255,0.3)" : "rgba(20,20,22,0.28)",
		green: isDark ? "#3dd68c" : "#2f9e66",
		blue: isDark ? "#4da3ff" : "#2e7cf6",
		orange: isDark ? "#f59e0b" : "#c97a16",
		gray: isDark ? "#8e8e93" : "#71717a",
		dotRing: isDark ? "#232326" : "#ececee",
	};
}

/// Continuous superellipse (macOS-style squircle) path. Extends tangent run-in
/// past `r` so curvature ramps smoothly off each straight edge instead of
/// snapping into a circular arc.
function squirclePath(x: number, y: number, w: number, h: number, r: number): string {
	const p = Math.min(r * 1.32, w / 2, h / 2);
	const c = p * 0.242;
	const x1 = x + w;
	const y1 = y + h;
	const f = (n: number) => n.toFixed(2);

	return [
		`M ${f(x + p)} ${f(y)}`,
		`L ${f(x1 - p)} ${f(y)}`,
		`C ${f(x1 - c)} ${f(y)} ${f(x1)} ${f(y + c)} ${f(x1)} ${f(y + p)}`,
		`L ${f(x1)} ${f(y1 - p)}`,
		`C ${f(x1)} ${f(y1 - c)} ${f(x1 - c)} ${f(y1)} ${f(x1 - p)} ${f(y1)}`,
		`L ${f(x + p)} ${f(y1)}`,
		`C ${f(x + c)} ${f(y1)} ${f(x)} ${f(y1 - c)} ${f(x)} ${f(y1 - p)}`,
		`L ${f(x)} ${f(y + p)}`,
		`C ${f(x)} ${f(y + c)} ${f(x + c)} ${f(y)} ${f(x + p)} ${f(y)}`,
		"Z",
	].join(" ");
}

function accentFor(status: SchedulerStatus, palette: Palette): string {
	return match(status)
		.with("active", () => palette.green)
		.with("force_active", () => palette.blue)
		.with("sleep", () => palette.gray)
		.with("force_sleep", () => palette.orange)
		.exhaustive();
}

function statusIndicator(status: SchedulerStatus, cx: number, cy: number, color: string, isDark: boolean): string {
	if (gateOf(status).isActive) {
		return `
			<circle cx="${cx}" cy="${cy}" r="10" fill="${color}" fill-opacity="${isDark ? 0.2 : 0.14}"/>
			<circle cx="${cx}" cy="${cy}" r="4.5" fill="${color}"/>
		`;
	}
	return `<path d="M ${cx + 4.5} ${cy - 6.5} A 7.5 7.5 0 1 0 ${cx + 6.2} ${cy + 4.8} A 5.8 5.8 0 1 1 ${cx + 4.5} ${cy - 6.5} Z" fill="${color}"/>`;
}

function parseMinutes(hhmm: string): number | null {
	const matchResult = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
	if (!matchResult) return null;
	const hours = Number(matchResult[1]);
	const minutes = Number(matchResult[2]);
	if (hours < 0 || hours > 24 || minutes < 0 || minutes > 59) return null;
	return Math.min(hours * 60 + minutes, 24 * 60);
}

interface WallClock {
	minutes: number;
	weekday: Weekday;
}

function wallClockFormatter(timeZone?: string): Intl.DateTimeFormat {
	const key = timeZone ?? "local";
	const cached = wallClockFormatters.get(key);
	if (cached) return cached;
	const created = new Intl.DateTimeFormat("en-US", {
		timeZone,
		weekday: "short",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	});
	wallClockFormatters.set(key, created);
	return created;
}

function currentWallClock(timeZone: string | undefined, now: Date): WallClock {
	const read = (tz?: string): WallClock => {
		const parts = wallClockFormatter(tz).formatToParts(now);
		const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0) % 24;
		const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
		const rawDay = parts.find((part) => part.type === "weekday")?.value ?? "Mon";
		return {
			minutes: hour * 60 + minute,
			weekday: WEEKDAY_BY_LABEL.get(rawDay) ?? "mon",
		};
	};

	if (!timeZone) return read();
	try {
		return read(timeZone);
	} catch {
		return read();
	}
}

function formatClockMinutes(minutes: number): string {
	const h = Math.floor(minutes / 60) % 24;
	const m = minutes % 60;
	return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function xml(text: string): string {
	return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function heroCard(
	status: Scheduler,
	timeZone: string | undefined,
	palette: Palette,
	now: Date,
	y: number,
): { markup: string; height: number } {
	const height = 68;
	const accent = accentFor(status.status, palette);
	const indicatorCx = 32;
	const indicatorCy = y + height / 2;

	let boundary = "";
	const next = nextBoundaryOf(status);
	if (next) {
		const rightX = SCHEDULER_CARD_WIDTH - 22;
		const label = next.kind === "closes" ? "CLOSES" : "OPENS";
		const time = formatBoundaryTime(next.at, timeZone, now);
		boundary = `
			<text x="${rightX}" y="${y + 27}" text-anchor="end" ${FONT} font-size="10" font-weight="600" letter-spacing="0.7" fill="${palette.muted}">${label}</text>
			<text x="${rightX}" y="${y + 47}" text-anchor="end" ${FONT} font-size="14.5" font-weight="600" fill="${palette.text}">${xml(time)}</text>
		`;
	}

	const cardPath = squirclePath(0.5, y + 0.5, SCHEDULER_CARD_WIDTH - 1, height - 1, 16);
	const markup = `
		<path d="${cardPath}" fill="${palette.cardFill}" stroke="${palette.cardBorder}"/>
		${statusIndicator(status.status, indicatorCx, indicatorCy, accent, palette.isDark)}
		<text x="54" y="${y + 40.5}" ${FONT} font-size="19" font-weight="600" fill="${palette.text}">${xml(labelForStatus(status.status))}</text>
		${boundary}
	`;

	return { markup, height };
}

function windowSegments(startMin: number, endMin: number): Array<[number, number]> {
	if (startMin === endMin) return [[0, 1440]];
	if (startMin < endMin) return [[startMin, endMin]];
	const segments: Array<[number, number]> = [];
	if (endMin > 0) segments.push([0, endMin]);
	if (startMin < 1440) segments.push([startMin, 1440]);
	return segments;
}

function daysRowInsideCard(
	config: SchedulerSettings,
	today: Weekday,
	accent: string,
	palette: Palette,
	padX: number,
	y: number,
): { markup: string; height: number } {
	const height = 42;
	const gap = 6;
	const innerW = SCHEDULER_CARD_WIDTH - padX * 2;
	const cellW = (innerW - gap * (WEEKDAYS_ORDERED.length - 1)) / WEEKDAYS_ORDERED.length;
	const activeSet = new Set(config.work_days);

	const cells = WEEKDAYS_ORDERED.map((day, index) => {
		const x = padX + index * (cellW + gap);
		const enabled = activeSet.has(day.key);
		const isToday = day.key === today;
		const path = squirclePath(x + 0.5, y + 0.5, cellW - 1, height - 1, 10);
		const bg = isToday
			? `<path d="${path}" fill="${accent}" fill-opacity="${palette.isDark ? 0.14 : 0.1}" stroke="${accent}" stroke-opacity="${palette.isDark ? 0.5 : 0.4}"/>`
			: enabled
				? `<path d="${path}" fill="${palette.isDark ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.03)"}"/>`
				: "";
		const textColor = enabled ? palette.text : palette.muted;
		const bar = enabled
			? `<rect x="${(x + cellW / 2 - 7).toFixed(1)}" y="${y + 30}" width="14" height="2.8" rx="1.4" fill="${accent}" fill-opacity="${isToday ? 0.92 : 0.52}"/>`
			: "";

		return `
			${bg}
			<text x="${(x + cellW / 2).toFixed(1)}" y="${y + 21}" text-anchor="middle" ${FONT} font-size="12" font-weight="${isToday ? "600" : enabled ? "500" : "400"}" fill="${textColor}">${day.label}</text>
			${bar}
		`;
	}).join("");

	return { markup: cells, height };
}

function timelineCard(
	status: Scheduler,
	config: SchedulerSettings | null,
	clock: WallClock,
	palette: Palette,
	y: number,
): { markup: string; height: number } {
	const padX = 22;
	const trackW = SCHEDULER_CARD_WIDTH - padX * 2;
	const accent = accentFor(status.status, palette);

	if (config?.work_hours_enabled) {
		const dividerY = y + 118;
		const daysY = dividerY + 14;
		const days = daysRowInsideCard(config, clock.weekday, accent, palette, padX, daysY);
		const height = 118 + 14 + days.height + 16;

		const startMin = parseMinutes(config.start_time) ?? 0;
		const endMin = parseMinutes(config.end_time) ?? 1440;
		const trackY = y + 66;
		const trackH = 10;
		const segments = windowSegments(startMin, endMin);
		const windowFill = status.status === "force_active" ? palette.blue : palette.green;
		const windowOpacity =
			status.status === "force_sleep" ? 0.24 : status.is_work_time ? (palette.isDark ? 0.62 : 0.58) : 0.3;

		const toX = (minutes: number) => padX + (minutes / 1440) * trackW;
		const segmentRects = segments
			.map(([from, to]) => {
				const x = toX(from);
				const w = Math.max(4, toX(to) - x);
				return `<rect x="${x.toFixed(1)}" y="${trackY}" width="${w.toFixed(1)}" height="${trackH}" fill="${windowFill}" fill-opacity="${windowOpacity}"/>`;
			})
			.join("");

		const nowX = toX(clock.minutes);
		const clampedLabelX = Math.max(padX + 28, Math.min(SCHEDULER_CARD_WIDTH - padX - 28, nowX));
		const ticks = [0, 360, 720, 1080, 1440]
			.map((minute, index) => {
				const tx = toX(minute);
				const anchor = index === 0 ? "start" : index === 4 ? "end" : "middle";
				const label = minute === 1440 ? "24:00" : formatClockMinutes(minute);
				return `
					<line x1="${tx.toFixed(1)}" y1="${trackY + trackH + 6}" x2="${tx.toFixed(1)}" y2="${trackY + trackH + 10}" stroke="${palette.subtle}"/>
					<text x="${tx.toFixed(1)}" y="${trackY + trackH + 24}" text-anchor="${anchor}" ${FONT} font-size="10.5" fill="${palette.muted}">${label}</text>
				`;
			})
			.join("");

		const rangeLabel = `${config.start_time} – ${config.end_time}${config.timezone ? ` · ${config.timezone}` : ""}`;
		const clipId = "timeline-clip";
		const cardPath = squirclePath(0.5, y + 0.5, SCHEDULER_CARD_WIDTH - 1, height - 1, 16);

		const markup = `
			<defs>
				<clipPath id="${clipId}">
					<rect x="${padX}" y="${trackY}" width="${trackW}" height="${trackH}" rx="${trackH / 2}"/>
				</clipPath>
			</defs>
			<path d="${cardPath}" fill="${palette.cardFill}" stroke="${palette.cardBorder}"/>
			<text x="${padX}" y="${y + 27}" ${FONT} font-size="12.5" font-weight="600" fill="${palette.text}">Scheduled hours</text>
			<text x="${SCHEDULER_CARD_WIDTH - padX}" y="${y + 27}" text-anchor="end" ${FONT} font-size="12" fill="${palette.muted}">${xml(rangeLabel)}</text>
			<rect x="${padX}" y="${trackY}" width="${trackW}" height="${trackH}" rx="${trackH / 2}" fill="${palette.track}"/>
			<g clip-path="url(#${clipId})">${segmentRects}</g>
			<text x="${clampedLabelX.toFixed(1)}" y="${trackY - 12}" text-anchor="middle" ${FONT} font-size="10.5" font-weight="600" fill="${palette.text}">Now · ${formatClockMinutes(clock.minutes)}</text>
			<line x1="${nowX.toFixed(1)}" y1="${trackY - 7}" x2="${nowX.toFixed(1)}" y2="${trackY}" stroke="${palette.subtle}" stroke-width="1"/>
			<circle cx="${nowX.toFixed(1)}" cy="${trackY + trackH / 2}" r="5" fill="${accent}" stroke="${palette.dotRing}" stroke-width="2"/>
			${ticks}
			<line x1="1" y1="${dividerY}" x2="${SCHEDULER_CARD_WIDTH - 1}" y2="${dividerY}" stroke="${palette.cardBorder}"/>
			${days.markup}
		`;
		return { markup, height };
	}

	// Fallback when scheduled hours are off or an older Pulli build omits `config`.
	const height = 82;
	const subtitle =
		config != null
			? "Scheduled hours are off — you control when Pulli runs."
			: cleanScheduleDescription(status.work_time_description);
	const cardPath = squirclePath(0.5, y + 0.5, SCHEDULER_CARD_WIDTH - 1, height - 1, 16);
	const markup = `
		<path d="${cardPath}" fill="${palette.cardFill}" stroke="${palette.cardBorder}"/>
		<text x="${padX}" y="${y + 30}" ${FONT} font-size="12.5" font-weight="600" fill="${palette.text}">Scheduled hours</text>
		<text x="${padX}" y="${y + 54}" ${FONT} font-size="12.5" fill="${palette.muted}">${xml(subtitle)}</text>
	`;
	return { markup, height };
}

function overrideFooter(status: SchedulerStatus, palette: Palette, y: number): { markup: string; height: number } {
	const height = 36;
	const path = squirclePath(0.5, y + 0.5, SCHEDULER_CARD_WIDTH - 1, height - 1, 11);
	// Core clears ForceActive on close and ForceSleep on open.
	const note =
		status === "force_active"
			? "Clears automatically when scheduled hours close."
			: "Clears automatically when scheduled hours open.";
	const markup = `
		<path d="${path}" fill="${palette.cardMutedFill}" stroke="${palette.cardBorder}"/>
		<text x="${SCHEDULER_CARD_WIDTH / 2}" y="${y + 22}" text-anchor="middle" ${FONT} font-size="11.5" fill="${palette.muted}">${note}</text>
	`;
	return { markup, height };
}

function frameKeyFor(
	appearance: "light" | "dark",
	status: Scheduler,
	clock: WallClock,
	config: SchedulerSettings | null,
): string {
	const configParts = config
		? [config.work_hours_enabled, config.start_time, config.end_time, config.work_days.join(""), config.timezone ?? ""]
		: ["none", status.work_time_description];
	return [
		appearance,
		status.status,
		status.is_work_time ? 1 : 0,
		clock.weekday,
		clock.minutes,
		...configParts,
		status.next_open_at ?? "",
		status.next_close_at ?? "",
	].join("-");
}

export function schedulerCardMarkdown(status: Scheduler, now = new Date()): string {
	const appearance = environment.appearance === "dark" ? "dark" : "light";
	const palette = paletteFor(appearance);
	const config = status.config ?? null;
	const timeZone = schedulerTimeZone(status);
	const clock = currentWallClock(timeZone, now);
	const gap = 12;

	const parts: string[] = [];
	let y = 0;

	const hero = heroCard(status, timeZone, palette, now, y);
	parts.push(hero.markup);
	y += hero.height + gap;

	const timeline = timelineCard(status, config, clock, palette, y);
	parts.push(timeline.markup);
	y += timeline.height;

	if (hasClearableOverride(status)) {
		y += gap;
		const footer = overrideFooter(status.status, palette, y);
		parts.push(footer.markup);
		y += footer.height;
	}

	const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${SCHEDULER_CARD_WIDTH}" height="${y}" viewBox="0 0 ${SCHEDULER_CARD_WIDTH} ${y}">${parts.join("")}</svg>`;
	const uri = `data:image/svg+xml;base64,${Buffer.from(markup).toString("base64")}`;
	// Vary alt text on every visual change so Raycast never keeps a stale frame.
	const frameKey = frameKeyFor(appearance, status, clock, config);

	return `![scheduler-${frameKey}](${uri}?raycast-width=${SCHEDULER_CARD_WIDTH})`;
}
