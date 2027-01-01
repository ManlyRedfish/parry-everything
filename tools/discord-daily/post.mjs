// Builds the daily Discord check-in from public GitHub activity and posts it.
//
// It uses plain rules, not an AI model, so it costs nothing, needs no extra
// account, and can only repeat what is already on GitHub. It has no npm
// dependencies, so there is nothing to install or keep up to date.
//
// Tone is a feature: the team wants this light. It never tags anyone, never
// says what is late or who has not done something, and shrinks on quiet days.

import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const REPO = process.env.GITHUB_REPOSITORY || "ManlyRedfish/parry-everything";
const TIME_ZONE = "America/New_York";
// The single link in every post. The map leads to everything else, so adding
// more links here would only compete with it.
const MAP_URL = "https://claude.ai/artifact/GartZUrs2jMNRFXiRWAqHq";
// January 28, 2027, 11:59 PM Central. After this the bot goes silent by itself.
const DEADLINE = new Date("2027-01-29T05:59:00Z");

const DAY_MS = 24 * 60 * 60 * 1000;
// Longer lists stop being read in a busy channel. The rest become "and N more".
const MAX_NEWS = 4;
const MAX_TODOS = 3;
// Ideas rotate only within the oldest open issues. The issues were written
// roughly in build order, so this avoids suggesting "Submit to AI Game Jam" in
// week one. As early issues close, later ones move into range.
const TODO_POOL = 6;
// Putting this existing GitHub label on an issue pins it to the top.
const PIN_LABEL = "help wanted";
// The repo is public, so strangers can open issues and pull requests. Only
// titles written by the team may reach the team's channel.
const TEAM = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

/** Calendar parts of a moment in the given time zone, as numbers. */
function localParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "numeric",
    day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(date);
  return Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
}

/**
 * The 24 hours ending at the latest noon Eastern.
 * GitHub can start a scheduled run late. Counting back from noon, not from the
 * actual start, means a late run neither repeats nor misses any activity.
 * The jam ends before the March clock change, so 24-hour days are exact here.
 */
export function noonWindow(now) {
  const { hour, minute, second } = localParts(now, TIME_ZONE);
  const sinceMidnight = ((hour * 60 + minute) * 60 + second) * 1000 + now.getMilliseconds();
  const noon = DAY_MS / 2;
  const sinceNoon = (sinceMidnight - noon + DAY_MS) % DAY_MS;
  const until = new Date(now.getTime() - sinceNoon);
  return { since: new Date(until.getTime() - DAY_MS), until };
}

/** Whole calendar days left, counted in Central time because the jam's clock is. */
export function daysLeft(now) {
  const dayNumber = (date) => {
    const { year, month, day } = localParts(date, "America/Chicago");
    return Date.UTC(year, month - 1, day) / DAY_MS;
  };
  return dayNumber(DEADLINE) - dayNumber(now);
}

/**
 * Makes a GitHub title safe to show in Discord: one line, no formatting, and a
 * length cap so that one long title cannot push the message over the limit.
 */
export function clean(title) {
  const line = String(title).replace(/\s+/g, " ").trim();
  const short = line.length > 90 ? `${line.slice(0, 89)}…` : line;
  return short.replace(/[\\`*_~|<>[\]]/g, "\\$&");
}

/**
 * Turns raw GitHub API lists into lines of news, best news first.
 * `mergedShas` holds commits that arrived through a merged pull request, so the
 * same work is not announced twice.
 */
export function collectNews({ commits, pulls, issues, mergedShas = new Set() }, { since, until }) {
  const inWindow = (stamp) => stamp && new Date(stamp) >= since && new Date(stamp) < until;
  const team = (item) => TEAM.has(item.author_association);

  const merged = pulls.filter((p) => team(p) && inWindow(p.merged_at));
  const opened = pulls.filter((p) => team(p) && inWindow(p.created_at) && p.state === "open");
  // "not_planned" closures are skipped: dropping an idea isn't progress to cheer.
  const finished = issues.filter((i) =>
    !i.pull_request && team(i) && inWindow(i.closed_at) && i.state_reason !== "not_planned");

  // One line per person, so a day of many small commits does not fill the post.
  const pushes = new Map();
  for (const c of commits) {
    if (c.parents.length > 1 || mergedShas.has(c.sha)) continue;
    // GitHub can't always match a commit's email to an account.
    const who = c.author?.login ?? "Someone";
    pushes.set(who, [...(pushes.get(who) ?? []), c.commit.message.split("\n")[0]]);
  }

  return [
    ...finished.map((i) => `✅ Done: ${clean(i.title)}`),
    ...merged.map((p) => `🎉 ${clean(p.user.login)} landed: ${clean(p.title)}`),
    // The API lists the newest commit first, so [0] is the latest one.
    ...[...pushes].map(([who, titles]) => titles.length === 1
      ? `🔨 ${clean(who)} pushed: ${clean(titles[0])}`
      : `🔨 ${clean(who)} pushed ${titles.length} updates, latest: ${clean(titles[0])}`),
    ...opened.map((p) => `👀 ${clean(p.user.login)} has something to look at: ${clean(p.title)}`),
  ];
}

/**
 * Picks issue titles to offer. Assigned issues are left out because someone
 * already has them, and naming them daily would feel like chasing that person.
 * `dayIndex` rotates the unpinned ones so the same list doesn't repeat daily.
 */
export function pickTodos(issues, count, dayIndex) {
  const open = issues
    .filter((i) => !i.pull_request && i.state === "open" && TEAM.has(i.author_association))
    .filter((i) => i.assignees.length === 0)
    .sort((a, b) => a.number - b.number);
  const isPinned = (i) => i.labels.some((l) => l.name === PIN_LABEL);
  const pool = open.filter((i) => !isPinned(i)).slice(0, TODO_POOL);
  const start = pool.length ? (dayIndex * count) % pool.length : 0;
  const rotated = [...pool.slice(start), ...pool.slice(0, start)];
  return [...open.filter(isPinned), ...rotated].slice(0, count).map((i) => clean(i.title));
}

/** Writes the whole message. A quiet day gets a shorter one with a single idea. */
export function buildMessage({ news, issues, now }) {
  const left = daysLeft(now);
  const countdown = left === 0 ? "last day!" : left === 1 ? "1 day to go" : `${left} days to go`;
  const lines = [`⚔️ **Parry Everything, noon check-in** (${countdown})`];

  if (news.length) {
    lines.push("", "**New since yesterday**", ...news.slice(0, MAX_NEWS));
    if (news.length > MAX_NEWS) lines.push(`…and ${news.length - MAX_NEWS} more`);
  }

  const dayIndex = Math.floor(now.getTime() / DAY_MS);
  const todos = pickTodos(issues, news.length ? MAX_TODOS : 1, dayIndex);
  if (news.length && todos.length) {
    lines.push("", "**Up for grabs, if you feel like it**", ...todos.map((t) => `• ${t}`));
  } else if (todos.length) {
    lines.push(`Quiet day, all good. If anyone's bored: ${todos[0]}`);
  } else if (!news.length) {
    lines.push("Quiet day, all good.");
  }

  // Angle brackets stop Discord from adding a large preview box every day.
  lines.push("", `Everything essential is here: <${MAP_URL}>`);
  return lines.join("\n");
}

/** Reads one GitHub API list. 100 items is far above a day's activity here. */
async function github(path) {
  const response = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    headers: {
      accept: "application/vnd.github+json",
      ...(process.env.GITHUB_TOKEN && { authorization: `Bearer ${process.env.GITHUB_TOKEN}` }),
    },
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}`);
  return response.json();
}

/** Gathers everything a post needs for the given window. */
async function load({ since, until }) {
  const from = since.toISOString();
  const [commits, pulls, openIssues, closedIssues] = await Promise.all([
    // With no branch named, this lists the default branch: work that has landed.
    github(`commits?since=${from}&until=${until.toISOString()}&per_page=100`),
    github("pulls?state=all&sort=updated&direction=desc&per_page=100"),
    github("issues?state=open&per_page=100"),
    github(`issues?state=closed&since=${from}&per_page=100`),
  ]);
  const mergedNow = pulls.filter((p) => p.merged_at && new Date(p.merged_at) >= since);
  const mergedCommits = await Promise.all(mergedNow.map((p) => github(`pulls/${p.number}/commits?per_page=100`)));
  // merge_commit_sha also covers squash merges, which make a brand-new commit.
  const mergedShas = new Set([
    ...mergedCommits.flat().map((c) => c.sha),
    ...mergedNow.map((p) => p.merge_commit_sha),
  ]);
  return { commits, pulls, issues: [...openIssues, ...closedIssues], mergedShas };
}

/**
 * Sends the message. Errors deliberately leave out the URL: this repo's Actions
 * logs are public and the URL works like a password.
 */
export async function send(webhookUrl, content) {
  const url = new URL(webhookUrl);
  // Without wait=true Discord reports success even if the message wasn't saved.
  url.searchParams.set("wait", "true");
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    // An empty parse list means no text, even "@everyone" in a title, can ping.
    body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
  }).catch(() => { throw new Error("Could not reach Discord."); });
  // No retry: a missed day is harmless, and a retry could post twice.
  if (!response.ok) throw new Error(`Discord answered ${response.status}. If it is 401 or 404, the webhook was deleted or pasted wrong.`);
}

async function main() {
  const now = new Date();
  if (now > DEADLINE) return console.log("The jam is over, so there is nothing to post.");

  const reallySend = process.env.SEND === "true";
  // A preview shows the last 24 hours up to now, so it is useful at any time.
  const window = reallySend ? noonWindow(now) : { since: new Date(now - DAY_MS), until: now };
  const data = await load(window);
  const message = buildMessage({ news: collectNews(data, window), issues: data.issues, now });

  console.log(message);
  // Also show it on the run's page, where it is easier to find than in the log.
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${message}\n`);

  if (!reallySend) return console.log("\nPreview only. Nothing was posted.");
  const webhook = process.env.DISCORD_WEBHOOK_URL?.trim();
  // Before setup, stay green: a failure would email the owner every day.
  if (!webhook) return console.log("\nNot posted: the DISCORD_WEBHOOK_URL secret isn't set yet.");
  if (!/^https:\/\/(\w+\.)?discord(app)?\.com\/api\/webhooks\//.test(webhook)) {
    throw new Error("DISCORD_WEBHOOK_URL doesn't look like a Discord webhook URL.");
  }
  await send(webhook, message);
  console.log("\nPosted to Discord.");
}

// Lets the tests import the functions above without posting anything.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
