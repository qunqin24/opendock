# agent-pets

Small pixel pets for your coding agent's terminal. A cat, a duck, a crab and a dog walk in a 2-row strip at the bottom of the screen. They play while you're idle, look busy while the agent works, and chase a ball when you throw one.

Try them in your browser at https://ibizabroker.github.io/agent-pets/.

## Install

| Agent                                                   | Command                                                                                                 |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [Claude Code](https://code.claude.com/docs/en/overview) | `claude plugin marketplace add ibizabroker/agent-pets`<br>`claude plugin install agent-pets@agent-pets` |
| [OpenCode](https://opencode.ai)                         | `opencode plugin add @agent-pets/opencode`                                                              |
| [Kilo](https://kilo.ai/cli)                             | `kilo plugin @agent-pets/kilo --global`                                                                 |
| [Pi](https://pi.dev)                                    | `pi install npm:@agent-pets/pi`                                                                         |
| [omp](https://github.com/can1357/oh-my-pi)              | `omp plugin install @agent-pets/pi`                                                                     |

Restart the agent after you install. A pet appears the first time it starts.

## Commands

Type these at the agent's prompt.

| Command                                  | What it does                                     |
| ---------------------------------------- | ------------------------------------------------ |
| `/pet add [cat\|duck\|crab\|dog] [name]` | Add a pet. Kind and name are random if left out. |
| `/pet rename <name> <new name>`          | Give a pet a new name.                           |
| `/pet remove <name>`                     | Send a pet home.                                 |
| `/pet list`                              | Show your pets.                                  |
| `/pet ball`                              | Throw a ball for your pets to chase.             |
| `/pet hide` / `/pet show`                | Hide the pets, or bring them back.               |
| `/pet help`                              | Show these commands.                             |

You can keep up to 3 pets in each agent.

## Notes

- Terminals with kitty graphics, such as kitty, Ghostty and WezTerm, show the pets as pictures. Other terminals show them as text blocks. Set `AGENT_PETS_DRAW=block` to always use blocks.
- In Claude Code, `/pet force-image on` shows pictures in a terminal that supports them but isn't detected, such as Rex.
- Each agent keeps its own pets, in `~/.agent-pets/<agent>/pets.json`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
