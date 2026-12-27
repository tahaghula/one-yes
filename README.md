# One yes

A small agent for a shop's help desk. It can look up orders by itself, but it has to ask a person before it pays money back. **One yes pays one refund**, also when you press yes twice, two people answer at once, or the computer stops halfway.

```
$ node src/cli.mjs ask "Please refund order 7 and order 9"
May I refund $45.00 for order 7?
Reason given: Mina wants the money back for the desk lamp.

  yes: node src/cli.mjs yes cc6052/1cc21c18906248f3b25bde38aa899060
  no:  node src/cli.mjs no cc6052/1cc21c18906248f3b25bde38aa899060 "why not"
```

You can close the terminal while the question waits. The shop, its orders and the money are made up.

I built it twice, once with [LangGraph](https://docs.langchain.com/oss/javascript/langgraph/overview) and once by hand, and gave both the same tests. I wanted to know what the framework does for you and what it leaves to you.

## What I found

**LangGraph stops for a person and picks up again very well. "Only once" is still your job.** I tested three things with LangGraph 1.8.2:

| What happens | LangGraph by itself | Here |
|---|---|---|
| Yes is sent twice, with the plain `Command({resume: true})` | The second yes approves the *next* question, which nobody has seen | The first answer to each question is stored; a second one is refused |
| Two yeses for one question arrive together | The work after the question runs twice | Every payment has a key, and one key is paid once |
| The process dies after a step, before that step is saved | The state says `next: []`, which looks finished | `tasks` still lists the work, so the agent goes on |

The first two are tests in [test/contract.mjs](test/contract.mjs), so a new version that behaves differently is noticed.

**Killed at every moment.** [test/crash.mjs](test/crash.mjs) kills the agent just before and just after every write and every reply of the model, starts it again, and counts the money. That is 130 moments with LangGraph and 38 by hand. Each time there were exactly two refunds and the right answer to the customer.

## With LangGraph or by hand?

| | [With LangGraph](src/with-langgraph.mjs) | [By hand](src/by-hand.mjs) |
|---|---|---|
| Lines | 38 | 31 |
| Saving, stopping and going on | Comes with it | A table and a loop |
| A second yes, a double payment | You add it | You add it |
| History of every step, streaming, branches that run side by side | Comes with it | You would have to build it |
| Extra packages to keep up to date | LangGraph and its storage | None |

For one agent this small, by hand is a little shorter and easier to follow. I would take LangGraph once there are several steps side by side, or a team that already knows it.

## Run it yourself

You need Node.js 24.

```
npm ci
node src/cli.mjs ask "Please refund order 7"
npm test
```

Add `--by-hand` for the other version. A practice model made of a few plain rules answers, so nothing is sent anywhere. With `GOOGLE_API_KEY` set, Gemini answers instead.

| File | What it holds |
|---|---|
| `src/shop.mjs` | Orders, refunds and the stored answers |
| `src/tools.mjs` | What the model may ask for, and what happens then |
| `src/with-langgraph.mjs`, `src/by-hand.mjs` | The two versions |

## Limits

- One computer and one SQLite file. If two processes go on with the same conversation, the money stays right, but the model may be asked twice.
- The payment is a row in the same file. A real payment service has to accept a key like this too, and many do.
- Anybody who can run the command can say yes. There is no sign-in.

The code is [MIT](LICENSE).
