// Run with: node --test tools/discord-daily/post.test.mjs
// These cover the parts that would be embarrassing to get wrong in public.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { buildMessage, clean, collectNews, daysLeft, noonWindow, pickTodos, send } from "./post.mjs";

const window = { since: new Date("2027-01-04T17:00:00Z"), until: new Date("2027-01-05T17:00:00Z") };
const inside = "2027-01-05T01:00:00Z";
const issue = (number, extra = {}) => ({
  number, title: `Issue ${number}`, state: "open", author_association: "OWNER", assignees: [], labels: [], ...extra,
});
const pull = (title, extra = {}) => ({
  title, state: "open", author_association: "COLLABORATOR", user: { login: "pal" }, created_at: inside, ...extra,
});
const commit = (sha, login, message, parents = 1) => ({
  sha, author: login && { login }, commit: { message }, parents: Array(parents).fill({}),
});

test("a late run still covers noon to noon", () => {
  assert.deepEqual(noonWindow(new Date("2027-01-05T17:03:00Z")), window);
  assert.deepEqual(noonWindow(new Date("2027-01-05T22:40:00Z")), window);
  assert.deepEqual(noonWindow(new Date("2027-01-06T16:59:59Z")), window);
});

test("the countdown follows Central time", () => {
  assert.equal(daysLeft(new Date("2027-01-02T17:03:00Z")), 26);
  assert.equal(daysLeft(new Date("2027-01-28T17:03:00Z")), 0);
});

test("news ignores strangers, old work, merges and duplicates", () => {
  const news = collectNews({
    commits: [commit("a", "pal", "Newest\n\nbody"), commit("b", "pal", "Older"), commit("c", "x", "Merge", 2), commit("d", "x", "In the PR"), commit("e", null, "No account")],
    pulls: [pull("Spam", { author_association: "NONE" }), pull("Old", { created_at: "2027-01-01T00:00:00Z" }), pull("Fresh"), pull("Landed", { state: "closed", merged_at: inside })],
    issues: [issue(1, { state: "closed", closed_at: inside, state_reason: "completed" }), issue(2, { state: "closed", closed_at: inside, state_reason: "not_planned" })],
    mergedShas: new Set(["d"]),
  }, window);
  assert.deepEqual(news, [
    "✅ Done: Issue 1", "🎉 pal landed: Landed", "🔨 pal pushed 2 updates, latest: Newest",
    "🔨 Someone pushed: No account", "👀 pal has something to look at: Fresh",
  ]);
});

test("todos skip taken and outside issues, pin first and rotate", () => {
  const issues = [issue(1), issue(2, { assignees: [{}] }), issue(3, { author_association: "NONE" }), issue(4), issue(5, { labels: [{ name: "help wanted" }] }), issue(6, { pull_request: {} })];
  assert.deepEqual(pickTodos(issues, 2, 0), ["Issue 5", "Issue 1"]);
  assert.deepEqual(pickTodos([issue(1), issue(4)], 1, 1), ["Issue 4"]);
  assert.deepEqual(pickTodos([], 3, 7), []);
});

test("quiet days are short and busy days stay under Discord's limit", () => {
  const now = new Date("2027-01-05T17:03:00Z");
  assert.match(buildMessage({ news: [], issues: [issue(1)], now }), /Quiet day.*Issue 1/);
  const long = "*".repeat(300);
  const news = collectNews({ commits: [], pulls: Array.from({ length: 30 }, () => pull(long)), issues: [] }, window);
  const message = buildMessage({ news, issues: [1, 2, 3].map((n) => issue(n, { title: long })), now });
  assert.ok(message.length < 2000, `${message.length} characters`);
  assert.match(message, /and 26 more/);
});

test("titles cannot format text", () => assert.equal(clean("a\n**b** [c](d)"), "a \\*\\*b\\*\\* \\[c\\](d)"));

test("sending pings nobody and errors hide the URL", async () => {
  let status = 200, body, path;
  const server = createServer(async (req, res) => {
    path = req.url; body = JSON.parse((await req.toArray()).join("")); res.writeHead(status).end("{}");
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${server.address().port}/hook/SECRET`;
  try {
    await send(url, "hi @everyone");
    assert.deepEqual(body, { content: "hi @everyone", allowed_mentions: { parse: [] } });
    assert.equal(path, "/hook/SECRET?wait=true");
    status = 404;
    await assert.rejects(send(url, "hi"), (e) => /404/.test(e.message) && !/SECRET/.test(String(e.stack)));
  } finally { server.close(); }
});
