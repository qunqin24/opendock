# opendock-cli

Command-line admin for an [OpenDock](https://www.opendock.net) site, made for
scripts and AI agents. JSON in, JSON out.

```bash
npm install -g opendock-cli
opendock login --url https://www.opendock.net --key odk_…   # key from Admin → Settings → API keys
opendock commands            # every command as JSON
opendock review counts
opendock review list plugins --page-size 20
opendock review confirm @scope/pkg
opendock upgrade             # update the CLI itself
```

Full guide: [docs/cli.md](../../docs/cli.md) · [简体中文](../../docs/cli.zh-CN.md)
