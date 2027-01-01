# One yes

A small agent for a shop's help desk. It can look up orders by itself, but it has to ask a person before it pays money back. **One yes pays one refund**, also when you press yes twice, two people answer at once, or the computer stops halfway.

```
$ node src/cli.mjs ask "Please refund order 7 and order 9"
May I refund $45.00 for order 7?

  The order:          Desk lamp, bought by Mina for $45.00, $45.00 left to refund
  The customer wrote: Please refund order 7 and order 9
  The model’s reason: Mina wants the money back for the desk lamp.

  yes: node src/cli.mjs yes 24ff2f/fd0d9191aaf009564f532b424b0a4fd3
  no:  node src/cli.mjs no 24ff2f/fd0d9191aaf009564f532b424b0a4fd3 "why not"
```

You can close the terminal while the question waits. The shop, its orders and the money are made up.

I built it twice, once with [LangGraph](https://docs.langchain.com/oss/javascript/langgraph/overview) and once without a framework, and gave both the same tests. I wanted to know what the framework does for you and what it leaves to you.

## What I found

**LangGraph stops for a person and picks up again very well. "Only once" is still your job.** Three things I saw with LangGraph 1.8.2, two of them in a small graph of two questions with its in-memory storage:

| What happens | LangGraph by itself | Here |
|---|---|---|
| Yes is sent twice, with the plain `Command({resume: true})` | It goes to whatever question is waiting by then, so the second yes approves the *next* one, which nobody has seen | The first answer to each question is stored; a second one is refused |
| Two yeses for one question arrive together | The work after the question runs twice | Every payment has a key, and one key is paid once |
| The process dies after a step, before that step is saved | `getState` says `next: []`, which the docs call complete | `tasks` still lists the work, so the agent goes on |

The first two are tests in [test/contract.mjs](test/contract.mjs), so a new version that behaves differently is noticed. The LangGraph docs [warn about repeated work](https://docs.langchain.com/oss/javascript/langgraph/interrupts) and suggest a key for payments, as used here.

**Killed 164 times.** [test/crash.mjs](test/crash.mjs) runs one conversation, with a no to one refund and a yes to part of another. It kills the agent just before and just after every write it makes once it is open and every reply of the model, 126 places with LangGraph and 38 without it, and opens it again from its file. Each time exactly the one approved refund was paid, and the customer got the right answer.

**Don't trust what the model sends.** In the first version, two calls with the ids `1` and `"1"` could let the yes for one order pay another one. A review found it. Now every reply is checked once, in `ask` in [src/tools.mjs](src/tools.mjs), before it is saved. Only the fields we know are kept, with the right types, and a model that keeps asking is stopped. The model’s ids no longer decide anything about money: a refund is known by its place in the conversation, and a yes is stored with the order and the amount that were shown.

## With LangGraph or without?

| | [With LangGraph](src/with-langgraph.mjs) | [Without a framework](src/by-hand.mjs) |
|---|---|---|
| Lines | 35 | 29 |
| Saving, stopping and going on | Comes with it | A table and a loop |
| A second yes, a double payment | You add it | You add it |
| History of every step, streaming, branches that run side by side | Comes with it | You would have to build it |
| Extra packages to keep up to date | LangGraph and its storage | None |

For one agent this small, the version without a framework is a little shorter and easier to follow. I would take LangGraph once there are several steps side by side, or a team that already knows it.

## Run it yourself

You need Node.js 24.

```
npm ci
node src/cli.mjs ask "Please refund order 7"
npm test
```

Add `--by-hand` for the version without LangGraph. A practice model made of a few plain rules answers, so nothing is sent anywhere. With `GOOGLE_API_KEY` set, Gemini answers instead; `GEMINI_MODEL` picks the model. I ran one conversation that way with each version, with a yes and a no (Gemini Helium and 3.5 Flash Lite), and both ended right. Google’s free plan allows only a few calls a day.

| File | What it holds |
|---|---|
| `src/shop.mjs` | Orders, refunds and the stored answers |
| `src/tools.mjs` | What the model may ask for, the check of its replies, and what happens then |
| `src/with-langgraph.mjs`, `src/by-hand.mjs` | The two versions |

## Limits

- One computer and one SQLite file. If two processes go on with the same conversation, a refund is still paid once, but the model may be asked twice and its last message may differ.
- The payment is a row in the same file. A real payment service has to accept a key like this too, and many do.
- Anybody who can run the command can say yes. There is no sign-in.
- The model writes the last message to the customer. A real one could describe a refund wrongly, so check that before you trust it with customers.

The code is [MIT](LICENSE).
