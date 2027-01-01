# Daily Discord check-in

Posts one short message to the team's Discord channel each day just after noon Eastern: days left, what's new on GitHub, and a few open issues anyone can pick up. It tags nobody, gets shorter on quiet days, and stops after the jam deadline.

## Setup (once)

1. In Discord, open the channel's settings, then **Integrations → Webhooks → New Webhook**. Name it, then **Copy Webhook URL**.
2. In GitHub, open [a new Actions secret](https://github.com/ManlyRedfish/parry-everything/settings/secrets/actions/new). Name it `DISCORD_WEBHOOK_URL` and paste the URL as the value.

Anyone with that URL can post in the channel, so never put it in a file, issue or chat. If it leaks, delete the webhook in Discord and make a new one.

## Everyday use

- **Preview or post now:** [open the workflow](https://github.com/ManlyRedfish/parry-everything/actions/workflows/discord-daily.yml) and press **Run workflow**. It only previews unless you tick the box. Previews cover the last 24 hours. Real posts cover noon to noon.
- **Push a todo to the top:** add the `help wanted` label to its issue.
- **Take a todo off the list:** assign the issue to someone or close it.
- **Turn it off:** on the workflow page, open the **…** menu and choose **Disable workflow**.

GitHub sometimes starts scheduled runs late, and occasionally skips one.

## Test

`node --test tools/discord-daily/post.test.mjs`
