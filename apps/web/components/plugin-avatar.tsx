const avatarUrl = (url: string, size: number) => `${url}${url.includes('?') ? '&' : '?'}s=${size}`;

/**
 * A plugin's icon: its author's GitHub avatar in the shape of an app icon, or
 * the first letter of its name. The box size comes from the page's styles
 * (`--s` on `.ico`); `px` is the size of the picture to load.
 */
export function PluginAvatar({ avatar, name, px = 128, eager = false }: { avatar: string | null; name: string; px?: number; eager?: boolean }) {
  return (
    <span className="ico" aria-hidden>
      {avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl(avatar, px)} alt="" width={px / 2} height={px / 2} loading={eager ? 'eager' : 'lazy'} decoding="async" />
      ) : (
        (name.match(/[\p{L}\p{N}]/u)?.[0] ?? '#').toUpperCase()
      )}
    </span>
  );
}

/** The blurred icon that lights a card or a page header in its own colours. */
export function Glow({ avatar }: { avatar: string | null }) {
  return <span aria-hidden className="glow" style={avatar ? { backgroundImage: `url(${JSON.stringify(avatarUrl(avatar, 80))})` } : undefined} />;
}
