/**
 * OpenDock market, desktop part (`./gui-experimental`): an OpenDock page in
 * Settings, and commands that open it (palette, `/market` in the composer).
 * Built into dist/gui-experimental.cjs with `pnpm build` (vite.config.ts).
 */
import { Command, Plugin, SettingsPage, Style } from '@opencode/plugin/gui';
import { definition } from './gui/definition.ts';
import { createMarket, css, MarketPage } from './gui/market.tsx';

const PAGE_ID = 'opendock';

export default Plugin.define({
  ...definition,
  setup(ctx) {
    const market = createMarket(ctx);

    ctx.add(Style, css);

    ctx.add(SettingsPage, {
      id: PAGE_ID,
      icon: 'extensions',
      get title() {
        return ctx.t('title');
      },
      get entries() {
        return [{ id: PAGE_ID, title: ctx.t('title'), description: ctx.t('description'), keywords: 'plugins market install extensions opendock' }];
      },
      render: () => <MarketPage market={market} />,
    });

    ctx.add(
      Command,
      (): Command => ({
        id: 'open',
        title: ctx.t('command.open'),
        keywords: 'plugins market install extensions opendock',
        slash: { name: 'market' },
        run: () => ctx.layout.settings(PAGE_ID),
      }),
    );
  },
});
