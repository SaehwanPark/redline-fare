import { useEffect, useState } from 'preact/hooks';
import { assets, software } from '../../assets-manifest.json';
import { HudDialog } from './HudDialog';
import { Icon } from './Icons';
import './credits.css';

const project = software.find((entry) => entry.package === 'philly-fare')!;
const overview = assets.filter((entry) => entry.name);
const pages = ['Overview', `Assets (${assets.length})`, `Software (${software.length})`];
type Notice = { name: string; notice: string; license: string };
type OpenNotice = (value: Notice) => void;

function Source({ url, label }: { url: string; label: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {label}
      <span aria-hidden="true"> ↗</span>
    </a>
  );
}

function LicenseButton({ entry, open }: { entry: Notice; open: OpenNotice }) {
  return (
    <button
      type="button"
      class="credit-link"
      aria-label={entry.name + ' license'}
      onClick={() => open(entry)}
    >
      {entry.license}
    </button>
  );
}

function Overview({ open }: { open: OpenNotice }) {
  return (
    <>
      <article class="credit-hero">
        <img src="./philly-fare.svg" alt="" width="148" height="74" />
        <h3>
          {project.name} <small>v{__PHILLY_VERSION__}</small>
        </h3>
        <p>{project.author}</p>
        <div class="credit-links">
          <Source url={project.sourceUrl} label="Source code" />
          <LicenseButton entry={project} open={open} />
        </div>
      </article>
      {overview.map((asset) => (
        <article key={asset.path}>
          <h3>{asset.name}</h3>
          <p>© {asset.author}</p>
          <div class="credit-links">
            <Source url={asset.sourceUrl} label="Source" />
            {asset.licenseUrl && <Source url={asset.licenseUrl} label={asset.license} />}
            {asset.notice && asset.name && (
              <LicenseButton
                entry={{ name: asset.name, notice: asset.notice, license: asset.license }}
                open={open}
              />
            )}
            {asset.download && (
              <a href={'./' + asset.download} download>
                Download map
              </a>
            )}
          </div>
        </article>
      ))}
    </>
  );
}

function AssetCredits() {
  return (
    <>
      <div class="credit-links">
        <a href="./ASSETS_LICENSE.md" download>
          Download credits
        </a>
        <a href="./assets-manifest.json" download>
          Asset manifest
        </a>
      </div>
      {assets.map((asset) => (
        <article key={asset.path}>
          <h3>{asset.purpose}</h3>
          <p>
            {asset.author} · {asset.license}
            {asset.modified ? ' · Modified' : ''}
          </p>
          <div class="credit-links">
            <Source url={asset.sourceUrl} label="Source" />
            <code>{asset.path}</code>
          </div>
        </article>
      ))}
    </>
  );
}

function NoticeText({ entry, back }: { entry: Notice; back: () => void }) {
  const [text, setText] = useState<string>();
  const [failed, setFailed] = useState(false);
  const url = './' + entry.notice;
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok || response.headers.get('content-type')?.includes('text/html'))
          throw Error();
        setText(await response.text());
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void read();
    return () => controller.abort();
  }, [url]);
  return (
    <>
      <div class="credit-actions">
        <button type="button" class="hud-btn-secondary" onClick={back}>
          Back
        </button>
        <b>
          {entry.name} · {entry.license}
        </b>
        <a href={url} download={entry.name.replaceAll(' ', '-') + '-LICENSE.txt'}>
          Download
        </a>
      </div>
      {failed ? (
        <p role="alert">Could not load the license. Go back and try again.</p>
      ) : text ? (
        <pre class="credit-text" tabIndex={0} aria-label={entry.name + ' license'}>
          {text}
        </pre>
      ) : (
        <p role="status">Loading license…</p>
      )}
    </>
  );
}

export function CreditsMenu({ close }: { close: () => void }) {
  const [tab, setTab] = useState(0);
  const [notice, open] = useState<Notice | null>(null);
  return (
    <HudDialog titleId="credits-title" onDismiss={close}>
      <section class="menu-card credits-menu">
        <header>
          <h2 id="credits-title">Credits &amp; licenses</h2>
          <button type="button" class="menu-close" aria-label="Close credits" onClick={close}>
            <Icon name="close" />
          </button>
        </header>
        {notice ? (
          <NoticeText entry={notice} back={() => open(null)} />
        ) : (
          <>
            <nav class="settings-tabs" aria-label="Credit pages">
              {pages.map((page, i) => (
                <button type="button" key={page} aria-pressed={tab === i} onClick={() => setTab(i)}>
                  {page}
                </button>
              ))}
            </nav>
            <div key={tab} class={tab === 1 ? 'credit-list' : 'credit-list spread'} tabIndex={0}>
              {tab === 0 && <Overview open={open} />}
              {tab === 1 && <AssetCredits />}
              {tab === 2 &&
                software.map((entry) => (
                  <article key={entry.package} class="credit-software">
                    <h3>{entry.name}</h3>
                    <div class="credit-links">
                      <Source url={entry.sourceUrl} label="Project" />
                      <LicenseButton entry={entry} open={open} />
                    </div>
                  </article>
                ))}
            </div>
          </>
        )}
      </section>
    </HudDialog>
  );
}
